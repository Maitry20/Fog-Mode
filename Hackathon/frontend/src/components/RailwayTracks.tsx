import type { CSSProperties, Ref } from 'react';

function TrainSvgBody() {
  return (
    <>
      <rect x="198" y="74" width="16" height="6" rx="1" fill="#1e242b" />
      {/* Blue ICF Coach */}
      <g>
        <rect x="12" y="34" width="188" height="54" rx="5" fill="#134280" stroke="#0c2b54" strokeWidth="1.5" />
        <path d="M16 34 Q106 24 196 34 Z" fill="#5e6873" />
        <rect x="13" y="49" width="186" height="19" fill="#d8ecf8" />
        <rect x="13" y="68" width="186" height="3.5" fill="#e9b928" />
        <rect x="20" y="41" width="14" height="44" rx="1.5" fill="#0f3466" stroke="#8cb6de" strokeWidth="1" />
        <rect x="178" y="41" width="14" height="44" rx="1.5" fill="#0f3466" stroke="#8cb6de" strokeWidth="1" />
        {[44, 70, 96, 122, 148].map((wx) => (
          <g key={wx}>
            <rect x={wx} y="51" width="18" height="14" rx="2" fill="#1c2733" stroke="#9ec4e6" strokeWidth="1" />
            <line x1={wx + 2} y1="56" x2={wx + 16} y2="56" stroke="#7c8b99" strokeWidth="0.9" />
            <line x1={wx + 2} y1="60" x2={wx + 16} y2="60" stroke="#7c8b99" strokeWidth="0.9" />
          </g>
        ))}
        <rect x="16" y="88" width="180" height="7" fill="#1d2229" />
        {[38, 62, 150, 174].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy="99" r="9" fill="#2c333d" stroke="#11151a" strokeWidth="2" />
            <circle cx={cx} cy="99" r="3.5" fill="#8b95a1" />
          </g>
        ))}
      </g>

      {/* Red & Cream WAP Locomotive */}
      <g>
        <path d="M242 26 L254 12 L270 12 L260 26" fill="none" stroke="#39414a" strokeWidth="2" strokeLinejoin="round" />
        <line x1="246" y1="12" x2="278" y2="12" stroke="#d49b1a" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M320 26 L332 14 L344 14 L336 26" fill="none" stroke="#39414a" strokeWidth="1.8" strokeLinejoin="round" />
        <line x1="324" y1="14" x2="352" y2="14" stroke="#d49b1a" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M216 28 L372 28 L384 36 L214 36 Z" fill="#6b737d" />
        <rect x="366" y="21" width="12" height="8" rx="2" fill="#2a313a" />
        <circle cx="378" cy="25" r="3.2" fill="#ffe899" />
        <path
          d="M212 32 L382 32 L396 58 L396 86 L212 86 Z"
          fill="#b73225"
          stroke="#7d1f16"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M213 62 L395 62 L395 70 L213 70 Z" fill="#f2d58a" />
        <polygon points="366,36 382,36 390,54 366,54" fill="#1b2430" stroke="#e5ebf0" strokeWidth="1.2" />
        <rect x="336" y="38" width="22" height="16" rx="2" fill="#1b2430" stroke="#e5ebf0" strokeWidth="1" />
        {[226, 250, 274, 298].map((lx) => (
          <rect key={lx} x={lx} y="39" width="16" height="9" rx="1.5" fill="#7d1f16" stroke="#e9b928" strokeWidth="0.8" />
        ))}
        <text x="278" y="68.5" fontSize="8" fontWeight="700" fill="#7d1f16" fontFamily="monospace">
          2202
        </text>
        <rect x="214" y="86" width="180" height="8" fill="#1b2026" />
        <path d="M394 86 L408 98 L390 98 Z" fill="#2a313a" />
        {[236, 262, 288, 336, 362].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy="99" r="9.5" fill="#2b313a" stroke="#11151a" strokeWidth="2" />
            <circle cx={cx} cy="99" r="3.8" fill="#c7952a" />
          </g>
        ))}
      </g>
    </>
  );
}

export function RailwayTracks() {
  return (
    <svg
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-9 w-full"
      aria-hidden="true"
    >
      <defs>
        <pattern id="rail-sleepers" width="30" height="36" patternUnits="userSpaceOnUse">
          <rect x="5" y="11" width="11" height="20" rx="1.5" fill="#5e4736" opacity="0.95" />
          <rect x="6.5" y="13" width="8" height="16" rx="1" fill="#7a5e48" opacity="0.8" />
        </pattern>
      </defs>
      <rect x="0" y="15" width="100%" height="21" fill="#dbd4c5" />
      <rect x="0" y="0" width="100%" height="36" fill="url(#rail-sleepers)" />
      <rect x="0" y="11" width="100%" height="2.5" fill="#4f5863" />
      <rect x="0" y="11" width="100%" height="1" fill="#d8e0e8" />
      <rect x="0" y="21" width="100%" height="3.5" fill="#262c33" />
      <rect x="0" y="21" width="100%" height="1.2" fill="#e2e8f0" />
    </svg>
  );
}

export function TrainSprite({
  trainRef,
  className = '',
  style,
}: {
  trainRef?: Ref<SVGSVGElement>;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      ref={trainRef}
      viewBox="0 0 420 112"
      className={`pointer-events-none fixed bottom-[14px] left-3 z-40 w-44 drop-shadow-[0_2px_8px_rgba(255,255,255,0.55)] will-change-transform sm:w-56 md:w-64 ${className}`}
      style={style}
      aria-hidden="true"
    >
      <TrainSvgBody />
    </svg>
  );
}

/** Vertical railway track pinned along the left side of the screen. */
export function VerticalRailwayTracks() {
  return (
    <svg
      className="pointer-events-none fixed bottom-0 left-0 top-0 z-20 h-full w-9"
      aria-hidden="true"
    >
      <defs>
        <pattern id="rail-sleepers-vert" width="36" height="30" patternUnits="userSpaceOnUse">
          <rect x="5" y="5" width="20" height="11" rx="1.5" fill="#5e4736" opacity="0.95" />
          <rect x="7" y="6.5" width="16" height="8" rx="1" fill="#7a5e48" opacity="0.8" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="21" height="100%" fill="#dbd4c5" />
      <rect x="0" y="0" width="36" height="100%" fill="url(#rail-sleepers-vert)" />
      {/* Left rail */}
      <rect x="11" y="0" width="2.5" height="100%" fill="#4f5863" />
      <rect x="11" y="0" width="1" height="100%" fill="#d8e0e8" />
      {/* Right/front rail */}
      <rect x="21" y="0" width="3.5" height="100%" fill="#262c33" />
      <rect x="21" y="0" width="1.2" height="100%" fill="#e2e8f0" />
    </svg>
  );
}

/** Vertical train pointing downward, aligned to the left vertical track. */
export function VerticalTrainSprite({
  className = '',
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 112 420"
      className={`pointer-events-none fixed left-[18px] top-0 z-20 w-12 drop-shadow-[0_2px_8px_rgba(20,23,28,0.28)] will-change-transform sm:w-14 ${className}`}
      style={style}
      aria-hidden="true"
    >
      <g transform="translate(112, 0) rotate(90)">
        <TrainSvgBody />
      </g>
    </svg>
  );
}
