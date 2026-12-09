import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { AuthError, getToday, type TodayData } from "./api";
import { useDataVersion } from "./local/store";
import { syncNow } from "./local/sync";
import { useAuth } from "./theme";

const localDay = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
/** True when the payload was built on an earlier calendar day on this phone. */
const isStale = (loadedAt: number | null) => loadedAt !== null && localDay(loadedAt) !== localDay(Date.now());

/**
 * The Dashboard payload, built from the phone's SQLite copy. It is never "failed" for lack of a network: the offline and
 * waiting-changes banner lives in SyncBanner (App.tsx). It is rebuilt whenever local data changes and when the day changes.
 */
export function useToday() {
  const { signOut } = useAuth();
  const [data, setData] = useState<TodayData | null>(null);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const reload = useCallback(async () => {
    try {
      const d = await getToday();
      if (!alive.current) return;
      setData(d); setLoadedAt(Date.now()); setError(null);
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof AuthError) return signOut();
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      if (alive.current) { setLoading(false); setRefreshing(false); }
    }
  }, [signOut]);

  const version = useDataVersion();
  useEffect(() => { void reload(); }, [reload, version]);

  // Back from the background, or the day changed while open: build it again.
  const loadedRef = useRef<number | null>(null);
  loadedRef.current = loadedAt;
  const [, setTick] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => { if (s === "active" && isStale(loadedRef.current)) void reload(); });
    const timer = setInterval(() => { setTick((n) => n + 1); if (AppState.currentState === "active" && isStale(loadedRef.current)) void reload(); }, 60000);
    return () => { sub.remove(); clearInterval(timer); };
  }, [reload]);

  /** Pull-to-refresh: sync with the server, then read again. */
  const pull = useCallback(async () => { setRefreshing(true); await syncNow({ pull: true }).catch(() => {}); await reload(); }, [reload]);
  const retryNow = useCallback(() => { void syncNow({ pull: true }); }, []);
  return { data, loadedAt, loading, refreshing, failed: false, error, nextIn: 0, reload, pull, retryNow, stale: isStale(loadedAt) };
}
