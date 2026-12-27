package website.nemanja.mojasistent;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Environment;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.BackEventCompat;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.SystemBarStyle;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;
import com.getcapacitor.WebViewListener;
import java.io.File;
import java.util.HashSet;
import java.util.Set;

public class MainActivity extends BridgeActivity {

    /** Koliko najduže početni ekran čeka prvu stranu, u milisekundama. */
    private static final long SPLASH_LIMIT = 6000;
    /** U ovom roku drugo „nazad“ izlazi iz aplikacije. */
    private static final long LEAVE_LIMIT = 2000;
    /** Koliko najviše prođe od prekinutog dodira na ivici do „nazad“ koje je iz njega nastalo. */
    private static final long EDGE_LIMIT = 3000;
    private static final long DAY = 24 * 60 * 60 * 1000;
    private static final String THEME = "theme";

    private boolean isLoaded = false;
    private long askedToLeave = -LEAVE_LIMIT;
    private Toast leaveToast;
    /** Ivica sa koje je krenuo pokret za nazad: „left“, „right“ ili null za dugme. */
    private String edge;
    private float touchedAt;
    private long edgeTime;
    /** Zbog čega ekran ostaje upaljen, npr. diktiranje usred razgovora glasom. */
    private final Set<String> awakeFor = new HashSet<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        long started = SystemClock.elapsedRealtime();
        splash.setKeepOnScreenCondition(() -> !isLoaded && SystemClock.elapsedRealtime() - started < SPLASH_LIMIT);

        applyTheme(getPreferences(MODE_PRIVATE).getString(THEME, "dark"));
        registerPlugin(ShellPlugin.class);
        registerPlugin(DictationPlugin.class);
        super.onCreate(savedInstanceState);
        if (bridge == null) {
            isLoaded = true; // na telefonu nema WebView-a, pa Capacitor prikazuje svoju poruku
            return;
        }
        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    isLoaded = true;
                }
            }
        );
        fitToBars();
        fitColors();
        handleBack();
        deleteOldPhotos();
    }

    /**
     * Strana stoji između sistemskih traka i iznad tastature. WebView zato ne dobija njihove mere:
     * uz umanjenu stranu bi ih i sam računao umanjeno, pa bi vrh ušao pod sat.
     */
    private void fitToBars() {
        SystemBarStyle dark = SystemBarStyle.dark(Color.TRANSPARENT);
        EdgeToEdge.enable(this, dark, dark);
        int bars = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
        int keyboard = WindowInsetsCompat.Type.ime();
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content), (view, insets) -> {
            Insets around = insets.getInsets(bars);
            view.setPadding(around.left, around.top, around.right, Math.max(around.bottom, insets.getInsets(keyboard).bottom));
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(bars, Insets.NONE)
                .setInsets(keyboard, Insets.NONE)
                .setVisible(keyboard, false)
                .build();
        });
    }

    private void applyTheme(String theme) {
        AppCompatDelegate.setDefaultNightMode(
            "light".equals(theme) ? AppCompatDelegate.MODE_NIGHT_NO
                : "system".equals(theme) ? AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
                : AppCompatDelegate.MODE_NIGHT_YES
        );
    }

    /** Tema izabrana na sajtu: „dark“, „light“ ili „system“. */
    void changeTheme(String theme) {
        getPreferences(MODE_PRIVATE).edit().putString(THEME, theme).apply();
        applyTheme(theme);
        fitColors();
    }

    /** Prostor iza sistemskih traka je iste boje kao strana, a sat i ikone se na njemu vide. */
    private void fitColors() {
        if (bridge == null) return;
        boolean isLight = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) != Configuration.UI_MODE_NIGHT_YES;
        int color = ContextCompat.getColor(this, R.color.background);
        View decor = getWindow().getDecorView();
        decor.setBackgroundColor(color);
        bridge.getWebView().setBackgroundColor(color);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), decor);
        bars.setAppearanceLightStatusBars(isLight);
        bars.setAppearanceLightNavigationBars(isLight);
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration config) {
        super.onConfigurationChanged(config);
        fitColors();
    }

    private void handleBack() {
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                /** Samo od Androida 14. Na starijim ivicu pokazuje prekinut dodir. */
                @Override
                public void handleOnBackStarted(@NonNull BackEventCompat event) {
                    int side = event.getSwipeEdge();
                    edge = side == BackEventCompat.EDGE_RIGHT ? "right" : side == BackEventCompat.EDGE_LEFT ? "left" : null;
                    edgeTime = Long.MAX_VALUE; // sigurno je iz ovog pokreta, ma koliko trajao
                }

                @Override
                public void handleOnBackCancelled() {
                    edge = null;
                }

                @Override
                public void handleOnBackPressed() {
                    String from = SystemClock.elapsedRealtime() - edgeTime < EDGE_LIMIT ? edge : null;
                    edge = null;
                    PluginHandle shell = bridge.getPlugin("Shell");
                    if (shell == null || !((ShellPlugin) shell.getInstance()).sendBack(from)) leave();
                }
            }
        );
    }

    /** Kad Android prepozna svoj pokret na ivici, aplikaciji prekine dodir. */
    @Override
    public boolean dispatchTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            touchedAt = event.getX() / getWindow().getDecorView().getWidth();
            edge = null;
        } else if (action == MotionEvent.ACTION_CANCEL) {
            float[] edges = getEdges();
            edge = touchedAt < edges[0] ? "left" : touchedAt > 1 - edges[1] ? "right" : null;
            edgeTime = SystemClock.elapsedRealtime();
        }
        return super.dispatchTouchEvent(event);
    }

    /** Leva i desna ivica koje drži Androidov pokret za nazad, kao deo širine ekrana. */
    float[] getEdges() {
        View decor = getWindow().getDecorView();
        WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(decor);
        if (insets == null || decor.getWidth() == 0) return new float[] { 0, 0 };
        Insets gestures = insets.getInsets(WindowInsetsCompat.Type.systemGestures());
        float width = decor.getWidth();
        return new float[] { gestures.left / width, gestures.right / width };
    }

    /** Prvi put pita, a drugi put sklanja aplikaciju. Ona ostaje otvorena u pozadini. */
    void leave() {
        long now = SystemClock.elapsedRealtime();
        if (leaveToast != null) leaveToast.cancel();
        if (now - askedToLeave < LEAVE_LIMIT) {
            askedToLeave = now - LEAVE_LIMIT;
            moveTaskToBack(true);
            return;
        }
        askedToLeave = now;
        float[] edges = getEdges();
        boolean hasGestures = edges[0] + edges[1] > 0;
        leaveToast = Toast.makeText(this, hasGestures ? R.string.leave_swipe : R.string.leave_press, Toast.LENGTH_SHORT);
        leaveToast.show();
    }

    /** Ekran se gasi tek kad nijednom razlogu više ne treba. Poziva se na glavnoj niti. */
    void keepScreenOn(String reason, boolean isOn) {
        if (isOn) awakeFor.add(reason);
        else awakeFor.remove(reason);
        if (awakeFor.isEmpty()) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    /** Kamera ostavlja sliku i u folderu aplikacije, a posle slanja više ne treba. */
    private void deleteOldPhotos() {
        File folder = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        File[] photos = folder == null ? null : folder.listFiles((dir, name) -> name.startsWith("JPEG_"));
        if (photos == null) return;
        for (File photo : photos) {
            if (System.currentTimeMillis() - photo.lastModified() > DAY) photo.delete();
        }
    }
}
