import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ScreenOrientation from "expo-screen-orientation";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

/** Settings kept on this phone only ("Saved on this device"). */
export interface Prefs {
  theme: "dark" | "light" | "system";
  /** Auto follows the phone rotation, Vertical locks portrait, Horizontal locks landscape (C9). */
  layout: "auto" | "vertical" | "horizontal";
  weekStart: "mon" | "sun";
}
export const DEFAULT_PREFS: Prefs = { theme: "dark", layout: "auto", weekStart: "mon" };
const KEY = "reachify_prefs";

const PrefsContext = createContext<{ prefs: Prefs; setPref: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void }>({ prefs: DEFAULT_PREFS, setPref: () => {} });
export const usePrefs = () => useContext(PrefsContext);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((raw) => {
      if (!raw) return;
      try { setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(raw) }); } catch { /* bad value: keep defaults */ }
    }).catch(() => {});
  }, []);
  // Apply the Layout setting. A failure leaves the last lock in place; it must never crash the app.
  useEffect(() => {
    const lock = prefs.layout === "vertical" ? ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
      : prefs.layout === "horizontal" ? ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE)
      : ScreenOrientation.unlockAsync();
    lock.catch(() => {});
  }, [prefs.layout]);
  const setPref = useCallback(<K extends keyof Prefs>(k: K, v: Prefs[K]) => {
    setPrefs((p) => {
      const next = { ...p, [k]: v };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);
  const value = useMemo(() => ({ prefs, setPref }), [prefs, setPref]);
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}
