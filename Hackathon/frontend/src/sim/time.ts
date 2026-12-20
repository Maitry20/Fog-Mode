import type { Minute } from '../types';

/** 390 -> "06:30". Wraps past midnight. */
export const fmt = (m: Minute): string => {
  const mm = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
};

/** "06:30" -> 390. Returns NaN for anything that is not HH:MM. */
export const parseHHMM = (s: string): Minute => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : NaN;
};

/** 0.734 -> 73 */
export const pct = (p: number): number => Math.round(p * 100);

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
