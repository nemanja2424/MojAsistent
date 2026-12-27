package website.nemanja.mojasistent;

import android.webkit.WebSettings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Veza sajta i telefona. Druga strana je u src/components/nativeApp.ts. */
@CapacitorPlugin(name = "Shell")
public class ShellPlugin extends Plugin {

    private static final String BACK = "back";

    /** Poziva se pre učitavanja prve strane. */
    @Override
    public void load() {
        WebSettings settings = getBridge().getWebView().getSettings();
        // Bez ova dva WebView ne poštuje umanjenje iz `viewport` oznake (PHONE_ZOOM).
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        // Kao u Chrome-u: veličina slova iz podešavanja telefona ne pomera raspored.
        settings.setTextZoom(100);
    }

    /** false kad na strani nema ko da odgovori, npr. dok se učitava ili kad nema interneta. */
    boolean sendBack(String edge) {
        if (!hasListeners(BACK)) return false;
        JSObject data = new JSObject();
        data.put("edge", edge);
        notifyListeners(BACK, data);
        return true;
    }

    @PluginMethod
    public void leave(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        activity.runOnUiThread(activity::leave);
        call.resolve();
    }

    @PluginMethod
    public void setTheme(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        String theme = call.getString("theme", "dark");
        activity.runOnUiThread(() -> activity.changeTheme(theme));
        call.resolve();
    }

    /** Za razgovor glasom: ekran ostaje upaljen dok traje. */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        boolean isOn = call.getBoolean("isOn", false);
        activity.runOnUiThread(() -> activity.keepScreenOn("page", isOn));
        call.resolve();
    }

    /** Deo širine ekrana koji sa svake strane drži Androidov pokret za nazad. Nula kad telefon ima dugmad. */
    @PluginMethod
    public void getEdges(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        activity.runOnUiThread(() -> {
            float[] edges = activity.getEdges();
            JSObject data = new JSObject();
            data.put("left", edges[0]);
            data.put("right", edges[1]);
            call.resolve(data);
        });
    }
}
