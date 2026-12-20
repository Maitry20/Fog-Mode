import { useCallback, useEffect, useRef, useState } from 'react';

export interface Poll<T> {
  data: T | null;
  error: Error | null;
  /** Consecutive failures. */
  failures: number;
  /** When `data` last arrived (ms). */
  fetchedAt: number;
  refresh(): void;
}

/**
 * Poll `fn` every `intervalMs` while mounted and the tab is visible.
 * Backs off (2s, 4s, 8s, max 10s) while requests fail. Stops on unmount or when `key` changes.
 */
export function usePolling<T>(key: string | null, fn: () => Promise<T>, intervalMs = 1000): Poll<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [failures, setFailures] = useState(0);
  const [fetchedAt, setFetchedAt] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    if (!key) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fails = 0;
    let inFlight = false;
    setData(null);
    setError(null);
    setFailures(0);

    const schedule = (ms: number) => {
      clearTimeout(timer);
      if (alive && !document.hidden) timer = setTimeout(tick, ms);
    };
    const tick = async () => {
      if (!alive || inFlight) return;
      inFlight = true;
      try {
        const d = await fnRef.current();
        if (!alive) return;
        fails = 0;
        setData(d);
        setError(null);
        setFailures(0);
        setFetchedAt(Date.now());
      } catch (e) {
        if (!alive) return;
        fails++;
        setError(e as Error);
        setFailures(fails);
      } finally {
        inFlight = false;
      }
      schedule(fails ? Math.min(10000, intervalMs * 2 ** fails) : intervalMs);
    };
    const onVis = () => {
      if (document.hidden) clearTimeout(timer);
      else schedule(0);
    };
    kick.current = () => schedule(0);
    document.addEventListener('visibilitychange', onVis);
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [key, intervalMs]);

  const refresh = useCallback(() => kick.current(), []);
  return { data, error, failures, fetchedAt, refresh };
}
