import { createContext, useContext } from "react";
import { Platform, useColorScheme } from "react-native";
import { usePrefs } from "./prefs";

// Dark values are sampled from the Tracker phone screens design (04 Dashboard.png). Light is unchanged (not in the design; info is a guess).
const light = {
  bg: "#f4f5f7", card: "#ffffff", raised: "#eef0f3", text: "#15181c", sub: "#4b525a", faint: "#69717a", line: "#e2e5e9", ring: "#c9ced4", divider: "#ebedf0", warnSoft: "#fbeee4", nav: "#ffffff", info: "#2f6fd6", infoSoft: "#e3edfb", seg: "#dfe3e8", segTrack: "#eef0f3", boxBg: "#ffffff", heat: ["#e9ecef", "#bfe8d2", "#7fd1a8", "#3dae78", "#12874e"],
  accent: "#12874e", accentSoft: "#dcf3e6", onAccent: "#ffffff", danger: "#c62828", ok: "#17a35f", warn: "#b0501f", med: "#8a6a0a",
};
const dark = {
  bg: "#0b0c0e", card: "#121418", raised: "#1a1e23", text: "#e6e8ea", sub: "#a1a7ae", faint: "#858c94", line: "#1f2328", ring: "#383e45", divider: "#1a1d22", warnSoft: "#1e1713", nav: "#0e1013", info: "#6aa8ff", infoSoft: "#1c2534", seg: "#23282e", segTrack: "#0e1013", boxBg: "#e6e8ea", heat: ["#1a1e23", "#12392a", "#17623f", "#22975f", "#3dd68c"],
  accent: "#3dd68c", accentSoft: "#16271e", onAccent: "#06140d", danger: "#ff7a7a", ok: "#3dd68c", warn: "#ff9a5c", med: "#e8cd7a",
};
export type Theme = typeof light;

/** True when the light palette is in use: the Theme setting, or the phone setting when it is "System". */
export const useIsLight = (): boolean => {
  const { prefs } = usePrefs();
  const system = useColorScheme();
  return (prefs.theme === "system" ? system : prefs.theme) === "light";
};
export const useTheme = (): Theme => (useIsLight() ? light : dark);

export const priorityColor = (t: Theme, p: "low" | "med" | "high") => (p === "high" ? t.warn : p === "med" ? t.med : t.faint);

/** Type scale and spacing, used everywhere so screens stay consistent. */
export const type = { figure: 28, title: 22, h2: 18, body: 16, small: 13, tiny: 12 } as const;
export const MIN_TAP = 48;
/** Extra tap area for chips and icon buttons, so each reaches 48dp (C12). */
export const HIT = { top: 8, bottom: 8, left: 6, right: 6 } as const;
/** Bottom padding of a scrolling list: 16 + FAB (56) + 16, so the FAB never covers the last row. */
export const LIST_BOTTOM = 88;
/** Times and counts. The design uses a mono font; this is the platform monospace until one is chosen. */
export const mono = Platform.select({ android: "monospace", default: "Menlo" });

/** Lets any screen sign the user out when the server rejects the session. */
export const AuthContext = createContext<{ signOut: () => void }>({ signOut: () => {} });
export const useAuth = () => useContext(AuthContext);
