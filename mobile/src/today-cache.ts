import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { AuthError, getSession, getToday, normalizeToday, OfflineError, TODAY_CACHE_KEY, type TodayData } from "./api";
import { useAuth } from "./theme";

/** Seconds between automatic retries while the server can't be reached. */
export const RETRY_SECONDS = 15;

const localDay = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
/** True when the payload was loaded on an earlier calendar day on this phone. */
const isStale = (loadedAt: number | null) => loadedAt !== null && localDay(loadedAt) !== localDay(Date.now());
const RESUME_REFRESH_MS = 5 * 60 * 1000;

/**
 * The Dashboard payload with an on-device copy. While the server can't be reached the last copy stays on
 * screen, `failed` is true, and a retry runs every RETRY_SECONDS, or at once when the network comes back.
 * shortcut: one cached payload, no write queue. Upgrade if offline edits are wanted.
 */
export function useToday() {
  const { signOut } = useAuth();
  const [data, setData] = useState<TodayData | null>(null);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextIn, setNextIn] = useState(RETRY_SECONDS);
  const alive = useRef(true);
  const fresh = useRef(false);
  const busy = useRef(false);
  useEffect(() => () => { alive.current = false; }, []);

  const reload = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const d = await getToday();
      if (!alive.current) return;
      const at = Date.now();
      fresh.current = true;
      setData(d); setLoadedAt(at); setFailed(false); setError(null);
      // Skip the write if the user signed out while this request was in flight.
      getSession().then((s) => { if (s) return AsyncStorage.setItem(TODAY_CACHE_KEY, JSON.stringify({ at, data: d })); }).catch(() => {});
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof AuthError) return signOut();
      // Only a missing answer counts as offline. A server error (500, bad request) keeps writes on and shows its own message.
      const msg = e instanceof Error ? e.message : "Something went wrong";
      if (e instanceof OfflineError) { setFailed(true); setError(null); setNextIn(RETRY_SECONDS); }
      else { setFailed(false); setError(msg); }
    } finally {
      busy.current = false;
      if (alive.current) { setLoading(false); setRefreshing(false); }
    }
  }, [signOut]);

  // Show the saved copy straight away, then ask the server.
  useEffect(() => {
    AsyncStorage.getItem(TODAY_CACHE_KEY).then((raw) => {
      if (!raw || fresh.current || !alive.current) return;
      try {
        const c = JSON.parse(raw) as { at: number; data: TodayData };
        if (c?.data && typeof c.at === "number") { setData(normalizeToday(c.data)); setLoadedAt(c.at); setLoading(false); }
      } catch { /* bad cache: ignore */ }
    }).catch(() => {});
    reload();
  }, [reload]);

  // Countdown to the next automatic try.
  useEffect(() => {
    if (!failed) return;
    const timer = setInterval(() => setNextIn((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(timer);
  }, [failed]);
  // The retry runs here, not inside the state updater above (updaters must stay pure).
  useEffect(() => {
    if (failed && nextIn === 0) { setNextIn(RETRY_SECONDS); reload(); }
  }, [failed, nextIn, reload]);

  // Network came back: try now.
  useEffect(() => {
    let was = true;
    const off = NetInfo.addEventListener((s) => {
      const up = s.isConnected !== false;
      if (up && !was) reload();
      was = up;
    });
    return off;
  }, [reload]);

  // Back from the background after a while, or the day changed while open: load again.
  const loadedRef = useRef<number | null>(null);
  loadedRef.current = loadedAt;
  const [, setTick] = useState(0);
  useEffect(() => {
    const check = () => {
      const at = loadedRef.current;
      if (at !== null && (isStale(at) || Date.now() - at > RESUME_REFRESH_MS)) reload();
    };
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") check(); });
    const timer = setInterval(() => { setTick((n) => n + 1); if (AppState.currentState === "active" && isStale(loadedRef.current)) reload(); }, 60000);
    return () => { sub.remove(); clearInterval(timer); };
  }, [reload]);

  /** Pull-to-refresh: the disc shows only while the user's pull runs. */
  const pull = useCallback(() => { setRefreshing(true); return reload(); }, [reload]);
  const retryNow = useCallback(() => { setNextIn(RETRY_SECONDS); reload(); }, [reload]);
  return { data, loadedAt, loading, refreshing, failed, error, nextIn, reload, pull, retryNow, stale: isStale(loadedAt) };
}
