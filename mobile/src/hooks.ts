import { useCallback, useEffect, useRef, useState } from "react";
import { AuthError } from "./api";
import { useAuth } from "./theme";

/** Loads data; signs out when the session has expired. Latest request wins. Re-runs when `deps` change. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const { signOut } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const latest = useRef(0);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    setRefreshing(true);
    try {
      const d = await fnRef.current();
      if (!alive.current || id !== latest.current) return;
      setData(d);
      setError(null);
    } catch (e) {
      if (!alive.current || id !== latest.current) return;
      if (e instanceof AuthError) return signOut();
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      if (alive.current && id === latest.current) { setLoading(false); setRefreshing(false); }
    }
  }, [signOut]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setLoading(true); reload(); }, [reload, ...deps]);
  return { data, error, loading, refreshing, reload };
}

/** Runs a change on the server. Returns an error message, or null on success. */
export function useAct() {
  const { signOut } = useAuth();
  return useCallback(async (fn: () => Promise<unknown>): Promise<string | null> => {
    try {
      await fn();
      return null;
    } catch (e) {
      if (e instanceof AuthError) { signOut(); return null; }
      return e instanceof Error ? e.message : "Something went wrong";
    }
  }, [signOut]);
}
