import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { Theme } from "@/lib/theme";

/** Android deo je u ShellPlugin.java. */
type Shell = {
  /** Androidovo „nazad“: pokret sa ivice ekrana, ili dugme (`edge` je tada null). */
  addListener(event: "back", listener: (data: { edge?: "left" | "right" | null }) => void): Promise<PluginListenerHandle>;
  /** Prvi put pita, a drugi put zaredom izlazi iz aplikacije. */
  leave(): Promise<void>;
  /** Deo širine ekrana koji sa svake strane drži Androidov pokret za nazad. */
  getEdges(): Promise<{ left: number; right: number }>;
  /** Drži ekran upaljenim. Starija instalirana aplikacija ovo nema. */
  keepAwake(options: { isOn: boolean }): Promise<void>;
  /** Trake telefona i sistemski prozori u istoj temi. Pamti se, pa važi i pri sledećem otvaranju. */
  setTheme(options: { theme: Theme }): Promise<void>;
};

export const Shell = registerPlugin<Shell>("Shell");

/** Da li je sajt otvoren u Android aplikaciji, a ne u pregledaču. Zna se tek na telefonu, pa ne sme da odlučuje o prvom prikazu. */
export const isAndroidApp = () => Capacitor.isNativePlatform();

/** Android trake prate temu strane. Starija instalirana aplikacija to ne ume, pa ostaju tamne. */
export function syncAppTheme() {
  if (isAndroidApp()) Shell.setTheme({ theme: document.documentElement.dataset.theme as Theme }).catch(() => {});
}

/** Menja temu odmah, pre odgovora servera. */
export function showTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  syncAppTheme();
}
