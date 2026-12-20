import { useEffect, useState } from 'react';
import type { TripState } from '../types';

/** Re-render every `ms`. */
export function useTick(ms = 250) {
  const [, set] = useState(0);
  useEffect(() => {
    const id = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

/** Sim time (fractional minutes) between polls, so countdowns move smoothly. */
export function simNow(s: TripState, fetchedAt: number): number {
  if (!s.running) return s.clock;
  const extra = ((Date.now() - fetchedAt) / 60000) * s.speed;
  return s.clock + Math.min(1, Math.max(0, extra));
}

/** "12:34" (sim minutes:seconds) until `target`, or "now". */
export function countdown(target: number, now: number): string {
  const left = target - now;
  if (left <= 0) return 'now';
  const secs = Math.floor(left * 60);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s).padStart(2, '0')}`;
}
