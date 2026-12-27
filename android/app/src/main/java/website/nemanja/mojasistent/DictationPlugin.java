package website.nemanja.mojasistent;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognitionService;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;

/**
 * Govor u tekst, preko prepoznavanja koje već postoji na telefonu. Druga strana je u src/components/speechInput.ts.
 * Jedan poziv sluša do prve duže pauze, a uz `silence` (diktiranje) i kroz pauze, na telefonima koji to umeju. Da li se sluša dalje odlučuje sajt. Sve ide na glavnoj niti, jer to traži SpeechRecognizer.
 */
@CapacitorPlugin(
    name = "Dictation",
    permissions = @Permission(alias = DictationPlugin.MICROPHONE, strings = { Manifest.permission.RECORD_AUDIO })
)
public class DictationPlugin extends Plugin implements RecognitionListener {

    static final String MICROPHONE = "microphone";
    private static final String GOOGLE = "com.google.android.googlequicksearchbox";
    private static final long BUSY_DELAY = 300;
    /** Prvi zvučni signal se čuje, a oni posle svake pauze ne. */
    private static final long TONE_LENGTH = 700;
    /** Duže od razmaka između dva slušanja na sajtu (RESTART_DELAY). */
    private static final long UNMUTE_DELAY = 1500;

    private final Handler main = new Handler(Looper.getMainLooper());
    /** null kad se ne sluša i ne čeka dozvola. */
    private PluginCall call;
    private SpeechRecognizer recognizer;
    /** Prvo Google, jer pouzdano zna srpski, pa ono što je izabrano u telefonu (null). */
    private List<ComponentName> services;
    private int service = 0;
    private boolean isListening = false;
    private boolean isReady = false;
    private boolean wasBusy = false;
    /** Prepoznavanje na nekim telefonima ne prima slušanje kroz pauze. */
    private boolean canSegment = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
    private boolean isSegmented = false;
    /** Gotovi delovi, kad se sluša kroz pauze. */
    private String segments = "";
    private boolean isMuted = false;

    @PluginMethod(returnType = PluginMethod.RETURN_CALLBACK)
    public void listen(PluginCall next) {
        next.setKeepAlive(true);
        main.post(() -> {
            drop();
            call = next;
            wasBusy = false;
            if (getPermissionState(MICROPHONE) == PermissionState.GRANTED) begin();
            else requestPermissionForAlias(MICROPHONE, next, "onPermission");
        });
    }

    @PermissionCallback
    private void onPermission(PluginCall asked) {
        main.post(() -> {
            if (call != asked) return; // u međuvremenu se odustalo
            if (getPermissionState(MICROPHONE) == PermissionState.GRANTED) begin();
            else end("permission");
        });
    }

    /** Prestaje da sluša, a ono što je već rečeno još stigne. */
    @PluginMethod
    public void stop(PluginCall done) {
        main.post(() -> {
            if (isListening && recognizer != null) recognizer.stopListening();
            else end("stopped");
            done.resolve();
        });
    }

    @PluginMethod
    public void cancel(PluginCall done) {
        main.post(() -> {
            drop();
            done.resolve();
        });
    }

    private void begin() {
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            end("unavailable");
            return;
        }
        if (services == null) services = findServices();
        if (recognizer == null) {
            ComponentName component = services.get(service);
            recognizer = component == null
                ? SpeechRecognizer.createSpeechRecognizer(getContext())
                : SpeechRecognizer.createSpeechRecognizer(getContext(), component);
            recognizer.setRecognitionListener(this);
        }
        int silence = call.getInt("silence", 0);
        isReady = false;
        isListening = true;
        isSegmented = silence > 0 && canSegment;
        segments = "";
        main.removeCallbacks(unmute);
        if (silence == 0) setMuted(false);
        keepScreenOn(true);
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("language", "sr-RS"))
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        if (isSegmented) {
            intent
                .putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, silence);
        }
        recognizer.startListening(intent);
    }

    private List<ComponentName> findServices() {
        List<ComponentName> found = new ArrayList<>();
        Intent intent = new Intent(RecognitionService.SERVICE_INTERFACE);
        for (ResolveInfo info : getContext().getPackageManager().queryIntentServices(intent, 0)) {
            if (GOOGLE.equals(info.serviceInfo.packageName)) {
                found.add(new ComponentName(info.serviceInfo.packageName, info.serviceInfo.name));
                break;
            }
        }
        found.add(null);
        return found;
    }

    /** Prekida bez čekanja na ostatak teksta. */
    private void drop() {
        main.removeCallbacks(retry);
        if (isListening && recognizer != null) recognizer.cancel();
        end("stopped");
    }

    /** `reason` je null kad je govor prepoznat do kraja. */
    private void end(String reason) {
        isListening = false;
        keepScreenOn(false);
        main.removeCallbacks(mute);
        main.removeCallbacks(unmute);
        main.postDelayed(unmute, UNMUTE_DELAY);
        if (call == null) return;
        PluginCall ended = call;
        call = null;
        ended.setKeepAlive(false);
        bridge.releaseCall(ended);
        JSObject data = new JSObject();
        data.put("type", "end");
        data.put("reason", reason == null ? JSObject.NULL : reason);
        ended.resolve(data);
    }

    /** Šalje sve od početka ovog slušanja, i vraća to. */
    private String sendText(Bundle results) {
        List<String> texts = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (call == null || texts == null || texts.isEmpty() || texts.get(0) == null || texts.get(0).trim().isEmpty()) return segments;
        String text = (segments + " " + texts.get(0)).trim();
        JSObject data = new JSObject();
        data.put("type", "text");
        data.put("text", text);
        call.resolve(data);
        return text;
    }

    /** Prepoznavanje se posle pauze pali ponovo, a svaki put se čuje signal. Zato je zvuk medija ugašen dok diktiranje traje. */
    private void setMuted(boolean isOn) {
        if (isOn == isMuted) return;
        AudioManager audio = getContext().getSystemService(AudioManager.class);
        if (isOn && audio.isStreamMute(AudioManager.STREAM_MUSIC)) return; // ugasio ga je korisnik, pa se ne dira
        audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, isOn ? AudioManager.ADJUST_MUTE : AudioManager.ADJUST_UNMUTE, 0);
        isMuted = isOn;
    }

    private final Runnable mute = () -> setMuted(true);
    private final Runnable unmute = () -> setMuted(false);

    private void destroyRecognizer() {
        if (recognizer != null) recognizer.destroy();
        recognizer = null;
    }

    private void keepScreenOn(boolean isOn) {
        MainActivity activity = (MainActivity) getActivity();
        if (activity != null) activity.keepScreenOn("dictation", isOn);
    }

    private final Runnable retry = () -> {
        if (call != null) begin();
    };

    @Override
    public void onError(int error) {
        if (call == null || !isListening) return;
        boolean isSilence = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
        // Posle prave greške isti objekat ume da ostane neupotrebljiv.
        if (!isSilence) destroyRecognizer();

        boolean isLanguage = error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE;
        boolean isRefused = error == SpeechRecognizer.ERROR_CLIENT || error == SpeechRecognizer.ERROR_SERVER_DISCONNECTED;
        boolean isBroken = !isReady && isRefused;
        if (isSegmented && segments.isEmpty() && (isRefused || error == SpeechRecognizer.ERROR_SERVER)) {
            canSegment = false;
            isListening = false;
            main.post(retry);
            return;
        }
        if ((isLanguage || isBroken) && service + 1 < services.size()) {
            service++;
            isListening = false;
            main.post(retry);
            return;
        }
        if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY && !wasBusy) {
            wasBusy = true;
            isListening = false;
            main.postDelayed(retry, BUSY_DELAY);
            return;
        }
        if (isSilence) end("silence");
        else if (isLanguage) end("language");
        else if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) end("permission");
        else if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) end("network");
        else end("failed");
    }

    @Override
    public void onReadyForSpeech(Bundle params) {
        isReady = true;
        if (call != null && call.getInt("silence", 0) > 0) main.postDelayed(mute, TONE_LENGTH);
    }

    @Override
    public void onSegmentResults(Bundle results) {
        if (isListening) segments = sendText(results);
    }

    @Override
    public void onEndOfSegmentedSession() {
        if (isListening) end(segments.isEmpty() ? "silence" : null);
    }

    @Override
    public void onPartialResults(Bundle results) {
        if (isListening) sendText(results);
    }

    @Override
    public void onResults(Bundle results) {
        if (!isListening) return;
        sendText(results);
        end(null);
    }

    @Override
    public void onBeginningOfSpeech() {}

    @Override
    public void onRmsChanged(float level) {}

    @Override
    public void onBufferReceived(byte[] buffer) {}

    @Override
    public void onEndOfSpeech() {}

    @Override
    public void onEvent(int type, Bundle params) {}

    /** U pozadini se ne sluša. Prozor za dozvolu takođe pauzira aplikaciju, ali se tada još ne sluša. */
    @Override
    protected void handleOnPause() {
        if (isListening) drop();
        setMuted(false);
    }

    @Override
    protected void handleOnDestroy() {
        drop();
        main.removeCallbacks(unmute);
        setMuted(false);
        destroyRecognizer();
    }
}
