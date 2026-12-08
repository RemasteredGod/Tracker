import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuthError, getToday, TODAY_CACHE_KEY, type TodayData } from "./api";
import { useAuth } from "./theme";

/** Seconds between automatic retries while the server can't be reached. */
export const RETRY_SECONDS = 15;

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
    setRefreshing(true);
    try {
      const d = await getToday();
      if (!alive.current) return;
      const at = Date.now();
      fresh.current = true;
      setData(d); setLoadedAt(at); setFailed(false); setError(null);
      AsyncStorage.setItem(TODAY_CACHE_KEY, JSON.stringify({ at, data: d })).catch(() => {});
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof AuthError) return signOut();
      setFailed(true);
      setError(e instanceof Error ? e.message : "Something went wrong");
      setNextIn(RETRY_SECONDS);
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
        if (c?.data && typeof c.at === "number") { setData(c.data); setLoadedAt(c.at); setLoading(false); }
      } catch { /* bad cache: ignore */ }
    }).catch(() => {});
    reload();
  }, [reload]);

  // Countdown to the next automatic try.
  useEffect(() => {
    if (!failed) return;
    const timer = setInterval(() => {
      setNextIn((n) => {
        if (n <= 1) { reload(); return RETRY_SECONDS; }
        return n - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [failed, reload]);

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

  const retryNow = useCallback(() => { setNextIn(RETRY_SECONDS); reload(); }, [reload]);
  return { data, loadedAt, loading, refreshing, failed, error, nextIn, reload, retryNow };
}
