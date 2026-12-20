import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import trainHeroImg from '../assets/pic1.jpeg';
import { RailwayTracks, TrainSprite } from '../components/RailwayTracks';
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
          {/* Full-screen pic1 background */}
          <div className="absolute inset-0" style={{ opacity: heroOpacity }}>
            <img
              src={trainHeroImg}
              alt="Indian Railways locomotive illustration"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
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

      {/* Moving train glued to the bottom track */}
      <TrainSprite
        trainRef={trainRef}
        style={{
          transform: `translate3d(${trainX.toFixed(1)}px, 0, 0)`,
          transition: departing ? 'transform 800ms cubic-bezier(0.4, 0, 0.2, 1)' : undefined,
        }}
      />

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

      {/* Persistent railway tracks across the bottom for all sections */}
      <RailwayTracks />
    </div>
  );
}
