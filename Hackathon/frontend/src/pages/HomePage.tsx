import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { VerticalRailwayTracks, VerticalTrainSprite } from '../components/RailwayTracks';
import { CoachWindow } from '../scene/CoachWindow';
import type { PhoneState } from '../scene/Phone';
import { DEFAULT_TRIP } from '../sim/data';
import { SetupPage, type HeroLink } from './SetupPage';

const toSetup = (behavior: ScrollBehavior) => document.getElementById('setup')?.scrollIntoView({ behavior, block: 'start' });

export function HomePage() {
  const location = useLocation();
  const [params] = useSearchParams();
  const [departing, setDeparting] = useState(false);

  // "Back to setup" and the station list land on the form, not the hero.
  const wantsSetup = Boolean((location.state as { scrollToSetup?: boolean } | null)?.scrollToSetup) || params.has('station');
  useEffect(() => {
    document.title = 'Fog Mode';
    setDeparting(false);
    if (wantsSetup) requestAnimationFrame(() => toSetup('instant' as ScrollBehavior));
  }, [wantsSetup]);

  return (
    <>
      <div className={`mx-auto max-w-6xl px-4 pb-20 transition-opacity duration-500 sm:px-6 ${departing ? 'pointer-events-none opacity-40' : ''}`}>
        <SetupPage embedded onDepartChange={setDeparting} hero={(link) => <Hero {...link} />} />
      </div>
      {departing && (
        <>
          <VerticalRailwayTracks />
          <VerticalTrainSprite className="animate-train-up-to-down" />
        </>
      )}
    </>
  );
}

const ARRIVAL_MS = 3900;

function Hero({ stationId, stationName, fogMode, demo, busy, error }: HeroLink) {
  const [foggy, setFoggy] = useState(false);
  const [phone, setPhone] = useState<PhoneState>('watching');
  const [arriving, setArriving] = useState(false);
  const story = useRef<ReturnType<typeof setTimeout>[]>([]);
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const endStory = () => story.current.forEach(clearTimeout);

  // Tell the story once by itself: the fog comes down, then lifts.
  useEffect(() => {
    if (calm()) return;
    story.current = [setTimeout(() => setFoggy(true), 3500), setTimeout(() => setFoggy(false), 12000)];
    return endStory;
  }, []);

  // Ticking "Fog season" in the form brings the fog down here too.
  const lastFogMode = useRef(fogMode);
  useEffect(() => {
    if (lastFogMode.current === fogMode) return;
    lastFogMode.current = fogMode;
    endStory();
    setFoggy(fogMode);
  }, [fogMode]);

  // The phone follows the fog a moment later.
  useEffect(() => {
    const t = setTimeout(() => setPhone((p) => (foggy ? 'risk' : p === 'risk' ? 'safe' : p)), 1500);
    return () => clearTimeout(t);
  }, [foggy]);

  // If starting the demo failed, the train pulls away again.
  useEffect(() => {
    if (!busy) setArriving(false);
  }, [busy]);

  const startDemo = () => {
    endStory();
    setFoggy(false);
    setArriving(true);
    demo(ARRIVAL_MS);
  };

  return (
    <div className="-mt-4 mb-10">
      <CoachWindow
        fog={foggy ? 0.86 : 0.1}
        foggy={foggy}
        onFog={(on) => {
          endStory();
          setFoggy(on);
        }}
        phone={phone}
        arriving={arriving}
        sun={0.1}
        moving
        stationId={arriving ? DEFAULT_TRIP.stationId : stationId}
        stationName={arriving ? DEFAULT_TRIP.leg1.to : stationName}
        label={`The view from an Indian train window: ${foggy ? 'thick fog over' : 'a clear winter morning over'} mustard fields, trees, temples and villages going past.`}
      >
        <h1 className="font-serif text-5xl leading-[0.98] lg:text-6xl xl:text-7xl">Will I make my connection?</h1>
        <p className="mt-4 text-lg text-[#f3ecdd]/80">
          Tell us your two trains. We watch the first one and only message you when the connection is really at risk, with the next train to take
          instead.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={startDemo}
            disabled={!!busy}
            className="rounded-xl bg-[#f2bd1d] px-5 py-3 text-base font-semibold text-[#17150f] transition-colors hover:bg-[#ffd04a] disabled:opacity-60"
          >
            {arriving ? 'Arriving at Kota…' : busy === 'demo' ? 'Starting…' : 'Try 2-min demo'}
          </button>
          <button
            type="button"
            onClick={() => toSetup(calm() ? 'auto' : 'smooth')}
            className="rounded-xl border border-[#f3ecdd]/35 px-5 py-3 text-base font-semibold text-[#f3ecdd] transition-colors hover:border-[#f3ecdd] hover:bg-white/5"
          >
            Enter my trains
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-risk-bg px-3 py-2 text-sm font-medium text-risk">
            {error}
          </p>
        )}
      </CoachWindow>
    </div>
  );
}
