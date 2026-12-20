import type { ControlAction, Scenario, TripState } from '../types';
import { SPEEDS } from '../types';
import { SCENARIOS } from '../sim/scenarios';
import { btn } from './ui';

export interface SimActions {
  start(scenario: Scenario): void;
  control(action: ControlAction, speed?: number): void;
  delay(delta: number): void;
  recover(): void;
  busy: boolean;
}

export function SimPanel({ s, act, open, setOpen }: { s: TripState; act: SimActions; open: boolean; setOpen(o: boolean): void }) {
  const canReport = !!s.scenario && !s.arrived && !s.finished;
  return (
    <section className="rounded-xl border border-dashed border-ink/40 bg-paper" aria-labelledby="sim-h">
      <h2 id="sim-h">
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 rounded-xl px-4 py-3 text-left sm:px-5"
          aria-expanded={open}
          aria-controls="sim-body"
          onClick={() => setOpen(!open)}
        >
          <span>
            <span className="text-xs font-semibold uppercase tracking-widest text-muted">Simulation</span>
            <span className="block text-sm text-muted">Demo controls. A real trip would use the live train feed.</span>
          </span>
          <span className="text-xl" aria-hidden="true">
            {open ? '−' : '+'}
          </span>
        </button>
      </h2>
      {open && (
        <div id="sim-body" className="space-y-4 px-4 pb-4 sm:px-5 sm:pb-5">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-muted">Scenario</legend>
            <div className="grid grid-cols-2 gap-2">
              {SCENARIOS.map((sc) => (
                <button key={sc.id} type="button" className={`${btn.chip} h-auto flex-col items-start py-2 text-left`} aria-pressed={s.scenario === sc.id} onClick={() => act.start(sc.id)} disabled={act.busy}>
                  <span>{sc.label}</span>
                  <span className="text-xs font-normal opacity-70">{sc.blurb}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-end gap-4">
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-muted">Speed</legend>
              <div className="flex gap-2">
                {SPEEDS.map((v) => (
                  <button key={v} type="button" className={btn.chip} aria-pressed={s.speed === v} onClick={() => act.control(s.running ? 'resume' : 'pause', v)} disabled={act.busy}>
                    {v}×
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="flex gap-2">
              {s.running ? (
                <button type="button" className={btn.chip} onClick={() => act.control('pause')} disabled={act.busy}>
                  Pause <kbd className="text-xs opacity-60">space</kbd>
                </button>
              ) : (
                <button type="button" className={btn.chip} onClick={() => act.control('resume')} disabled={act.busy || s.finished || !s.scenario}>
                  Resume <kbd className="text-xs opacity-60">space</kbd>
                </button>
              )}
              <button type="button" className={btn.chip} onClick={() => act.control('restart')} disabled={act.busy || !s.scenario}>
                Restart
              </button>
            </div>
          </div>

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-muted">Chaos (train {s.trip.leg1.trainNo})</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button type="button" className={btn.chip} onClick={() => act.delay(4)} disabled={!canReport || act.busy}>
                Delay +4 <kbd className="text-xs opacity-60">+</kbd>
              </button>
              <button type="button" className={btn.chip} onClick={() => act.delay(-4)} disabled={!canReport || act.busy}>
                Delay −4 <kbd className="text-xs opacity-60">−</kbd>
              </button>
              <button type="button" className={btn.chip} onClick={() => act.control('silence')} disabled={!canReport || act.busy || s.feedSilent}>
                Feed goes silent <kbd className="text-xs opacity-60">S</kbd>
              </button>
              <button type="button" className={btn.chip} onClick={act.recover} disabled={!canReport || act.busy}>
                Train recovers <kbd className="text-xs opacity-60">R</kbd>
              </button>
            </div>
            <p className="mt-2 text-xs text-muted">Reports entered here take over from the scripted feed. “Train recovers” reports it back on time.</p>
          </fieldset>
        </div>
      )}
    </section>
  );
}
