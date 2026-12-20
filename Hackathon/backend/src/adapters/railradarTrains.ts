// Real trains from RailRadar (https://railradar.in/docs). Needs RAILRADAR_API_KEY, which never leaves the backend.
import type { BoardTrain, Service, TrainStop } from '../../../frontend/src/types';
import { stationById } from '../../../frontend/src/sim/data';
import { DAY_MS, HttpError, istDay } from '../core/trips';
import type { TrainFeed, TrainRun } from '../core/ports';

const CACHE_MS = 4 * 60_000; // a little under the watch interval, so each check is fresh but page reloads are free

interface RrStop {
  stationCode: string;
  stationName: string;
  isHalt: boolean;
  scheduledArrival?: string | null;
  scheduledDeparture?: string | null;
  actualArrival?: string | null;
  actualDeparture?: string | null;
  provenance?: 'observed' | 'predicted';
  delayArrival?: number | null;
  delayDeparture?: number | null;
  status: 'departed' | 'at-station' | 'upcoming' | 'diverted' | 'cancelled';
}

interface RrLive {
  trainNumber: string;
  trainName: string;
  startDate: string;
  lastUpdatedAt?: string | null;
  status: 'running' | 'not-started' | 'completed' | 'cancelled';
  delayMinutes?: number | null;
  currentLocation?: { delayMinutes?: number | null };
  route: RrStop[];
  isLive: boolean;
  trackingMode: 'real-time' | 'simulated' | 'none';
}

const isoDate = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const minuteOf = (iso?: string | null) => (iso ? Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16)) : null);
const hhmm = (s?: string | null) => (s && /^\d{2}:\d{2}/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)) : null);
const ms = (iso?: string | null) => (iso ? Date.parse(iso) : null);
const toStop = (s: RrStop): TrainStop => ({ code: s.stationCode, name: s.stationName, arr: minuteOf(s.scheduledArrival), dep: minuteOf(s.scheduledDeparture) });

export class RailRadar implements TrainFeed {
  private cache = new Map<string, { at: number; data: Promise<unknown> }>();

  constructor(
    private readonly key: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** One request, shared by everyone asking the same thing within a few minutes. */
  private get<T>(path: string): Promise<T> {
    const hit = this.cache.get(path);
    if (hit && this.now() - hit.at < CACHE_MS) return hit.data as Promise<T>;
    for (const [k, v] of this.cache) if (this.now() - v.at >= CACHE_MS) this.cache.delete(k);
    const data = this.request<T>(path);
    this.cache.set(path, { at: this.now(), data });
    // Remember "no such train" for a while too, but let outages be retried at once.
    data.catch((e) => {
      if (!(e instanceof HttpError) || e.status >= 500) this.cache.delete(path);
    });
    return data;
  }

  private async request<T>(path: string): Promise<T> {
    let res: Response;
    let body: { success?: boolean; data?: T; error?: { code?: string } };
    try {
      res = await this.fetchImpl(`https://api.railradar.in/v1${path}`, {
        headers: { 'X-Api-Key': this.key },
        signal: AbortSignal.timeout(6000),
      });
      body = (await res.json()) as typeof body;
    } catch {
      throw new HttpError(502, "The live train service didn't answer. Try again in a minute.");
    }
    if (res.ok && body.success && body.data) return body.data;
    const code = body.error?.code ?? '';
    if (res.status === 401 || res.status === 403) {
      console.error('RailRadar refused the request', code);
      throw new HttpError(502, 'The live train service refused our key.');
    }
    if (res.status === 429) throw new HttpError(503, "We've used up our live train requests for now. The demo still works.");
    if (code === 'STATION_NOT_FOUND') throw new HttpError(404, "Live train data doesn't cover that station.", 'stationId');
    if (code === 'TRAIN_NOT_RUNNING') throw new HttpError(404, "That train doesn't run on that day.");
    if (res.status === 404) throw new HttpError(404, "We couldn't find that train. Check the number.");
    throw new HttpError(502, 'The live train service had a problem. Try again in a minute.');
  }

  async run(trainNo: string, station: string, day?: number): Promise<TrainRun> {
    const path = `/trains/${encodeURIComponent(trainNo)}/live?haltsOnly=true`;
    let d = await this.get<RrLive>(path);
    let i = this.stopIndex(d, station);
    const dayAt = (x: RrLive, k: number) => istDay(ms(x.route[k].scheduledArrival ?? x.route[k].scheduledDeparture)!);
    if (day !== undefined && dayAt(d, i) !== day) {
      // Trains can take days, so "today at Kota" may be a run that left its origin yesterday.
      const start = Date.parse(`${d.startDate}T00:00:00Z`) / DAY_MS + (day - dayAt(d, i));
      d = await this.get<RrLive>(`${path}&date=${isoDate(start)}`);
      i = this.stopIndex(d, station);
    }
    const at = d.route[i];
    const live = d.isLive && d.trackingMode === 'real-time' && d.status !== 'not-started';
    const general = d.currentLocation?.delayMinutes ?? d.delayMinutes ?? null;
    const there = at.status === 'at-station' || at.status === 'departed';
    const observed = at.provenance === 'observed';
    return {
      trainNo: d.trainNumber,
      name: d.trainName,
      at: toStop(at),
      before: d.route.slice(0, i).map(toStop),
      after: d.route.slice(i + 1).map(toStop),
      delayMin: live ? (at.delayArrival ?? at.delayDeparture ?? general) : null,
      live,
      cancelled: d.status === 'cancelled' || at.status === 'cancelled' || at.status === 'diverted',
      arrMs: ms(at.scheduledArrival),
      depMs: ms(at.scheduledDeparture),
      arrDelay: live ? (at.delayArrival ?? general) : null,
      depDelay: live ? (at.delayDeparture ?? general) : null,
      arrived: there && observed && !!at.actualArrival,
      departed: at.status === 'departed',
      stamp: d.lastUpdatedAt ?? null,
    };
  }

  private stopIndex(d: RrLive, station: string): number {
    const i = d.route.findIndex((s) => s.isHalt && s.stationCode.toUpperCase() === station.toUpperCase());
    if (i < 0) throw new HttpError(400, `${d.trainNumber} ${d.trainName} doesn't stop at ${stationById(station)?.name ?? station}.`);
    return i;
  }

  async board(station: string): Promise<BoardTrain[]> {
    const d = await this.get<{
      trains: {
        train: { number: string; name: string; source: string; destination: string };
        stop: { arrival: string | null; departure: string | null; isHalt: boolean };
        live: { type: string; delayMinutes?: number };
      }[];
    }>(`/stations/${encodeURIComponent(station)}/live?hours=8`);
    const name = (c: string) => stationById(c)?.name ?? c;
    return d.trains
      .filter((t) => t.stop.isHalt && t.live.type !== 'cancelled')
      .map((t) => ({
        trainNo: t.train.number,
        name: t.train.name,
        from: name(t.train.source),
        to: name(t.train.destination),
        arr: hhmm(t.stop.arrival),
        dep: hhmm(t.stop.departure),
        delayMin: ['scheduled', 'not-started'].includes(t.live.type) ? null : (t.live.delayMinutes ?? null),
        departed: t.live.type === 'departed',
      }));
  }

  async between(from: string, to: string, day: number): Promise<Service[]> {
    const r = await this.get<{
      trains: { train: { number: string; name: string }; from: { code?: string; departure?: string | null; day: number }; to: { code?: string; name?: string; arrival?: string | null; day: number } }[];
    }>(`/trains/between/${encodeURIComponent(from)}/${encodeURIComponent(to)}?byCity=true&date=${isoDate(day)}`);
    return r.trains.flatMap((t) => {
      const dep = hhmm(t.from.departure);
      const arr = hhmm(t.to.arrival);
      // Any station in the destination city will do, but the traveller is standing at `from`.
      if (dep == null || arr == null || (t.from.code && t.from.code !== from)) return [];
      return [{ trainNo: t.train.number, name: t.train.name, dep, ...(t.to.name && t.to.code !== to ? { to: t.to.name } : {}), arr: arr + (t.to.day - t.from.day) * 1440, reliability: null }];
    });
  }
}
