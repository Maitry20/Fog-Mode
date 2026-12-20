import type { TripInput } from '../types';

export interface RecentTripEntry {
  tripId: string;
  stationId: string;
  stationName: string;
  leg1Train: string;
  leg1From: string;
  leg1Arr: number;
  leg2Train: string;
  leg2To: string;
  leg2Dep: number;
  mode: 'mock' | 'live';
  createdAt: number;
}

const KEY = 'fogmode.recent.trips.v1';
const MAX_RECENT = 25;

export function loadRecentTrips(): RecentTripEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRecentTrips(list: RecentTripEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    /* ignore storage errors */
  }
}

export function saveRecentTrip(
  tripId: string,
  input: TripInput,
  stationName: string,
  mode: 'mock' | 'live',
): void {
  const existing = loadRecentTrips().filter((t) => t.tripId !== tripId);
  const entry: RecentTripEntry = {
    tripId,
    stationId: input.stationId,
    stationName,
    leg1Train: input.leg1.trainNo,
    leg1From: input.leg1.from,
    leg1Arr: input.leg1.schedArr,
    leg2Train: input.leg2.trainNo,
    leg2To: input.leg2.to,
    leg2Dep: input.leg2.schedDep,
    mode,
    createdAt: Date.now(),
  };
  writeRecentTrips([entry, ...existing]);
}

export function removeRecentTrip(tripId: string): RecentTripEntry[] {
  const next = loadRecentTrips().filter((t) => t.tripId !== tripId);
  writeRecentTrips(next);
  return next;
}

export function clearRecentTrips(): void {
  writeRecentTrips([]);
}
