import type { ReactNode } from 'react';
import type { RiskLevel } from '../types';

export function Card({ title, children, className = '', aside }: { title?: ReactNode; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={`card-elevated rounded-2xl border border-line bg-card p-4 sm:p-5 ${className}`}>
      {title && (
        <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-serif text-2xl leading-tight">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export const LEVEL: Record<RiskLevel, { word: string; long: string; fg: string; bg: string; mark: string }> = {
  green: { word: 'Safe', long: 'Safe', fg: 'text-ok', bg: 'bg-ok-bg', mark: 'bg-ok' },
  amber: { word: 'Watch', long: 'Watching', fg: 'text-watch', bg: 'bg-watch-bg', mark: 'bg-watch-mark' },
  red: { word: 'Act now', long: 'Act now', fg: 'text-risk', bg: 'bg-risk-bg', mark: 'bg-risk' },
};

/** Shape differs per level so colour is never the only signal. */
export function LevelIcon({ level, className = 'size-6' }: { level: RiskLevel; className?: string }) {
  if (level === 'green')
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="currentColor" />
        <path d="M7 12.5l3.2 3.2L17 9" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (level === 'amber')
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path d="M12 2.5L22.5 21h-21z" fill="currentColor" />
        <path d="M12 9v5.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="12" cy="17.6" r="1.4" fill="#fff" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z" fill="currentColor" />
      <path d="M12 6.5v7" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="12" cy="17.2" r="1.5" fill="#fff" />
    </svg>
  );
}

export function LevelBadge({ level, size = 'md' }: { level: RiskLevel; size?: 'md' | 'lg' }) {
  const l = LEVEL[level];
  return (
    <span className={`inline-flex items-center gap-2 rounded-full ${l.bg} ${l.fg} ${size === 'lg' ? 'px-4 py-1.5 text-lg' : 'px-2.5 py-0.5 text-sm'} font-semibold`}>
      <LevelIcon level={level} className={size === 'lg' ? 'size-6' : 'size-4'} />
      {l.word}
    </span>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`rounded-2xl bg-soft motion-safe:animate-pulse ${className}`} aria-hidden="true" />;
}

export const btn = {
  primary:
    'inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-5 py-3 text-base font-semibold text-paper shadow-xs transition-all duration-150 hover:bg-black active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50',
  secondary:
    'inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-medium text-ink transition-all duration-150 hover:border-ink hover:bg-soft/40 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50',
  chip: 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-card px-3 text-sm font-medium transition-all duration-150 hover:border-ink hover:bg-soft/40 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper',
};

export function Banner({ tone = 'risk', children }: { tone?: 'risk' | 'watch' | 'info'; children: ReactNode }) {
  const c = tone === 'risk' ? 'border-risk/40 bg-risk-bg text-risk' : tone === 'watch' ? 'border-watch/40 bg-watch-bg text-watch' : 'border-info/30 bg-card text-info';
  return (
    <div role={tone === 'risk' ? 'alert' : 'status'} className={`mb-4 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm ${c}`}>
      {children}
    </div>
  );
}
