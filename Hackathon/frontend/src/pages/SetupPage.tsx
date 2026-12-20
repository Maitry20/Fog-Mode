import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { Leg, Station, TripInput } from '../types';
import { useApi } from '../lib/api';
import { saveRecentTrip } from '../lib/recentTrips';
import { fmt, parseHHMM } from '../lib/time';
import { DEFAULT_TRIP, STATIONS, trainsInto, trainsOutOf } from '../sim/data';
import { validateTrip } from '../sim/validate';
import { effectiveTransfer, TH } from '../sim/model';
import { ApiRequestError } from '../api/client';
import {
  RailwayTracks,
  TrainSprite,
  VerticalRailwayTracks,
  VerticalTrainSprite,
} from '../components/RailwayTracks';
import { Banner, btn, Card } from '../components/ui';

interface LegForm {
  trainNo: string;
  name?: string;
  from: string;
  to: string;
  dep: string;
  arr: string;
}

const toForm = (l: Leg): LegForm => ({ trainNo: l.trainNo, name: l.name, from: l.from, to: l.to, dep: fmt(l.schedDep), arr: fmt(l.schedArr) });
const fromForm = (f: LegForm): Leg => ({ trainNo: f.trainNo.trim(), name: f.name, from: f.from.trim(), to: f.to.trim(), schedDep: parseHHMM(f.dep), schedArr: parseHHMM(f.arr) });

const EMPTY_LEG = (partial: Partial<LegForm> = {}): LegForm => ({
  trainNo: '',
  name: undefined,
  from: '',
  to: '',
  dep: '',
  arr: '',
  ...partial,
});

const SAMPLE_STATION_IDS = new Set(['KOTA', 'RTM', 'BRC', 'MTJ', 'NAD', 'SWM']);

const input = 'w-full rounded-lg border border-line bg-card px-3 py-2.5 text-base outline-none focus:border-ink aria-invalid:border-2 aria-invalid:border-risk';
const label = 'mb-1 block text-sm font-medium text-muted';

/** What the home page hero needs to know about the form below it. */
export interface HeroLink {
  stationId: string;
  stationName: string;
  fogMode: boolean;
  /** holdMs: keep the hero on screen this long before opening the trip. */
  demo: (holdMs?: number) => void;
  busy: 'watch' | 'demo' | null;
  error: string | null;
}

export function SetupPage({
  embedded = false,
  onDepartChange,
  hero,
}: {
  embedded?: boolean;
  onDepartChange?: (departing: boolean) => void;
  hero?: (link: HeroLink) => ReactNode;
}) {
  const { api } = useApi();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedStation = searchParams.get('station');
  const [stations, setStations] = useState<Station[] | null>(null);
  const [stationQuery, setStationQuery] = useState('');
  const [stationId, setStationId] = useState(DEFAULT_TRIP.stationId);
  const [leg1, setLeg1] = useState<LegForm>(toForm(DEFAULT_TRIP.leg1));
  const [leg2, setLeg2] = useState<LegForm>(toForm(DEFAULT_TRIP.leg2));
  const [needsExtraTime, setExtra] = useState(false);
  const [fogMode, setFog] = useState(false);
  const [leadTimeMin, setLead] = useState(TH.defaultLeadMin);
  const [contact, setContact] = useState('');
  const [error, setError] = useState<{ error: string; field?: string } | null>(null);
  const [busy, setBusy] = useState<'watch' | 'demo' | null>(null);
  const [departing, setDeparting] = useState(false);

  useEffect(() => {
    if (!embedded) document.title = 'Watch a trip · Fog Mode';
    let alive = true;
    api
      .getStations()
      .then((s) => alive && setStations(s))
      .catch(() => alive && setStations(STATIONS));
    return () => {
      alive = false;
    };
  }, [api, embedded]);

  const allStations = stations ?? STATIONS;
  const filteredStations = useMemo(() => {
    const q = stationQuery.trim().toLowerCase();
    if (!q) return allStations;
    return allStations.filter((s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
  }, [allStations, stationQuery]);
  const station = allStations.find((s) => s.id === stationId);
  const into = useMemo(() => (station ? trainsInto(station.name) : []), [station]);
  const outOf = useMemo(() => (station ? trainsOutOf(station.name, parseHHMM(leg1.arr) || 0) : []), [station, leg1.arr]);

  const pickStation = (id: string) => {
    setStationId(id);
    const st = allStations.find((s) => s.id === id);
    if (!st) return;
    const a = trainsInto(st.name)[0];
    if (a) {
      setLeg1(toForm(a));
      const b = trainsOutOf(st.name, a.schedArr)[0];
      setLeg2(b ? toForm(b) : EMPTY_LEG({ from: st.name }));
    } else {
      setLeg1(EMPTY_LEG({ to: st.name }));
      setLeg2(EMPTY_LEG({ from: st.name }));
    }
  };

  useEffect(() => {
    if (!requestedStation) return;
    const match = allStations.find((s) => s.id.toUpperCase() === requestedStation.trim().toUpperCase());
    if (match && match.id !== stationId) {
      pickStation(match.id);
    }
  }, [requestedStation, allStations]);

  const onStationSearch = (q: string) => {
    setStationQuery(q);
    const trimmed = q.trim().toLowerCase();
    if (!trimmed) return;
    const matches = allStations.filter((s) => s.name.toLowerCase().includes(trimmed) || s.id.toLowerCase().includes(trimmed));
    if (matches.length > 0 && !matches.some((s) => s.id === stationId)) {
      pickStation(matches[0].id);
    }
  };

  const trip = (): TripInput => ({
    leg1: fromForm({ ...leg1, to: station?.name ?? leg1.to }),
    leg2: fromForm({ ...leg2, from: station?.name ?? leg2.from }),
    stationId,
    traveller: { needsExtraTime },
    fogMode,
    leadTimeMin,
    contact: contact.trim(),
  });

  const go = async (t: TripInput, scenario: 'brief' | 'ontime', which: 'watch' | 'demo', holdMs = 0) => {
    const v = validateTrip(t);
    if (v) {
      setError(v);
      document.getElementById(fieldId(v.field))?.focus();
      return;
    }
    setError(null);
    setBusy(which);
    setDeparting(true);
    if (!holdMs) onDepartChange?.(true);

    const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const departDelay = new Promise<void>((resolve) => setTimeout(resolve, reducedMotion ? 0 : holdMs || 800));

    try {
      const [{ tripId }] = await Promise.all([
        (async () => {
          const created = await api.createTrip(t);
          const stName = allStations.find((s) => s.id === t.stationId)?.name ?? t.leg1.to;
          saveRecentTrip(created.tripId, t, stName, api.mode);
          // The hero finishes pulling into the station before the clock starts.
          if (holdMs) await departDelay;
          await api.startSim(created.tripId, scenario, 10);
          return created;
        })(),
        departDelay,
      ]);
      navigate(`/trip/${tripId}`, { state: { fromDeparture: true } });
    } catch (e) {
      setDeparting(false);
      onDepartChange?.(false);
      setError({ error: e instanceof ApiRequestError ? e.message : 'Something went wrong. Try again.', field: e instanceof ApiRequestError ? e.field : undefined });
      setBusy(null);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    go(trip(), 'ontime', 'watch');
  };

  const demo = (holdMs = 0) => {
    const c = contact.trim();
    go({ ...DEFAULT_TRIP, contact: validateTrip({ ...DEFAULT_TRIP, contact: c }) ? '' : c }, 'brief', 'demo', holdMs);
  };

  const bad = (f: string) => error?.field === f || error?.field?.startsWith(`${f}.`);

  const baseTransfer = station?.platformChange ?? { min: 3, typical: 6, max: 10 };
  const activeTransfer = effectiveTransfer(baseTransfer, needsExtraTime);
  const arr1Min = parseHHMM(leg1.arr);
  const dep2Min = parseHHMM(leg2.dep);
  const rawGapMin = Number.isFinite(arr1Min) && Number.isFinite(dep2Min) ? dep2Min - arr1Min : null;
  const slackPreview = rawGapMin !== null ? rawGapMin - activeTransfer.typical : null;

  return (
    <div
      className={`mx-auto max-w-6xl transition-all duration-500 ${embedded ? '' : 'pb-24'} ${
        !embedded && departing ? 'pointer-events-none opacity-0 -translate-x-12' : ''
      }`}
    >
      {hero?.({ stationId, stationName: station?.name ?? '', fogMode, demo, busy, error: error && !error.field ? error.error : null })}
      {!embedded &&
        (!departing ? (
          <>
            <TrainSprite style={{ transform: 'translate3d(0, 0, 0)' }} />
            <RailwayTracks />
          </>
        ) : (
          <>
            <VerticalRailwayTracks />
            <VerticalTrainSprite className="animate-train-up-to-down" />
          </>
        ))}
      {!embedded && (
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 pt-4">
          <div>
            <h1 className="font-serif text-5xl leading-none sm:text-6xl">Watch a trip</h1>
            <p className="mt-3 max-w-2xl text-lg text-muted">
              Enter your trip details on the left. Everything Fog Mode computes automatically appears on the right.
            </p>
          </div>
          <button type="button" className={btn.secondary} onClick={() => demo()} disabled={!!busy}>
            {busy === 'demo' ? 'Starting…' : 'Try 2-min demo →'}
          </button>
        </div>
      )}

      <form id="setup" onSubmit={onSubmit} noValidate className="grid scroll-mt-24 gap-6 lg:grid-cols-[1.25fr_0.85fr] lg:items-start">
        {/* SECTION 1: USER-ENTERED INFORMATION ONLY */}
        <section aria-labelledby="section-user-input" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
            <h2 id="section-user-input" className="font-serif text-2xl">
              1. Information you enter
            </h2>
            <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-semibold text-ink">User input</span>
          </div>

          <Card
            title="Where do you change trains?"
            aside={<span className="font-mono text-xs font-semibold text-muted">01 · STATION</span>}
          >
            <label htmlFor="stationSearch" className={label}>
              Search all {allStations.length.toLocaleString()} Indian stations
            </label>
            <input
              id="stationSearch"
              type="search"
              className={`${input} mb-3`}
              placeholder="Filter by name or code (e.g. NDLS, CSTM, Howrah, Kota)…"
              value={stationQuery}
              onChange={(e) => onStationSearch(e.target.value)}
            />
            <label htmlFor="stationId" className={label}>
              Interchange station {stationQuery.trim() ? `(${filteredStations.length} matching)` : ''}
            </label>
            <select id="stationId" className={input} value={stationId} onChange={(e) => pickStation(e.target.value)} aria-invalid={bad('stationId')}>
              {filteredStations.length === 0 ? (
                <option value="" disabled>
                  No matching stations
                </option>
              ) : (
                filteredStations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.id})
                  </option>
                ))
              )}
            </select>
          </Card>

          <UserLegCard n={1} title="First train (into interchange)" leg={leg1} setLeg={setLeg1} options={into} bad={bad} />
          <UserLegCard n={2} title="Connecting train (out of interchange)" leg={leg2} setLeg={setLeg2} options={outOf} bad={bad} />

          <Card
            title="Traveller &amp; alert preferences"
            aside={<span className="font-mono text-xs font-semibold text-muted">04 · ALERTS</span>}
          >
            <div className="space-y-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" className="mt-1 size-5 accent-ink" checked={needsExtraTime} onChange={(e) => setExtra(e.target.checked)} />
                <span>
                  <span className="font-medium">I need extra time</span>
                  <span className="block text-sm text-muted">Luggage, elderly, wheelchair, small children.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" className="mt-1 size-5 accent-ink" checked={fogMode} onChange={(e) => setFog(e.target.checked)} />
                <span>
                  <span className="font-medium">Fog season</span>
                  <span className="block text-sm text-muted">Optional: widen arrival uncertainty when updates are patchy.</span>
                </span>
              </label>
              <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
                <div>
                  <label htmlFor="contact" className={label}>
                    Send alerts to
                  </label>
                  <input
                    id="contact"
                    className={input}
                    type="text"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@example.com or +91 98765 43210"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    aria-invalid={bad('contact')}
                    aria-describedby="contact-hint"
                  />
                  <p id="contact-hint" className="mt-1 text-sm text-muted">
                    Email works best. The first time, click the link in the confirmation email. Leave blank to just watch here.
                  </p>
                </div>
                <div>
                  <label htmlFor="leadTimeMin" className={label}>
                    Warn me
                  </label>
                  <select id="leadTimeMin" className={input} value={leadTimeMin} onChange={(e) => setLead(Number(e.target.value))} aria-invalid={bad('leadTimeMin')}>
                    {[5, 10, 15, 20, 30].map((m) => (
                      <option key={m} value={m}>
                        {m} min before arriving
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </Card>

          {error && (
            <Banner>
              <span>{error.error}</span>
            </Banner>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button type="submit" className={`${btn.primary} min-w-56 py-4 text-lg`} disabled={!!busy}>
              {busy === 'watch' ? 'Starting…' : 'Watch my trip'}
            </button>
            <button type="button" className={`${btn.secondary} py-4`} onClick={() => demo()} disabled={!!busy}>
              {busy === 'demo' ? 'Starting…' : 'Try 2-min demo →'}
            </button>
            <p className="text-sm text-muted">No sign-up. You get a link to this trip.</p>
          </div>
        </section>

        {/* SECTION 2: AUTO-FILLED & COMPUTED INFORMATION ONLY */}
        <aside aria-labelledby="section-auto-filled" className="space-y-4 lg:sticky lg:top-20">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
            <h2 id="section-auto-filled" className="font-serif text-2xl">
              2. Filled automatically
            </h2>
            <span className="rounded-full bg-ok-bg px-2.5 py-0.5 text-xs font-semibold text-ok">Auto-filled</span>
          </div>

          <Card className="bg-soft/45">
            <div className="mb-4 rounded-xl border border-line bg-card p-3.5">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Interchange route link</div>
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <span className="truncate">{leg1.from.trim() || 'Origin'}</span>
                <span className="h-px min-w-4 flex-1 border-t border-dashed border-muted/60" aria-hidden="true" />
                <span className="shrink-0 rounded-full border border-ink/20 bg-soft px-2.5 py-0.5 font-mono text-xs">
                  {station ? `${station.name} (${station.id})` : 'Interchange'}
                </span>
                <span className="h-px min-w-4 flex-1 border-t border-dashed border-muted/60" aria-hidden="true" />
                <span className="truncate text-right">{leg2.to.trim() || 'Destination'}</span>
              </div>
              <p className="mt-2 text-xs text-muted">
                First train arrives at <strong className="text-ink">{station?.name ?? '—'}</strong>; connecting train departs from{' '}
                <strong className="text-ink">{station?.name ?? '—'}</strong>.
              </p>
            </div>

            <dl className="space-y-3 text-sm">

              <div className="rounded-lg border border-line bg-card p-3">
                <dt className="font-medium text-muted">Train names (from sample timetable)</dt>
                <dd className="mt-1 space-y-1 text-ink">
                  <div>
                    <span className="text-muted">Train 1:</span>{' '}
                    <strong>{leg1.name ? `${leg1.trainNo} · ${leg1.name}` : leg1.trainNo ? `${leg1.trainNo} (custom)` : '—'}</strong>
                  </div>
                  <div>
                    <span className="text-muted">Train 2:</span>{' '}
                    <strong>{leg2.name ? `${leg2.trainNo} · ${leg2.name}` : leg2.trainNo ? `${leg2.trainNo} (custom)` : '—'}</strong>
                  </div>
                </dd>
              </div>

              <div className="rounded-lg border border-line bg-card p-3">
                <dt className="font-medium text-muted">Platform-change time</dt>
                <dd className="mt-1 text-base font-semibold text-ink tnum">
                  {activeTransfer.min}–{activeTransfer.max} min (usually {activeTransfer.typical} min)
                </dd>
                <dd className="mt-0.5 text-xs text-muted">
                  {station ? station.note : 'Select a station'} ·{' '}
                  {needsExtraTime ? 'Adjusted for extra time' : station && SAMPLE_STATION_IDS.has(station.id) ? 'Sample station data' : 'Estimated range'}
                </dd>
              </div>

              <div className="rounded-lg border border-line bg-card p-3">
                <dt className="font-medium text-muted">Connection buffer &amp; slack</dt>
                <dd className="mt-1 text-base font-semibold text-ink tnum">
                  {rawGapMin === null
                    ? 'Enter train times on the left'
                    : rawGapMin <= 0
                      ? `Invalid (${rawGapMin} min gap)`
                      : `${rawGapMin} min layover · ${slackPreview! >= 0 ? `+${slackPreview}` : slackPreview} min slack`}
                </dd>
                <dd className="mt-0.5 text-xs text-muted">
                  {rawGapMin !== null && rawGapMin > 0
                    ? `Layover minus ${activeTransfer.typical} min typical transfer`
                    : 'Calculated from Leg 1 arrival and Leg 2 departure'}
                </dd>
              </div>

              <div className="rounded-lg border border-line bg-card p-3">
                <dt className="font-medium text-muted">Monitoring &amp; rescue engine</dt>
                <dd className="mt-1 font-medium text-ink">
                  Watch starts {TH.watchStartMin} min before arrival · Alert lead {leadTimeMin} min
                </dd>
                <dd className="mt-0.5 text-xs text-muted">
                  {fogMode ? `Fog Mode on (${TH.fogMult}× uncertainty)` : 'Standard uncertainty (1×)'} · Backup trains ranked automatically
                </dd>
              </div>
            </dl>
          </Card>
        </aside>
      </form>
    </div>
  );
}

const fieldId = (f?: string) => {
  if (!f) return '';
  const [leg, k] = f.split('.');
  if (!k) return f;
  if ((leg === 'leg1' && k === 'to') || (leg === 'leg2' && k === 'from')) return 'stationId';
  return `${leg}-${k === 'schedDep' ? 'dep' : k === 'schedArr' ? 'arr' : k}`;
};

function UserLegCard({
  n,
  title,
  leg,
  setLeg,
  options,
  bad,
}: {
  n: 1 | 2;
  title: string;
  leg: LegForm;
  setLeg: (f: LegForm | ((f: LegForm) => LegForm)) => void;
  options: Leg[];
  bad: (f: string) => boolean | undefined;
}) {
  const id = `leg${n}`;
  const set = (k: keyof LegForm) => (e: { target: { value: string } }) => setLeg((f) => ({ ...f, [k]: e.target.value, ...(k === 'trainNo' ? { name: undefined } : {}) }));
  const chosen = options.find((o) => o.trainNo === leg.trainNo);

  return (
    <Card title={title} aside={<span className="font-mono text-xs font-semibold text-muted">{n === 1 ? '02 · LEG 1' : '03 · LEG 2'}</span>}>
      {options.length > 0 && (
        <div className="mb-4">
          <label htmlFor={`${id}-pick`} className={label}>
            Optional preset from sample timetable
          </label>
          <select
            id={`${id}-pick`}
            className={input}
            value={chosen ? chosen.trainNo : ''}
            onChange={(e) => {
              const o = options.find((x) => x.trainNo === e.target.value);
              if (o) setLeg(toForm(o));
            }}
          >
            <option value="">Choose a sample train…</option>
            {options.map((o) => (
              <option key={o.trainNo} value={o.trainNo}>
                {o.trainNo} {o.name} · {o.from} {fmt(o.schedDep)} → {o.to} {fmt(o.schedArr)}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <label htmlFor={`${id}-trainNo`} className={label}>
            Train no.
          </label>
          <input
            id={`${id}-trainNo`}
            className={`${input} tnum`}
            inputMode="numeric"
            placeholder="e.g. 12903"
            value={leg.trainNo}
            onChange={set('trainNo')}
            aria-invalid={bad(`${id}.trainNo`)}
          />
        </div>

        {n === 1 ? (
          <div>
            <label htmlFor={`${id}-from`} className={label}>
              From (origin)
            </label>
            <input
              id={`${id}-from`}
              className={input}
              placeholder="Origin station"
              value={leg.from}
              onChange={set('from')}
              aria-invalid={bad(`${id}.from`)}
            />
          </div>
        ) : (
          <div>
            <label htmlFor={`${id}-to`} className={label}>
              To (destination)
            </label>
            <input
              id={`${id}-to`}
              className={input}
              placeholder="Destination station"
              value={leg.to}
              onChange={set('to')}
              aria-invalid={bad(`${id}.to`)}
            />
          </div>
        )}

        <div>
          <label htmlFor={`${id}-dep`} className={label}>
            Departs
          </label>
          <input id={`${id}-dep`} type="time" className={`${input} tnum`} value={leg.dep} onChange={set('dep')} aria-invalid={bad(`${id}.schedDep`)} />
        </div>
        <div>
          <label htmlFor={`${id}-arr`} className={label}>
            Arrives
          </label>
          <input id={`${id}-arr`} type="time" className={`${input} tnum`} value={leg.arr} onChange={set('arr')} aria-invalid={bad(`${id}.schedArr`)} />
        </div>
      </div>
    </Card>
  );
}
