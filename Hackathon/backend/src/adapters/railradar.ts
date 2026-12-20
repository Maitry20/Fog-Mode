import type { LiveFeed, LiveStationBoard, LiveTrainStatus, LiveTrainStopDelay } from '../core/ports';

const BASE = 'https://api.railradar.in/v1';

/**
 * Real-time Indian Railways feed via RailRadar API (`https://api.railradar.in/v1`).
 * Requires `RAILRADAR_API_KEY` in the backend environment (never exposed to clients).
 */
export class RailRadarFeed implements LiveFeed {
  private readonly apiKey: string;

  constructor(apiKey = process.env.RAILRADAR_API_KEY ?? '') {
    this.apiKey = apiKey.trim();
  }

  get enabled(): boolean {
    return this.apiKey.length > 0;
  }

  get provider(): 'railradar' | 'none' {
    return this.enabled ? 'railradar' : 'none';
  }

  private async getJson<T>(path: string): Promise<T | null> {
    if (!this.enabled) {
      throw new Error('RailRadar API key is not configured on the backend.');
    }
    const res = await fetch(`${BASE}${path}`, {
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'User-Agent': 'FogMode/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) return null;
    if (res.status === 401 || res.status === 403) {
      throw new Error('RailRadar rejected the configured API key.');
    }
    if (res.status === 429) {
      throw new Error('RailRadar rate limit reached. Try again in a moment.');
    }
    if (!res.ok) {
      throw new Error(`RailRadar upstream error (${res.status}).`);
    }
    const json = (await res.json()) as { success?: boolean; data?: T; error?: string };
    if (json && json.success === false) return null;
    return (json?.data ?? null) as T | null;
  }

  async getTrainLive(trainNo: string): Promise<LiveTrainStatus | null> {
    const clean = trainNo.trim();
    if (!/^[A-Za-z0-9]{3,8}$/.test(clean)) return null;
    const d = await this.getJson<Record<string, any>>(`/trains/${encodeURIComponent(clean)}/live`);
    if (!d) return null;

    const rawDelay = d.delayMinutes ?? d.currentLocation?.delayMinutes ?? 0;
    const delayMin = Math.max(0, Math.round(Number(rawDelay) || 0));

    const route: LiveTrainStopDelay[] | undefined = Array.isArray(d.route)
      ? d.route
          .filter((r: any) => r?.isHalt)
          .map((r: any) => ({
            stationCode: String(r.stationCode ?? ''),
            stationName: String(r.stationName ?? ''),
            ...(r.scheduledArrival ? { scheduledArrival: String(r.scheduledArrival) } : {}),
            ...(r.scheduledDeparture ? { scheduledDeparture: String(r.scheduledDeparture) } : {}),
            ...(typeof r.delayArrival === 'number' ? { delayArrival: Math.round(r.delayArrival) } : {}),
            ...(typeof r.delayDeparture === 'number' ? { delayDeparture: Math.round(r.delayDeparture) } : {}),
            ...(r.platform ? { platform: String(r.platform) } : {}),
          }))
      : undefined;

    return {
      trainNo: String(d.trainNumber ?? clean),
      trainName: String(d.trainName ?? d.train?.name ?? clean),
      isLive: Boolean(d.isLive),
      status: String(d.status ?? (d.isLive ? 'running' : 'unknown')),
      ...(d.lastUpdatedAt ? { lastUpdatedAt: String(d.lastUpdatedAt) } : {}),
      delayMin,
      ...(d.previousHalt?.stationCode
        ? {
            previousHalt: {
              stationCode: String(d.previousHalt.stationCode),
              stationName: String(d.previousHalt.stationName ?? d.previousHalt.stationCode),
            },
          }
        : {}),
      ...(d.nextHalt?.stationCode
        ? {
            nextHalt: {
              stationCode: String(d.nextHalt.stationCode),
              stationName: String(d.nextHalt.stationName ?? d.nextHalt.stationCode),
            },
          }
        : {}),
      ...(d.currentLocation?.stationCode
        ? {
            currentLocation: {
              stationCode: String(d.currentLocation.stationCode),
              stationName: String(d.currentLocation.stationName ?? d.currentLocation.stationCode),
              status: String(d.currentLocation.status ?? ''),
              ...(typeof d.currentLocation.speedKmh === 'number' ? { speedKmh: Math.round(d.currentLocation.speedKmh) } : {}),
              ...(typeof d.currentLocation.delayMinutes === 'number' ? { delayMinutes: Math.round(d.currentLocation.delayMinutes) } : {}),
            },
          }
        : {}),
      ...(route ? { route } : {}),
    };
  }

  async getStationLive(stationCode: string): Promise<LiveStationBoard | null> {
    const clean = stationCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,6}$/.test(clean)) return null;
    const d = await this.getJson<Record<string, any>>(`/stations/${encodeURIComponent(clean)}/live`);
    if (!d) return null;

    const trains = Array.isArray(d.trains)
      ? d.trains.map((item: any) => ({
          trainNo: String(item.train?.number ?? ''),
          trainName: String(item.train?.name ?? ''),
          ...(item.train?.type ? { type: String(item.train.type) } : {}),
          ...(item.stop?.arrival ? { arrival: String(item.stop.arrival) } : {}),
          ...(item.stop?.departure ? { departure: String(item.stop.departure) } : {}),
          ...(item.stop?.platform ? { platform: String(item.stop.platform) } : {}),
          delayMin: Math.max(0, Math.round(Number(item.live?.delayMinutes ?? 0) || 0)),
          ...(item.live?.type ? { liveType: String(item.live.type) } : {}),
          ...(item.live?.expectedArrivalTime ? { expectedArrivalTime: String(item.live.expectedArrivalTime) } : {}),
          ...(item.live?.expectedDepartureTime ? { expectedDepartureTime: String(item.live.expectedDepartureTime) } : {}),
        }))
      : [];

    return {
      stationCode: String(d.station?.code ?? clean),
      stationName: String(d.station?.name ?? clean),
      count: Number(d.count ?? trains.length),
      trains,
    };
  }
}
