import type { Minute, Scenario, TripInput } from '../types';
import { TH } from './model';

/** A scripted feed, in absolute sim minutes. */
export interface Script {
  /** Leg 1 feed reports (not the arrival). */
  leg1: { at: Minute; delayMin: number }[];
  /** Leg 2 departure-delay reports. */
  leg2: { at: Minute; delayMin: number }[];
  /** Leg 1 actually arrives this late (the arrival is always observed, even if the feed is silent). */
  arriveDelay: number;
  /** Actual platform-change time; defaults to the typical one. */
  actualTransfer?: number;
  /** Sim minute the watch starts. */
  start: Minute;
}

interface ScenarioDef {
  id: Scenario;
  label: string;
  blurb: string;
  /** Watch starts this many minutes before leg 1 is due. */
  startBefore: number;
  /** [minutes relative to leg 1's scheduled arrival, reported delay] */
  leg1: [number, number][];
  leg2: [number, number][];
  arriveDelay: number;
}

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'brief',
    label: 'Delay builds',
    blurb: 'The delay creeps past the safe margin and an alert fires.',
    startBefore: 20,
    leg1: [[-20, 1], [-15, 4], [-11, 8], [-7, 11], [-3, 12]],
    leg2: [],
    arriveDelay: 13,
  },
  {
    id: 'fog-gap',
    label: 'Fog gap',
    blurb: 'Updates stop for 26 minutes. Uncertainty grows until the next report.',
    startBefore: TH.watchStartMin,
    leg1: [[-44, 4], [-38, 6], [-32, 8], [-6, 18]],
    leg2: [[-15, 3]],
    arriveDelay: 18,
  },
  {
    id: 'flip-flop',
    label: 'Noisy feed',
    blurb: 'Reports bounce around the threshold. No alert spam.',
    startBefore: TH.watchStartMin,
    leg1: [[-45, 2], [-41, 8], [-37, 3], [-33, 8], [-29, 4], [-25, 8], [-21, 4], [-17, 8], [-13, 5], [-9, 5], [-5, 4]],
    leg2: [],
    arriveDelay: 5,
  },
  {
    id: 'ontime',
    label: 'On time',
    blurb: 'Small wobbles, stays green.',
    startBefore: TH.watchStartMin,
    leg1: [[-45, 0], [-30, 2], [-15, 1], [-5, 0]],
    leg2: [],
    arriveDelay: 0,
  },
];

export const isScenario = (x: unknown): x is Scenario => SCENARIOS.some((s) => s.id === x);

export function scriptFor(id: Scenario, trip: TripInput): Script {
  const def = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
  const a = trip.leg1.schedArr;
  return {
    leg1: def.leg1.map(([off, delayMin]) => ({ at: a + off, delayMin })),
    leg2: def.leg2.map(([off, delayMin]) => ({ at: a + off, delayMin })),
    arriveDelay: def.arriveDelay,
    start: a - def.startBefore,
  };
}

/** No scripted reports: before a scenario starts, or for a real feed. */
export const emptyScript = (trip: TripInput): Script => ({
  leg1: [],
  leg2: [],
  arriveDelay: 0,
  start: trip.leg1.schedArr - TH.watchStartMin,
});
