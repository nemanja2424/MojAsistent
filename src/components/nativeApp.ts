import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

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
};

export const Shell = registerPlugin<Shell>("Shell");

/** Da li je sajt otvoren u Android aplikaciji, a ne u pregledaču. Zna se tek na telefonu, pa ne sme da odlučuje o prvom prikazu. */
export const isAndroidApp = () => Capacitor.isNativePlatform();
