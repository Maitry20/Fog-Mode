import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import trainHeroVideo from '../assets/hero-train.mp4';
import {
  RailwayTracks,
  TrainSprite,
  VerticalRailwayTracks,
  VerticalTrainSprite,
} from '../components/RailwayTracks';
import { SetupPage } from './SetupPage';

export function HomePage() {
  const location = useLocation();
  const runwayRef = useRef<HTMLDivElement>(null);
  const trainRef = useRef<SVGSVGElement>(null);
  const setupRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(1280);
  const [trainWidth, setTrainWidth] = useState(220);
  const [headerHeight, setHeaderHeight] = useState(57);
  const [departing, setDeparting] = useState(false);

  useEffect(() => {
    document.title = 'Fog Mode';
    setDeparting(false);

    if ((location.state as { scrollToSetup?: boolean } | null)?.scrollToSetup) {
      requestAnimationFrame(() => {
        const runway = runwayRef.current;
        const header = document.querySelector('header');
        const hHeight = header ? header.getBoundingClientRect().height : 57;
        if (runway) {
          const targetY = Math.max(0, runway.offsetHeight - (window.innerHeight - hHeight));
          window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
        }
      });
    }

    let raf = 0;
    const measureAndUpdate = () => {
      const header = document.querySelector('header');
      const hHeight = header ? header.getBoundingClientRect().height : 57;
      setHeaderHeight(hHeight);

      setViewportWidth(window.innerWidth);
      setTrainWidth(trainRef.current?.getBoundingClientRect().width ?? 220);

      const runway = runwayRef.current;
      if (!runway) return;
      const rect = runway.getBoundingClientRect();
      const totalScroll = Math.max(1, runway.offsetHeight - (window.innerHeight - hHeight));
      const scrolled = Math.min(totalScroll, Math.max(0, hHeight - rect.top));
      setProgress(scrolled / totalScroll);
    };

    const onScrollOrResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measureAndUpdate);
    };

    measureAndUpdate();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, []);

  // Scroll-scrubbed positions:
  // 0 -> 0.72: train drives across pic1 (left -> right)
  // 0.72 -> 0.84: train exits off right edge as Setup section slides in from right
  // 0.84 -> 1.00: train pulls back into bottom-left on persistent tracks
  // When "Watch my trip" is pressed (departing === true), train drives automatically off the right edge!
  const maxTravel = Math.max(0, viewportWidth - trainWidth - 28);
  let trainX = 0;
  if (departing) {
    trainX = viewportWidth + 60;
  } else if (progress <= 0.72) {
    trainX = (progress / 0.72) * maxTravel;
  } else if (progress <= 0.84) {
    const exitT = (progress - 0.72) / 0.12;
    trainX = maxTravel + exitT * (trainWidth + 60);
  } else {
    const enterT = Math.min(1, (progress - 0.84) / 0.16);
    trainX = -(trainWidth + 32) * (1 - enterT);
  }

  const heroOpacity = progress < 0.72 ? 1 : Math.max(0, 1 - (progress - 0.72) / 0.22);
  const reveal = progress <= 0.72 ? 0 : Math.min(1, (progress - 0.72) / 0.28);
  const setupVisible = reveal > 0.05;

  const jumpToSetup = () => {
    const runway = runwayRef.current;
    if (!runway) return;
    const targetY = Math.max(0, runway.offsetHeight - (window.innerHeight - headerHeight));
    window.scrollTo({ top: targetY, behavior: 'smooth' });
  };

  const scrollBackToHero = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="relative overflow-x-clip">
      {/* Scroll runway: scrolling drives the train across the track to the right */}
      <div ref={runwayRef} className="relative h-[200dvh]">
        <div
          className="sticky w-full overflow-hidden"
          style={{ top: `${headerHeight}px`, height: `calc(100dvh - ${headerHeight}px)` }}
        >
          {/* Train cabin hero: crisp typography on left, animated train-window video on right (no Demo mode button) */}
          <div
            className="absolute inset-0 bg-gradient-to-b from-[#232b31] via-[#262f35] to-[#1f262b]"
            style={{ opacity: heroOpacity }}
          >
            <div className="mx-auto grid h-full max-w-7xl items-center gap-4 px-6 pb-12 pt-4 md:grid-cols-[0.82fr_1.18fr] md:px-10">
              <div className="z-10 max-w-md space-y-4">
                <h1 className="font-serif text-5xl leading-[0.98] tracking-tight text-[#f4f2ec] sm:text-6xl lg:text-[4.25rem]">
                  Will I make my connection?
                </h1>
                <p className="text-base leading-relaxed text-[#cfd6dc] sm:text-lg">
                  Tell us your two trains. We watch the first one and only message you when the connection is really at risk, with the next train to take instead.
                </p>
              </div>

              <div className="relative h-full max-h-[78%] w-full overflow-hidden rounded-2xl">
                <video
                  src={trainHeroVideo}
                  autoPlay
                  loop
                  muted
                  playsInline
                  aria-label="Animated Indian train window passing Sawai Madhopur as winter fog rolls in"
                  className="h-full w-full object-cover object-center"
                />
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-[#242d33] to-transparent"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

          {/* Subtle scroll prompt that fades once the train starts moving */}
          {progress < 0.15 && (
            <button
              type="button"
              onClick={jumpToSetup}
              className="absolute bottom-14 right-4 z-20 rounded-full border border-line/90 bg-card/90 px-3.5 py-1.5 text-xs font-semibold text-ink shadow-sm backdrop-blur-xs transition-opacity hover:bg-card sm:right-8"
              style={{ opacity: Math.max(0, 1 - progress / 0.15) }}
            >
              Scroll to start trip ↓
            </button>
          )}
        </div>
      </div>

      {/* Horizontal train & track during scroll; switches to left vertical track + up-to-down train on Watch my trip */}
      {!departing ? (
        <>
          <TrainSprite
            trainRef={trainRef}
            style={{
              transform: `translate3d(${trainX.toFixed(1)}px, 0, 0)`,
            }}
          />
          <RailwayTracks />
        </>
      ) : (
        <>
          <VerticalRailwayTracks />
          <VerticalTrainSprite className="animate-train-up-to-down" />
        </>
      )}

      {/* Next section slides in horizontally from the right side */}
      <div
        ref={setupRef}
        className={`relative z-20 mx-auto -mt-[calc(100dvh-5rem)] w-full max-w-6xl px-4 pb-28 pt-6 will-change-transform sm:px-6 ${
          setupVisible && !departing ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
        style={{
          opacity: departing ? 0 : reveal,
          transform: departing
            ? 'translate3d(-10%, 0, 0)'
            : `translate3d(${((1 - reveal) * 100).toFixed(2)}%, 0, 0)`,
          transition: departing ? 'transform 550ms ease-in, opacity 450ms ease-in' : undefined,
        }}
      >
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={scrollBackToHero}
            className="rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted shadow-2xs transition-colors hover:border-ink hover:text-ink"
          >
            ↑ Scroll back to train view
          </button>
        </div>
        <SetupPage embedded onDepartChange={setDeparting} />
      </div>
    </div>
  );
}
