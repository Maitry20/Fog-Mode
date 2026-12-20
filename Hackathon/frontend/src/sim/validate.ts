import type { ApiError, Leg, TripInput } from '../types';
import { stationById } from './data';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+[1-9]\d{7,14}$/;

export const isEmail = (s: string) => EMAIL.test(s.trim());
export const isPhone = (s: string) => PHONE.test(s.replace(/[\s-]/g, ''));

const isMinute = (m: unknown) => typeof m === 'number' && Number.isInteger(m) && m >= 0 && m < 2880; // past 1440 = after midnight

function checkLeg(l: Leg | undefined, which: 'leg1' | 'leg2', label: string): ApiError | null {
  if (!l || typeof l !== 'object') return { error: `Add the ${label}.`, field: which };
  if (!l.trainNo || !/^[0-9A-Za-z-]{3,8}$/.test(String(l.trainNo).trim())) return { error: `Enter the ${label}'s number, e.g. 12903.`, field: `${which}.trainNo` };
  if (!l.from?.trim()) return { error: `Where does the ${label} start?`, field: `${which}.from` };
  if (!l.to?.trim()) return { error: `Where does the ${label} go?`, field: `${which}.to` };
  if (!isMinute(l.schedDep)) return { error: `Enter the ${label}'s departure time.`, field: `${which}.schedDep` };
  if (!isMinute(l.schedArr)) return { error: `Enter the ${label}'s arrival time.`, field: `${which}.schedArr` };
  return null;
}

/** Friendly validation for POST /trips. Returns null when the trip is fine. */
export function validateTrip(t: Partial<TripInput> | null | undefined): ApiError | null {
  if (!t || typeof t !== 'object') return { error: 'Send a trip.' };
  const e = checkLeg(t.leg1, 'leg1', 'first train') ?? checkLeg(t.leg2, 'leg2', 'connecting train');
  if (e) return e;
  const st = stationById(String(t.stationId));
  if (!st) return { error: 'Pick the station where you change trains.', field: 'stationId' };
  const gap = t.leg2!.schedDep - t.leg1!.schedArr;
  if (gap <= 0) return { error: 'Your connecting train leaves before the first one arrives. Check the times.', field: 'leg2.schedDep' };
  if (gap > 240) return { error: 'The connection is more than 4 hours apart. Fog Mode watches tight connections.', field: 'leg2.schedDep' };
  if (typeof t.leadTimeMin !== 'number' || t.leadTimeMin < 0 || t.leadTimeMin > 60) return { error: 'Lead time should be 0 to 60 minutes.', field: 'leadTimeMin' };
  if (typeof t.fogMode !== 'boolean') return { error: 'fogMode must be true or false.', field: 'fogMode' };
  if (!t.traveller || typeof t.traveller.needsExtraTime !== 'boolean') return { error: 'traveller.needsExtraTime must be true or false.', field: 'traveller' };
  const c = (t.contact ?? '').trim();
  if (c && !isEmail(c) && !isPhone(c)) return { error: 'Use an email address, or a phone number with country code like +91 98765 43210.', field: 'contact' };
  return null;
}
