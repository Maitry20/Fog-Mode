export type PhoneState = 'watching' | 'risk' | 'safe';

const TEXT: Record<Exclude<PhoneState, 'watching'>, { title: string; body: string; time: string }> = {
  risk: { title: 'Connection at risk', body: 'Take the 07:15.\nDecide by 06:24.', time: '06:11' },
  safe: { title: 'Connection looks safe again', body: 'You should make the 06:46.', time: '06:20' },
};

/** The traveller's phone, propped against the glass. Shows the alert Fog Mode would send. */
export function Phone({ state, left, bottom, width }: { state: PhoneState; left: number; bottom: number; width: number }) {
  const t = state === 'watching' ? null : TEXT[state];
  const lit = !!t;
  return (
    <div className="pointer-events-none absolute z-[5]" style={{ left, bottom, width, fontSize: width / 18.5 }}>
      <div className="absolute inset-x-1 -bottom-1 h-2 rounded-full bg-black/60 blur-[5px]" />
      <div
        key={state}
        className={`relative rounded-[1.25em] bg-[linear-gradient(160deg,#4a4f53,#15181a_22%,#0c0e10_80%,#33383b)] p-[0.36em] ${lit ? 'phone-buzz' : ''}`}
        style={{
          aspectRatio: '2.02',
          boxShadow: lit
            ? `0 0 2.6em ${state === 'risk' ? 'rgba(255,120,90,.5)' : 'rgba(150,230,180,.42)'}, inset 0 0 0 1px rgba(255,255,255,.14)`
            : 'inset 0 0 0 1px rgba(255,255,255,.14)',
        }}
      >
        <div
          className="relative flex size-full flex-col overflow-hidden rounded-[0.95em]"
          style={{
            background: lit ? 'linear-gradient(150deg,#27445c,#4c5f6b 45%,#b98a63)' : 'linear-gradient(150deg,#16262f,#2c3f48 55%,#6b5a49)',
          }}
        >
          <div className="flex items-baseline justify-between px-[1em] pt-[0.6em] text-[#f6f1e6]">
            <span className="tnum font-serif text-[2.1em] leading-none">{t?.time ?? '06:10'}</span>
            <span className="text-[0.78em] opacity-75">Train 12903</span>
          </div>
          <div role="status" className="mt-auto p-[0.55em]">
            {t ? (
              <div className="phone-card flex items-start gap-[0.6em] rounded-[0.85em] bg-[#fbf8f1] p-[0.65em] text-[#14171c]">
                <span
                  className={`mt-[0.1em] grid size-[1.9em] shrink-0 place-items-center rounded-[0.5em] text-white ${state === 'risk' ? 'bg-risk' : 'bg-ok'}`}
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 20 20" className="size-[1.3em]" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    {state === 'risk' ? <path d="M10 4v7M10 15.4v.1" /> : <path d="M4.5 10.5l3.6 3.6 7.4-8" />}
                  </svg>
                </span>
                <span className="min-w-0 leading-[1.25]">
                  <span className="block whitespace-nowrap text-[0.96em] font-semibold tracking-[-0.01em]">{t.title}</span>
                  <span className="block whitespace-pre-line text-[0.94em] text-[#3c434b]">{t.body}</span>
                </span>
              </div>
            ) : (
              <p className="px-[0.45em] pb-[0.3em] text-[0.92em] text-[#f6f1e6]/75">Fog Mode is watching your connection</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
