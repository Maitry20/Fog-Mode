import type { ApiError, BacktestResult, BoardTrain, TrainInfo, ControlAction, Scenario, Station, TripInput, TripState } from '../types';
import { ApiRequestError, DelayTracker, type DelayChange, type FogApi, type LiveSyncResponse } from './client';

/** Calls the backend. Contract: frontend/API_CONTRACT.md. */
export class LiveApi implements FogApi {
  readonly mode = 'live' as const;
  private delays = new DelayTracker();

  constructor(private readonly base: string) {}

  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        method,
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiRequestError("Can't reach the Fog Mode server.", 0);
    }
    if (!res.ok) {
      let msg = `The server said no (${res.status}).`;
      let field: string | undefined;
      try {
        const e = (await res.json()) as ApiError;
        if (e?.error) msg = e.error;
        field = e?.field;
      } catch {
        /* not JSON */
      }
      throw new ApiRequestError(msg, res.status, field);
    }
    if (res.status === 204 || res.status === 202) return undefined as T;
    return (await res.json()) as T;
  }

  getStations() {
    return this.req<Station[]>('GET', '/stations');
  }

  createTrip(input: TripInput) {
    return this.req<{ tripId: string }>('POST', '/trips', input);
  }

  async getState(tripId: string) {
    const s = await this.req<TripState>('GET', `/trips/${encodeURIComponent(tripId)}/state`);
    this.delays.observe(s);
    return s;
  }

  startSim(tripId: string, scenario: Scenario, speed: number) {
    return this.req<void>('POST', `/sim/${encodeURIComponent(tripId)}/start`, { scenario, speed });
  }

  control(tripId: string, action: ControlAction, speed?: number) {
    return this.req<void>('POST', `/sim/${encodeURIComponent(tripId)}/control`, speed ? { action, speed } : { action });
  }

  async reportDelay(tripId: string, leg: 1 | 2, change: DelayChange) {
    const delayMin = this.delays.resolve(tripId, leg, change);
    await this.req<void>('POST', `/sim/${encodeURIComponent(tripId)}/report`, { leg, delayMin });
    return delayMin;
  }

  getBacktest() {
    return this.req<BacktestResult>('GET', '/backtest');
  }

  async hasLiveTrains() {
    return (await this.req<{ available: boolean }>('GET', '/live')).available === true;
  }

  getBoard(stationId: string) {
    return this.req<BoardTrain[]>('GET', `/stations/${encodeURIComponent(stationId)}/board`);
  }

  getTrain(trainNo: string, stationId: string) {
    return this.req<TrainInfo>('GET', `/trains/${encodeURIComponent(trainNo)}/at/${encodeURIComponent(stationId)}`);
  }

  startLive(tripId: string) {
    return this.req<void>('POST', `/live/${encodeURIComponent(tripId)}/start`);
  }

  syncLive(tripId: string) {
    return this.req<LiveSyncResponse>('POST', `/trips/${encodeURIComponent(tripId)}/sync-live`);
  }
}
