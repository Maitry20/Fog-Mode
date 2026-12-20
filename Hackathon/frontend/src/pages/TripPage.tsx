import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import type { ControlAction, RiskLevel, Scenario, TripState } from '../types';
import { getMock, useApi } from '../lib/api';
import { loadRecentTrips, saveRecentTrip } from '../lib/recentTrips';
import { usePolling } from '../lib/usePolling';
import { simNow, useTick } from '../lib/useSimNow';
import { fmt, pct } from '../lib/time';
import { ApiRequestError, type LiveSyncResponse } from '../api/client';
import { VerticalRailwayTracks, VerticalTrainSprite } from '../components/RailwayTracks';
import { Banner, btn, Card, Skeleton } from '../components/ui';
import { RiskMeter } from '../components/RiskMeter';
import { Timeline } from '../components/Timeline';
import { AlertCard, AlertHistory, Freshness, RescuePlan, WhyPanel } from '../components/TripPanels';
import { LivePanel } from '../components/LivePanel';
import { SimPanel, type SimActions } from '../components/SimPanel';

const FAV: Record<RiskLevel, string> = { green: '#17673f', amber: '#d98a12', red: '#a3201a' };

function setFavicon(level: RiskLevel | null) {
  const color = level ? FAV[level] : '#14171c';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="${color}"/></svg>`;
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function TripPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const fromDeparture = Boolean((location.state as { fromDeparture?: boolean } | null)?.fromDeparture);
  const { api, envMode, offline, setOffline } = useApi();
  const navigate = useNavigate();

  // Allow deliberate upward scroll at the very top of the result view to return to trip setup.
  useEffect(() => {
    if (!fromDeparture) return;
    let upAccum = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      if (window.scrollY > 2 || e.deltaY >= 0) {
        upAccum = 0;
        return;
      }
      upAccum += e.deltaY;
      clearTimeout(timer);
      timer = setTimeout(() => {
        upAccum = 0;
      }, 350);
      if (upAccum <= -180) {
        navigate('/', { state: { scrollToSetup: true } });
      }
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('wheel', onWheel);
    };
  }, [fromDeparture, navigate]);
  const poll = usePolling(id ? `${api.mode}:${id}` : null, () => api.getState(id));
  const [s, setS] = useState<TripState | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [simOpen, setSimOpen] = useState(true);
  const [liveSync, setLiveSync] = useState<LiveSyncResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveErr, setLiveErr] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const seenAlerts = useRef<string | null>(null);
  useTick(250);

  useEffect(() => {
    if (poll.data) {
      setS(poll.data);
      if (!loadRecentTrips().some((t) => t.tripId === poll.data!.tripId)) {
        saveRecentTrip(poll.data.tripId, poll.data.trip, poll.data.trip.leg1.to, api.mode);
      }
    }
  }, [poll.data, api.mode]);
  useEffect(() => {
    setS(null);
    setLiveSync(null);
    setLiveErr(null);
  }, [id, api]);

  const handleSyncLive = async () => {
    if (!api.syncLive || !id) return;
    setLiveBusy(true);
    setLiveErr(null);
    try {
      const res = await api.syncLive(id);
      setLiveSync(res);
      poll.refresh();
    } catch (e) {
      setLiveErr(e instanceof ApiRequestError ? e.message : 'Could not fetch live RailRadar status.');
    } finally {
      setLiveBusy(false);
    }
  };

  // Tab title, favicon, and announce new alerts to screen readers.
  useEffect(() => {
    if (!s) {
      document.title = 'Fog Mode';
      setFavicon(null);
      return;
    }
    const word = s.level === 'red' ? 'RISK' : s.level === 'amber' ? 'WATCH' : 'OK';
    document.title = `Fog Mode: ${word} ${pct(s.pMiss)}%`;
    setFavicon(s.level);
    const last = s.alerts[s.alerts.length - 1];
    if (last && seenAlerts.current !== null && last.key !== seenAlerts.current) setAnnounce(last.message);
    seenAlerts.current = last?.key ?? '';
  }, [s]);
  useEffect(
    () => () => {
      document.title = 'Fog Mode';
      setFavicon(null);
    },
    [],
  );

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      setActionError(null);
      try {
        await fn();
        poll.refresh();
      } catch (e) {
        setActionError(e instanceof ApiRequestError ? e.message : 'That did not work. Try again.');
      } finally {
        setBusy(false);
      }
    },
    [poll],
  );

  const act: SimActions = {
    busy,
    start: (scenario: Scenario) => run(() => api.startSim(id, scenario, s?.speed ?? 10)),
    control: (action: ControlAction, speed?: number) => run(() => api.control(id, action, speed)),
    delay: (delta: number) => run(() => api.reportDelay(id, 1, { delta })),
    recover: () => run(() => api.reportDelay(id, 1, { absolute: 0 })),
  };
  const actRef = useRef(act);
  actRef.current = act;
  const sRef = useRef(s);
  sRef.current = s;

  // Demo shortcuts: + / - delay, space pause, S silence, R recover.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable) return;
      const st = sRef.current;
      if (!st || st.live || actRef.current.busy) return;
      const live = !!st.scenario && !st.arrived && !st.finished;
      if ((e.key === '+' || e.key === '=') && live) actRef.current.delay(4);
      else if ((e.key === '-' || e.key === '_') && live) actRef.current.delay(-4);
      else if (e.key === ' ') {
        e.preventDefault();
        if (st.running) actRef.current.control('pause');
        else if (!st.finished && st.scenario) actRef.current.control('resume');
      } else if ((e.key === 's' || e.key === 'S') && live && !st.feedSilent) actRef.current.control('silence');
      else if ((e.key === 'r' || e.key === 'R') && live) actRef.current.recover();
      else return;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const goOffline = async () => {
    const last = s;
    setOffline(true);
    if (!last) return navigate('/');
    // Recreate this trip in the browser and carry on there.
    const m = getMock();
    const { tripId } = await m.createTrip(last.trip);
    if (last.scenario) await m.startSim(tripId, last.scenario, last.speed);
    navigate(`/trip/${tripId}`);
  };

  const notFound = poll.error instanceof ApiRequestError && poll.error.status === 404;
  const down = api.mode === 'live' && poll.failures >= 3 && !notFound;

  if (notFound && !s)
    return (
      <Card title="We couldn't find that trip" className="mx-auto mt-8 max-w-xl">
        <p className="text-muted">{poll.error!.message}</p>
        <Link to="/" className={`${btn.primary} mt-4`}>
          Watch a new trip
        </Link>
      </Card>
    );

  return (
    <div className="pb-16 pl-12 sm:pl-16">
      <div className={fromDeparture ? 'animate-slide-from-right' : ''}>
        <div className="sr-only" aria-live="assertive" aria-atomic="true">
          {announce}
        </div>

        {down && (
          <Banner>
            <span className="font-medium">Can't reach the Fog Mode server. Retrying…</span>
            <button type="button" className={btn.secondary} onClick={goOffline}>
              Switch to offline demo (mock)
            </button>
          </Banner>
        )}
        {actionError && (
          <Banner tone="watch">
            <span>{actionError}</span>
          </Banner>
        )}
        {envMode === 'live' && offline && !down && (
          <Banner tone="info">
            <span>Offline demo: everything runs in this browser.</span>
          </Banner>
        )}

        {!s ? (
          <TripSkeleton failed={!!poll.error && !down} />
        ) : (
          <>
            <TripHeading s={s} />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <div className="space-y-4">
                <AlertCard s={s} now={simNow(s, poll.fetchedAt)} />
                <RiskMeter s={s} />
                <Freshness s={s} />
                <Timeline s={s} now={simNow(s, poll.fetchedAt)} />
              </div>
              <div className="space-y-4">
                {api.syncLive && !s.live && (
                  <LiveRailRadarCard
                    trainNo={s.trip.leg1.trainNo}
                    liveSync={liveSync}
                    busy={liveBusy}
                    error={liveErr}
                    onSync={handleSyncLive}
                  />
                )}
                {s.live ? <LivePanel s={s} /> : <SimPanel s={s} act={act} open={simOpen} setOpen={setSimOpen} />}
                <RescuePlan s={s} now={simNow(s, poll.fetchedAt)} />
                <WhyPanel s={s} />
                <AlertHistory s={s} />
              </div>
            </div>
          </>
        )}
      </div>

      <VerticalRailwayTracks />
      <VerticalTrainSprite
        className={fromDeparture ? 'animate-train-settle-top' : ''}
        style={fromDeparture ? undefined : { transform: 'translate3d(0, 72px, 0)' }}
      />
    </div>
  );
}

function TripHeading({ s }: { s: TripState }) {
  const { leg1, leg2 } = s.trip;
  const statusLabel = s.live && s.running ? 'Live' : s.running ? `Running · ${s.speed}×` : s.finished ? 'Finished' : 'Paused';
  const statusClass = s.running ? 'bg-ok-bg text-ok' : s.finished ? 'bg-soft text-ink' : 'bg-watch-bg text-watch';

  return (
    <div className="mb-5 border-b border-line/70 pb-4 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div className="flex items-center gap-2">
          <Link to="/" state={{ scrollToSetup: true }} className="font-medium text-info hover:underline">
            ← Back to setup
          </Link>
          <span aria-hidden="true">·</span>
          <Link to="/trips" className="hover:text-ink hover:underline">
            Recent trips
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-mono">{s.tripId}</span>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 font-semibold ${statusClass}`}>{statusLabel}</span>
      </div>
      <h1 className="mt-2 font-serif text-3xl leading-tight sm:text-4xl">
        {leg1.from} → <span className="whitespace-nowrap">{leg1.to}</span> → {leg2.to}
      </h1>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted tnum">
        <span className="rounded-md border border-line bg-card px-2 py-0.5 text-ink">
          Leg 1: <strong>{leg1.trainNo}</strong> (due {fmt(leg1.schedArr)})
        </span>
        <span className="rounded-md border border-line bg-card px-2 py-0.5 text-ink">
          Leg 2: <strong>{leg2.trainNo}</strong> (dep {fmt(leg2.schedDep)})
        </span>
        {s.trip.traveller.needsExtraTime && <span className="rounded-md bg-soft px-2 py-0.5">Extra time</span>}
        {s.trip.fogMode && <span className="rounded-md bg-watch-bg px-2 py-0.5 text-watch">Fog season</span>}
        {s.trip.contact && <span className="rounded-md bg-soft px-2 py-0.5">Alerts → {s.trip.contact}</span>}
      </div>
    </div>
  );
}

function LiveRailRadarCard({
  trainNo,
  liveSync,
  busy,
  error,
  onSync,
}: {
  trainNo: string;
  liveSync: LiveSyncResponse | null;
  busy: boolean;
  error: string | null;
  onSync: () => void;
}) {
  const leg1 = liveSync?.leg1;
  return (
    <Card title="Live Indian Railways feed">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          Fetch real-time delay for train <span className="font-semibold text-ink">{trainNo}</span> via RailRadar.
        </p>
        <button type="button" className={btn.secondary} onClick={onSync} disabled={busy}>
          {busy ? 'Syncing…' : 'Sync live status'}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-risk">{error}</p>}
      {liveSync && !liveSync.synced && liveSync.reason && <p className="mt-2 text-xs text-muted">{liveSync.reason}</p>}
      {liveSync?.synced && leg1 && (
        <div className="mt-3 space-y-1.5 rounded-lg border border-line bg-paper p-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-ink">
              {leg1.trainNo} · {leg1.trainName}
            </span>
            <span className={`rounded-full px-2 py-0.5 font-semibold tnum ${(liveSync.leg1DelayMin ?? 0) > 0 ? 'bg-watch-bg text-watch' : 'bg-ok-bg text-ok'}`}>
              {(liveSync.leg1DelayMin ?? 0) > 0 ? `+${liveSync.leg1DelayMin} min delay` : 'On time'}
            </span>
          </div>
          {leg1.currentLocation && (
            <p className="text-muted">
              At <span className="font-medium text-ink">{leg1.currentLocation.stationName}</span> ({leg1.currentLocation.stationCode}) ·{' '}
              {leg1.currentLocation.status}
              {typeof leg1.currentLocation.speedKmh === 'number' ? ` · ${leg1.currentLocation.speedKmh} km/h` : ''}
            </p>
          )}
          {(leg1.previousHalt || leg1.nextHalt) && (
            <p className="text-muted">
              {leg1.previousHalt ? `Prev: ${leg1.previousHalt.stationName}` : ''}
              {leg1.previousHalt && leg1.nextHalt ? ' → ' : ''}
              {leg1.nextHalt ? `Next: ${leg1.nextHalt.stationName}` : ''}
            </p>
          )}
          <p className="text-[11px] text-muted">Pushed to EventBridge delay feed.</p>
        </div>
      )}
    </Card>
  );
}

function TripSkeleton({ failed }: { failed: boolean }) {
  return (
    <div aria-busy="true" aria-label="Loading trip">
      {failed && <p className="mb-3 text-sm text-muted">Still trying to load this trip…</p>}
      <Skeleton className="mb-4 h-10 w-2/3" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-56" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-48" />
          <Skeleton className="h-64" />
        </div>
      </div>
    </div>
  );
}
