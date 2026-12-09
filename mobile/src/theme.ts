import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { Platform, useColorScheme } from "react-native";
import { usePrefs } from "./prefs";

// Tracker Bandha (docs/DESIGN.md + design.json). Dark is the design. Light is not in the design: it keeps the same hues on a cotton ground (default, not designed).
const light = {
  bg: "#F6F1E7", card: "#FFFFFF", raised: "#EFE8DA", text: "#1A1B2E", sub: "#4A4A64", faint: "#6B6985", line: "#E4DCCB", ring: "#C9BFA9", divider: "#E4DCCB", warnSoft: "#FBE6DE", nav: "#FFFFFF", info: "#4A5FC9", infoSoft: "#E3E7FA", seg: "#E4DCCB", segTrack: "#EFE8DA", boxBg: "#FFFFFF", heat: ["#E4DCCB", "#F1DFA8", "#E3C25F", "#C99A22", "#A88531"],
  accent: "#C8472A", accentSoft: "#FBE6DE", onAccent: "#FFFFFF", danger: "#C8472A", ok: "#A88531", warn: "#C8472A", med: "#A88531",
  turmeric: "#EDBB45", onTurmeric: "#1C1404", onTurmericMuted: "#3D2E08", onMadderMuted: "#3A130B", madderLight: "#C8472A", ruleStrong: "#D8CFBA", diamondOpen: "#9A97B0", control: "#E4DCCB", fieldBg: "#FFFFFF", scrim: "#00000066",
};
const dark = {
  bg: "#0E1020", card: "#161A2E", raised: "#1D2139", text: "#EEE8DC", sub: "#B0ADC2", faint: "#8C89A5", line: "#1E2238", ring: "#343A5A", divider: "#1E2238", warnSoft: "#2A1A1E", nav: "#12152A", info: "#93A4F4", infoSoft: "#1D2139", seg: "#272C47", segTrack: "#161A2E", boxBg: "#EEE8DC", heat: ["#232842", "#4F4330", "#85692F", "#BA9238", "#EDBB45"],
  accent: "#E5603F", accentSoft: "#2A1A1E", onAccent: "#1A0905", danger: "#E5603F", ok: "#EDBB45", warn: "#E5603F", med: "#EDBB45",
  turmeric: "#EDBB45", onTurmeric: "#1C1404", onTurmericMuted: "#3D2E08", onMadderMuted: "#3A130B", madderLight: "#F08A6E", ruleStrong: "#2A2F4A", diamondOpen: "#5C6080", control: "#272C47", fieldBg: "#161A2E", scrim: "#000000BD",
};export type Theme = typeof light;

/** True when the light palette is in use: the Theme setting, or the phone setting when it is "System". */
export const useIsLight = (): boolean => {
  const { prefs } = usePrefs();
  const system = useColorScheme();
  return (prefs.theme === "system" ? system : prefs.theme) === "light";
};
export const useTheme = (): Theme => (useIsLight() ? light : dark);

export const priorityColor = (t: Theme, p: "low" | "med" | "high") => (p === "high" ? t.accent : t.faint);

/** Type scale and spacing, used everywhere so screens stay consistent. */
export const type = { figure: 28, title: 22, h2: 18, body: 16, small: 13, tiny: 12 } as const;
export const MIN_TAP = 44;
/** Extra tap area for chips and icon buttons, so each reaches 48dp (C12). */
export const HIT = { top: 8, bottom: 8, left: 6, right: 6 } as const;
/** Bottom padding of a scrolling list: 16 + FAB (56) + 16, so the FAB never covers the last row. */
export const LIST_BOTTOM = 88;
/** Times and counts. The design uses a mono font; this is the platform monospace until one is chosen. */
export const mono = undefined;

/** Lets any screen sign the user out when the server rejects the session. */
export const AuthContext = createContext<{ signOut: () => void }>({ signOut: () => {} });
export const useAuth = () => useContext(AuthContext);


/** Colour of the strip behind the status bar. Screens with a full-bleed madder or turmeric band set it while mounted (the design bleeds the band to the top edge). */
let band: string | null = null;
const bandSubs = new Set<() => void>();
const setBand = (c: string | null) => { band = c; bandSubs.forEach((f) => f()); };
export const useBandColor = () => useSyncExternalStore((f) => { bandSubs.add(f); return () => { bandSubs.delete(f); }; }, () => band, () => band);
export const useTopBand = (color: string | null) => { useEffect(() => { setBand(color); return () => { if (band === color) setBand(null); }; }, [color]); };
