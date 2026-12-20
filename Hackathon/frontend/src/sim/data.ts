import type { Leg, Minute, Station, TripInput } from '../types';
import { INDIA_STATIONS } from './stations';

/*
 * SAMPLE DATA. Station platform-change ranges and the timetable below are
 * illustrative, made up for the demo. They are not live or official railway data.
 * All-India station list comes from Wikipedia (List_of_railway_stations_in_India).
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

/** Sample timetable (one day). */
export const TIMETABLE: SampleTrain[] = [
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

const stopAt = (tr: SampleTrain, station: string) => tr.stops.findIndex((x) => x.station === station);

/** Trains that arrive at `station` from somewhere else: candidates for leg 1. */
export function trainsInto(station: string): Leg[] {
  return TIMETABLE.flatMap((tr) => {
    const i = stopAt(tr, station);
    if (i <= 0 || tr.stops[i].arr == null) return [];
    const o = tr.stops[0];
    return [{ trainNo: tr.trainNo, name: tr.name, from: o.station, to: station, schedDep: o.dep!, schedArr: tr.stops[i].arr! }];
  });
}

/** Trains that leave `station` after `after`: candidates for leg 2. To = the train's last stop. */
export function trainsOutOf(station: string, after: Minute = -Infinity): Leg[] {
  return TIMETABLE.flatMap((tr) => {
    const i = stopAt(tr, station);
    if (i < 0 || i === tr.stops.length - 1 || tr.stops[i].dep == null || tr.stops[i].dep! <= after) return [];
    const last = tr.stops[tr.stops.length - 1];
    return [{ trainNo: tr.trainNo, name: tr.name, from: station, to: last.station, schedDep: tr.stops[i].dep!, schedArr: last.arr! }];
  }).sort((a, b) => a.schedDep - b.schedDep);
}

/** Every later train from `from` that also calls at `to`, with its times there. */
export function servicesBetween(from: string, to: string): { trainNo: string; name: string; dep: Minute; arr: Minute; reliability: number }[] {
  return TIMETABLE.flatMap((tr) => {
    const i = stopAt(tr, from);
    const j = stopAt(tr, to);
    if (i < 0 || j <= i || tr.stops[i].dep == null || tr.stops[j].arr == null) return [];
    return [{ trainNo: tr.trainNo, name: tr.name, dep: tr.stops[i].dep!, arr: tr.stops[j].arr!, reliability: tr.reliability }];
  });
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
