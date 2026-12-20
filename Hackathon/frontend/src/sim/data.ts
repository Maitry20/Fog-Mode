import type { Leg, Minute, Station, TripInput } from '../types';
import { INDIA_STATIONS } from './stations';
import { INDIA_TIMETABLE } from './timetable';

/*
 * Station list comes from Wikipedia (List_of_railway_stations_in_India).
 * Scheduled train numbers, names, and timings combine 12 curated demo trains
 * with 2,264 real Indian Railways Express/Mail/Superfast/Rajdhani/Shatabdi/Duronto
 * timetables (DataMeet static dataset). Delays remain simulated by Fog Mode.
 */

const SAMPLE_STATIONS: Station[] = [
  { id: 'KOTA', name: 'Kota Jn', platformChange: { min: 5, typical: 8, max: 13 }, note: 'footbridge between platforms' },
  { id: 'RTM', name: 'Ratlam Jn', platformChange: { min: 6, typical: 11, max: 18 }, note: 'stairs and a crowded footbridge' },
  { id: 'BRC', name: 'Vadodara Jn', platformChange: { min: 5, typical: 9, max: 15 }, note: 'footbridge or subway' },
  { id: 'MTJ', name: 'Mathura Jn', platformChange: { min: 2, typical: 3, max: 6 }, note: 'usually the same platform' },
  { id: 'NAD', name: 'Nagda Jn', platformChange: { min: 3, typical: 5, max: 9 }, note: 'across the platform' },
  { id: 'SWM', name: 'Sawai Madhopur', platformChange: { min: 4, typical: 7, max: 12 }, note: 'footbridge' },
];

// Big stations whose code or name changed since the Wikipedia list. Old names stay searchable.
const big = (id: string, name: string): Station => ({ id, name, platformChange: { min: 5, typical: 9, max: 16 }, note: 'large station, estimated' });
const RENAMED: Station[] = [
  big('CSMT', 'Mumbai CSMT (Chhatrapati Shivaji Terminus)'),
  big('MMCT', 'Mumbai Central'),
  big('PRYJ', 'Prayagraj Jn (Allahabad)'),
  big('PCOI', 'Prayagraj Chheoki Jn'),
  big('DDU', 'Pt. Deen Dayal Upadhyaya Jn (Mughalsarai)'),
  big('VGLJ', 'Virangana Lakshmibai Jhansi Jn'),
  big('SMVB', 'SMVT Bengaluru'),
  big('RKMP', 'Rani Kamlapati (Habibganj, Bhopal)'),
  big('AYC', 'Ayodhya Cantt (Faizabad)'),
  big('DIVA', 'Diva Jn'),
  big('KMZ', 'Katni Murwara Jn'),
  big('KTES', 'Katni South Jn'),
  big('NITR', 'Nagpur Itwari Jn'),
  big('ROZA', 'Roza Jn'),
  big('KRJ', 'Khurja Jn'),
  big('SHRN', 'Sant Hirdaram Nagar Jn (Bairagarh)'),
  big('TKE', 'Tarikere Jn'),
];
const RETIRED = new Set(['CSTM', 'BCT', 'ALD', 'MGS', 'JHS', 'HBJ', 'FD', 'BWY', 'RAC', 'SWMM', 'DIV', 'SHS', 'SURM']);

export const STATIONS: Station[] = [...SAMPLE_STATIONS, ...RENAMED, ...INDIA_STATIONS.filter((x) => !RETIRED.has(x.id))];

const STATION_BY_ID = new Map<string, Station>(STATIONS.map((s) => [s.id, s]));

export const stationById = (id: string): Station | undefined => STATION_BY_ID.get(id);

export interface Stop {
  station: string;
  arr: Minute | null;
  dep: Minute | null;
}

export interface SampleTrain {
  trainNo: string;
  name: string;
  /** Share of days it runs on time (sample). */
  reliability: number;
  stops: Stop[];
}

const t = (h: number, m: number) => h * 60 + m;
const s = (station: string, arr: Minute | null, dep: Minute | null): Stop => ({ station, arr, dep });

/** Curated sample trains kept first for deterministic demo/test scenarios. */
const SAMPLE_TIMETABLE: SampleTrain[] = [
  // Into Kota
  {
    trainNo: '12903',
    name: 'Nizamuddin–Kota Express',
    reliability: 0.7,
    stops: [s('Hazrat Nizamuddin', null, t(1, 10)), s('Mathura Jn', t(2, 50), t(2, 55)), s('Sawai Madhopur', t(5, 0), t(5, 5)), s('Kota Jn', t(6, 30), null)],
  },
  {
    trainNo: '12059',
    name: 'Jaipur–Kota Intercity',
    reliability: 0.8,
    stops: [s('Jaipur Jn', null, t(4, 0)), s('Sawai Madhopur', t(5, 40), t(5, 45)), s('Kota Jn', t(6, 55), null)],
  },
  // Out of Kota towards Vadodara
  {
    trainNo: '19019',
    name: 'Kota–Vadodara Express',
    reliability: 0.78,
    stops: [s('Kota Jn', null, t(6, 46)), s('Nagda Jn', t(9, 5), t(9, 10)), s('Ratlam Jn', t(9, 55), t(10, 0)), s('Vadodara Jn', t(13, 20), null)],
  },
  {
    trainNo: '12955',
    name: 'Kota–Mumbai Superfast',
    reliability: 0.82,
    stops: [s('Kota Jn', null, t(7, 15)), s('Ratlam Jn', t(10, 5), t(10, 10)), s('Vadodara Jn', t(12, 55), t(13, 5)), s('Mumbai Central', t(17, 30), null)],
  },
  {
    trainNo: '22209',
    name: 'Kota–Vadodara Duronto',
    reliability: 0.9,
    stops: [s('Kota Jn', null, t(7, 40)), s('Vadodara Jn', t(13, 10), null)],
  },
  {
    trainNo: '19037',
    name: 'Kota–Vadodara Link',
    reliability: 0.7,
    stops: [s('Kota Jn', null, t(8, 35)), s('Nagda Jn', t(11, 10), t(11, 15)), s('Vadodara Jn', t(14, 50), null)],
  },
  {
    trainNo: '12961',
    name: 'Kota–Vadodara Superfast',
    reliability: 0.85,
    stops: [s('Kota Jn', null, t(9, 20)), s('Ratlam Jn', t(11, 55), t(12, 0)), s('Vadodara Jn', t(14, 30), null)],
  },
  {
    trainNo: '59811',
    name: 'Kota–Ratlam Passenger',
    reliability: 0.6,
    stops: [s('Kota Jn', null, t(7, 5)), s('Nagda Jn', t(10, 20), t(10, 25)), s('Ratlam Jn', t(11, 40), null)],
  },
  // Through Ratlam
  {
    trainNo: '12953',
    name: 'Nizamuddin–Ratlam Express',
    reliability: 0.72,
    stops: [s('Hazrat Nizamuddin', null, t(23, 50)), s('Kota Jn', t(4, 30), t(4, 40)), s('Ratlam Jn', t(8, 5), null)],
  },
  {
    trainNo: '19309',
    name: 'Ratlam–Ahmedabad Express',
    reliability: 0.75,
    stops: [s('Ratlam Jn', null, t(8, 30)), s('Vadodara Jn', t(11, 40), t(11, 45)), s('Ahmedabad Jn', t(13, 20), null)],
  },
  {
    trainNo: '12917',
    name: 'Ratlam–Ahmedabad Superfast',
    reliability: 0.84,
    stops: [s('Ratlam Jn', null, t(9, 10)), s('Vadodara Jn', t(12, 0), t(12, 5)), s('Ahmedabad Jn', t(13, 30), null)],
  },
  {
    trainNo: '19311',
    name: 'Ratlam–Ahmedabad Link',
    reliability: 0.68,
    stops: [s('Ratlam Jn', null, t(10, 15)), s('Vadodara Jn', t(13, 50), t(13, 55)), s('Ahmedabad Jn', t(15, 30), null)],
  },
];

/** Combined timetable: curated demo trains + real Indian Railways static timetable. */
// The dataset still uses the old names of renamed stations.
const CURRENT_CODE: Record<string, string> = { CSTM: 'CSMT', BCT: 'MMCT', ALD: 'PRYJ', MGS: 'DDU', JHS: 'VGLJ', HBJ: 'RKMP', FD: 'AYC', RAC: 'ROZA' };
const CURRENT_NAME = new Map(INDIA_STATIONS.flatMap((x) => (CURRENT_CODE[x.id] ? [[x.name, RENAMED.find((r) => r.id === CURRENT_CODE[x.id])!.name] as const] : [])));
export const TIMETABLE: SampleTrain[] = [
  ...SAMPLE_TIMETABLE,
  ...INDIA_TIMETABLE.map((tr) => ({ ...tr, stops: tr.stops.map((x) => ({ ...x, station: CURRENT_NAME.get(x.station) ?? x.station })) })),
];

const STATION_STOPS = new Map<string, { tr: SampleTrain; idx: number }[]>();
const TRAIN_STOP_MAP = new Map<SampleTrain, Map<string, number>>();

for (const tr of TIMETABLE) {
  const stopMap = new Map<string, number>();
  for (let i = 0; i < tr.stops.length; i++) {
    const st = tr.stops[i].station;
    if (!stopMap.has(st)) stopMap.set(st, i);
    let list = STATION_STOPS.get(st);
    if (!list) {
      list = [];
      STATION_STOPS.set(st, list);
    }
    list.push({ tr, idx: i });
  }
  TRAIN_STOP_MAP.set(tr, stopMap);
}

/** Trains that arrive at `station` from somewhere else: candidates for leg 1. */
export function trainsInto(station: string): Leg[] {
  const hits = STATION_STOPS.get(station) ?? [];
  const out: Leg[] = [];
  for (const { tr, idx: i } of hits) {
    const arr = tr.stops[i].arr;
    const o = tr.stops[0];
    if (i <= 0 || arr == null || o.dep == null) continue;
    out.push({ trainNo: tr.trainNo, name: tr.name, from: o.station, to: station, schedDep: o.dep, schedArr: arr });
  }
  return out;
}

/** Trains that leave `station` after `after`: candidates for leg 2. To = the train's last stop. */
export function trainsOutOf(station: string, after: Minute = -Infinity): Leg[] {
  const hits = STATION_STOPS.get(station) ?? [];
  const out: Leg[] = [];
  for (const { tr, idx: i } of hits) {
    const dep = tr.stops[i].dep;
    const last = tr.stops[tr.stops.length - 1];
    if (i === tr.stops.length - 1 || dep == null || dep <= after || last.arr == null) continue;
    out.push({ trainNo: tr.trainNo, name: tr.name, from: station, to: last.station, schedDep: dep, schedArr: last.arr });
  }
  return out.sort((a, b) => a.schedDep - b.schedDep);
}

/** Every later train from `from` that also calls at `to`, with its times there. */
export function servicesBetween(from: string, to: string): { trainNo: string; name: string; dep: Minute; arr: Minute; reliability: number }[] {
  const hits = STATION_STOPS.get(from) ?? [];
  const out: { trainNo: string; name: string; dep: Minute; arr: Minute; reliability: number }[] = [];
  for (const { tr, idx: i } of hits) {
    const j = TRAIN_STOP_MAP.get(tr)?.get(to);
    if (j === undefined || j <= i) continue;
    const dep = tr.stops[i].dep;
    const arr = tr.stops[j].arr;
    if (dep == null || arr == null) continue;
    // Overnight arrivals (arr <= dep) reach the destination the next day, so sort after same-day arrivals.
    out.push({ trainNo: tr.trainNo, name: tr.name, dep, arr: arr <= dep ? arr + 1440 : arr, reliability: tr.reliability });
  }
  return out;
}

/** The trip used by Demo mode (and, with the default lead time, the backtest). */
export const DEFAULT_TRIP: TripInput = {
  leg1: trainsInto('Kota Jn')[0],
  leg2: trainsOutOf('Kota Jn').find((l) => l.trainNo === '19019')!,
  stationId: 'KOTA',
  traveller: { needsExtraTime: false },
  fogMode: false,
  leadTimeMin: 15,
  contact: '',
};
