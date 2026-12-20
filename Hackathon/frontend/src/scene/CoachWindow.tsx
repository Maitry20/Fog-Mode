import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Phone, type PhoneState } from './Phone';
import { SceneRenderer, type Rect, type SceneInput } from './renderer';

interface Props extends SceneInput {
  /** When the traveller picks another station, its board goes past once. */
  stationId: string;
  stationName: string;
  /** Describes the view for screen readers. */
  label: string;
  children: ReactNode;
  /** Switch on the glass that brings the fog down. */
  foggy: boolean;
  onFog: (on: boolean) => void;
  phone: PhoneState;
}

interface Layout {
  W: number;
  H: number;
  main: Rect;
  side: Rect | null;
  r: number;
}

const PILLAR = 52;

function layout(W: number, H: number): Layout {
  if (W < 768) {
    return { W, H, main: { x: 18, y: 20, w: W - 36, h: 270 }, side: null, r: 22 };
  }
  const cw = Math.min(W - 48, 1104);
  const L = (W - cw) / 2;
  const y = 40;
  const h = H - y - 74;
  const x = L + cw * 0.4;
  const w = cw * 0.54;
  return { W, H, main: { x, y, w, h }, side: { x: x + w + PILLAR, y, w, h }, r: 34 };
}

const hole = ({ x, y, w, h }: Rect, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/** A seat by the window of an Indian sleeper coach. The view outside is drawn live. */
export function CoachWindow(props: Props) {
  const { stationId, stationName, label, children, foggy, onFog, phone } = props;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const [L, setL] = useState<Layout | null>(null);
  const live = useRef({ input: props as SceneInput, L });
  live.current = { input: props, L };
  const scene = useRef<SceneRenderer | null>(null);
  const redraw = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setL(layout(el.clientWidth, el.clientHeight));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    // A fresh canvas each time: a disposed WebGL context cannot be revived on the same element.
    const host = canvas.current!;
    const cv = host.cloneNode() as HTMLCanvasElement;
    cv.hidden = false;
    host.after(cv);
    const r = SceneRenderer.create(cv);
    if (!r) {
      cv.remove();
      return;
    }
    scene.current = r;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    let raf = 0;
    let last = 0;
    let visible = true;
    let scale = Math.min(devicePixelRatio || 1, 1.5);
    let slow = 0;
    const frame = (ms: number) => {
      raf = 0;
      const { L: l, input } = live.current;
      const raw = last ? (ms - last) / 1000 : 0;
      last = ms;
      if (l && l.W > 0) {
        // Drop the resolution on machines that can't keep up.
        slow = raw > 0.024 && raw < 0.09 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 40 && scale > 0.8) {
          scale *= 0.75;
          slow = 0;
        }
        const w = Math.round(l.W * scale);
        const h = Math.round(l.H * scale);
        if (cv.width !== w || cv.height !== h) {
          cv.width = w;
          cv.height = h;
        }
        const px = (q: Rect): Rect => ({ x: q.x * scale, y: q.y * scale, w: q.w * scale, h: q.h * scale });
        const seen = r.draw(Math.min(raw, 0.05), ms / 1000, input, l.side ? [px(l.main), px(l.side)] : [px(l.main)], calm.matches);
        if (shadow.current) {
          shadow.current.style.transform = `translate3d(${(seen.mast / scale).toFixed(1)}px,0,0)`;
          shadow.current.style.opacity = calm.matches ? '0' : String(0.5 * (1 - seen.fog));
        }
      }
      if (visible && !document.hidden && !calm.matches) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!raf && visible && !document.hidden) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    };
    redraw.current = kick;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      kick();
    });
    io.observe(cv);
    document.addEventListener('visibilitychange', kick);
    calm.addEventListener('change', kick);
    kick();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener('visibilitychange', kick);
      calm.removeEventListener('change', kick);
      redraw.current = () => {};
      scene.current = null;
      r.dispose();
      cv.remove();
    };
  }, []);

  const shown = useRef('');
  useEffect(() => {
    if (shown.current && shown.current !== stationName) scene.current?.passStation([stationId, stationName.replace(/ \(.*\)$/, '')]);
    shown.current = stationName;
    redraw.current();
  }, [stationId, stationName]);
  useEffect(() => {
    // Repaint the board once the web font is in.
    let on = true;
    document.fonts?.ready.then(() => {
      if (!on) return;
      scene.current?.repaintSign();
      redraw.current();
    });
    return () => {
      on = false;
    };
  }, []);
  // With reduced motion the loop is off, so repaint when something changes.
  useEffect(() => redraw.current(), [L, props.fog, props.sun]);

  // Wipe the misted glass with a finger or the mouse.
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const onWipe = (e: PointerEvent<HTMLElement>) => {
    const b = box.current!.getBoundingClientRect();
    const at = { x: e.clientX - b.left, y: e.clientY - b.top };
    const on = !!L && [L.main, L.side].some((q) => q && at.x > q.x && at.x < q.x + q.w && at.y > q.y && at.y < q.y + q.h);
    if (!foggy || !on || (e.target as HTMLElement).closest('button')) {
      lastPoint.current = null;
      return;
    }
    const from = lastPoint.current ?? at;
    const R = b.width < 768 ? 24 : 38;
    scene.current?.wipe(from.x / b.width, from.y / b.height, at.x / b.width, at.y / b.height, R / b.width, R / b.height);
    lastPoint.current = at;
    redraw.current();
  };
  const liftOff = () => (lastPoint.current = null);
  const items = L && sillItems(L);

  return (
    <section
      ref={box}
      onPointerMove={onWipe}
      onPointerDown={onWipe}
      onPointerUp={liftOff}
      onPointerLeave={liftOff}
      onPointerCancel={liftOff}
      className="relative mx-[calc(50%-50vw)] touch-pan-y overflow-hidden bg-[#172127] text-[#f3ecdd] md:h-[clamp(32rem,calc(100dvh-7rem),44rem)]"
    >
      <div role="img" aria-label={label} className="absolute inset-0 bg-[linear-gradient(#7f97a8,#eec79c_52%,#8d8a4a_56%,#5d5f33)]">
        <canvas ref={canvas} hidden className="absolute inset-0 size-full" />
      </div>
      {L && <Interior L={L} foggy={foggy} />}
      {L && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ clipPath: `path(evenodd, "M0 0H${L.W}V${L.H}H0z${hole(L.main, L.r)}")` }}
          aria-hidden="true"
        >
          <div ref={shadow} className="absolute -left-40 -top-10 bottom-0 w-80 opacity-0 bg-[linear-gradient(90deg,transparent,rgba(4,10,14,.85)_42%,rgba(4,10,14,.85)_58%,transparent)]" />
        </div>
      )}
      {items && <Phone state={phone} left={items.phone.left} width={items.phone.width} bottom={L!.H - items.sill - 5} />}
      {L && (
        <button
          type="button"
          role="switch"
          aria-checked={foggy}
          onClick={() => onFog(!foggy)}
          className="absolute z-10 inline-flex min-h-11 items-center gap-2.5 rounded-full bg-[#10181c]/75 py-2 pl-2.5 pr-4 text-sm font-medium text-[#f3ecdd] backdrop-blur-sm hover:bg-[#10181c]/90"
          style={{ left: L.main.x + 16, top: L.main.y + 14 }}
        >
          <span className={`relative h-6 w-10 rounded-full transition-colors ${foggy ? 'bg-[#f2bd1d]' : 'bg-white/30'}`} aria-hidden="true">
            <span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white transition-transform ${foggy ? 'translate-x-4' : ''}`} />
          </span>
          Fog
        </button>
      )}
      <div className="relative mx-auto flex h-full max-w-6xl flex-col px-4 pb-7 pt-[21.75rem] sm:px-6 md:justify-center md:py-6">
        <div className="md:w-[36%]">{children}</div>
      </div>
    </section>
  );
}

const SEAT = { w: 300, h: 250 };

/** What stands on the sill: the chai, and the phone to its left. */
function sillItems(L: Layout) {
  const { W, main, side } = L;
  const seatK = Math.min(0.95, W / 1400);
  const cup = side ? { x: Math.min(main.x + main.w * 0.72, W - SEAT.w * seatK - 44), s: 1.15 } : { x: main.x + main.w * 0.85, s: 0.78 };
  const right = cup.x - 27 * cup.s - 16;
  const width = Math.min(side ? 272 : 212, right - main.x - 10);
  return { sill: main.y + main.h + 12, seatK, cup, phone: { left: right - width, width } };
}

function Interior({ L, foggy }: { L: Layout; foggy: boolean }) {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const { W, H, main, side, r } = L;
  const holes = [main, ...(side ? [side] : [])];
  const { sill, seatK, cup } = sillItems(L);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-0" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1b272d" />
          <stop offset=".55" stopColor="#24343a" />
          <stop offset="1" stopColor="#141c20" />
        </linearGradient>
        <radialGradient id={`${id}g`} gradientUnits="userSpaceOnUse" cx={main.x + main.w * 0.5} cy={main.y + main.h * 0.55} r={main.w * 0.95}>
          <stop offset=".45" stopColor="#f3c694" stopOpacity=".26" />
          <stop offset="1" stopColor="#f3c694" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3d484c" />
          <stop offset=".5" stopColor="#8d9492" />
          <stop offset="1" stopColor="#d9c7a6" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9baa0" />
          <stop offset=".16" stopColor="#7c7a70" />
          <stop offset="1" stopColor="#2b3233" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2=".7">
          <stop offset="0" stopColor="#4f7fa6" />
          <stop offset=".3" stopColor="#25506f" />
          <stop offset="1" stopColor="#0f2433" />
        </linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#5b2c1a" />
          <stop offset=".5" stopColor="#a9593a" />
          <stop offset=".86" stopColor="#d98a5e" />
          <stop offset="1" stopColor="#8a452b" />
        </linearGradient>
        <filter id={`${id}f`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <filter id={`${id}n`}>
          <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .09 0" />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
      </defs>

      {/* wall with the windows cut out */}
      <path d={`M0 0H${W}V${H}H0z${holes.map((h) => hole(h, r)).join('')}`} fillRule="evenodd" fill={`url(#${id}w)`} />
      <path d={`M0 0H${W}V${H}H0z${holes.map((h) => hole(h, r)).join('')}`} fillRule="evenodd" fill={`url(#${id}g)`} />
      <path d={`M0 0H${W}V${H}H0z${holes.map((h) => hole(h, r)).join('')}`} fillRule="evenodd" fill="#fff" filter={`url(#${id}n)`} />

      {/* laminate panels: seams, and a darker lower panel with its aluminium strip */}
      {side && W >= 1100 && (
        <g>
          <rect x="0" y={sill + 8} width={main.x - 40} height={H - sill} fill="#000" opacity=".2" />
          <rect x="0" y={sill + 4} width={main.x - 40} height="5" fill={`url(#${id}m)`} opacity=".55" />
          <path d={`M${main.x - 40} 0V${H}`} stroke="#0b1114" strokeWidth="2" opacity=".75" />
          <path d={`M${main.x - 38} 0V${H}`} stroke="#fff" opacity=".07" />
          {[0.08, 0.36, 0.64, 0.94].map((u) => (
            <circle key={u} cx={main.x - 52} cy={H * u} r="2.4" fill="#0d1417" stroke="#5b6769" strokeOpacity=".6" />
          ))}
        </g>
      )}

      {holes.map((h, i) => (
        <g key={i}>
          {/* rubber seal, pressed-metal frame, its lit lower edge */}
          <path d={hole(h, r)} fill="none" stroke="#0b1013" strokeWidth="9" />
          <path d={hole({ x: h.x - 9, y: h.y - 9, w: h.w + 18, h: h.h + 18 }, r + 9)} fill="none" stroke={`url(#${id}m)`} strokeWidth="8" />
          <path d={hole({ x: h.x - 13.5, y: h.y - 13.5, w: h.w + 27, h: h.h + 27 }, r + 13)} fill="none" stroke="#0c1215" strokeOpacity=".7" strokeWidth="1.5" />
          <path d={hole({ x: h.x + 5, y: h.y + 5, w: h.w - 10, h: h.h - 10 }, r - 5)} fill="none" stroke="#fff" strokeOpacity=".1" />
          {[0.12, 0.5, 0.88].map((u) => (
            <g key={u}>
              <circle cx={h.x + h.w * u} cy={h.y - 9} r="2.4" fill="#20292c" />
              <circle cx={h.x + h.w * u} cy={h.y + h.h + 9} r="2.4" fill="#4b4a42" />
            </g>
          ))}
        </g>
      ))}

      {/* sill */}
      <rect x={main.x - 22} y={sill} width={side ? W - main.x + 40 : main.w + 44} height={17} rx="3" fill={`url(#${id}s)`} />
      <rect x={main.x - 22} y={sill + 17} width={side ? W - main.x + 40 : main.w + 44} height="14" fill="#000" opacity=".28" filter={`url(#${id}f)`} />

      {side && <Berth id={id} x={W - SEAT.w * seatK + 10} y={H - SEAT.h * seatK} k={seatK} sunny={!foggy} />}

      {/* chai in a clay kulhad */}
      <g transform={`translate(${cup.x} ${sill + 5}) scale(${cup.s})`}>
        <ellipse cx="4" cy="1" rx="40" ry="5" fill="#000" opacity=".5" filter={`url(#${id}f)`} />
        <g className="steam" filter={`url(#${id}f)`} stroke="#fff" strokeWidth="7" fill="none" strokeLinecap="round">
          <path d="M-8 -74C-20 -92 6 -104 -6 -126" />
          <path d="M8 -74C20 -96 -4 -108 10 -136" />
        </g>
        <path d="M-27 -66C-25 -38 -22 -14 -17 0Q0 4 17 0C22 -14 25 -38 27 -66z" fill={`url(#${id}c)`} />
        {[-50, -42, -20].map((y) => (
          <path key={y} d={`M${-25.5 - y * -0.06 + 3} ${y}Q0 ${y + 6} ${25.5 + y * 0.06 + 1} ${y}`} fill="none" stroke="#5b2c1a" strokeOpacity=".5" strokeWidth="1.6" />
        ))}
        <ellipse cy="-66" rx="27" ry="6.5" fill="#c0704a" />
        <ellipse cy="-65" rx="23" ry="4.8" fill="#4a2413" />
        <ellipse cy="-63.6" rx="21" ry="3.6" fill="#b98250" />
      </g>
    </svg>
  );
}

/** The end of a sleeper berth: blue rexine, piped edge, creased and worn by years of elbows. */
function Berth({ id, x, y, k, sunny }: { id: string; x: number; y: number; k: number; sunny: boolean }) {
  const { w, h } = SEAT;
  const body = `M22 ${h + 4}C4 ${h * 0.74} 8 ${h * 0.34} 34 ${h * 0.15}C50 14 92 7 ${w + 6} 2V${h + 4}z`;
  const pad = `M54 ${h + 4}C38 ${h * 0.76} 40 ${h * 0.42} 62 ${h * 0.27}C76 ${h * 0.17} 120 ${h * 0.145} ${w + 6} ${h * 0.125}V${h + 4}z`;
  // Pulled tight at the corner and sagging where people lean.
  const creases = [
    'M60 76C84 92 118 98 168 92',
    'M56 104C80 112 102 116 132 114',
    'M120 252C128 214 150 186 196 170',
    'M176 252C186 224 206 204 244 192',
  ];
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <defs>
        <clipPath id={`${id}bc`}>
          <path d={body} />
        </clipPath>
        <linearGradient id={`${id}b1`} x1="0" y1="0" x2=".35" y2="1">
          <stop offset="0" stopColor="#4d7fa6" />
          <stop offset=".1" stopColor="#2d608a" />
          <stop offset=".5" stopColor="#1a4364" />
          <stop offset="1" stopColor="#0a1b29" />
        </linearGradient>
        <radialGradient id={`${id}b2`} cx=".34" cy=".2" r=".95">
          <stop offset="0" stopColor="#34709c" />
          <stop offset=".45" stopColor="#1c4b6e" />
          <stop offset="1" stopColor="#091a28" />
        </radialGradient>
        <linearGradient id={`${id}sun`} x1="0" y1="0" x2="1" y2=".9">
          <stop offset="0" stopColor="#ffd9a0" stopOpacity=".5" />
          <stop offset="1" stopColor="#ff9d55" stopOpacity="0" />
        </linearGradient>
        {/* leather grain, lit from the window */}
        <filter id={`${id}grain`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="turbulence" baseFrequency=".62 .7" numOctaves="2" seed="7" result="n" />
          <feDiffuseLighting in="n" surfaceScale=".55" lightingColor="#fff" result="l">
            <feDistantLight azimuth="215" elevation="52" />
          </feDiffuseLighting>
          <feComposite in="l" in2="SourceAlpha" operator="in" />
        </filter>
        <filter id={`${id}cloud`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".017 .026" numOctaves="3" seed="11" />
          <feColorMatrix values="0 0 0 0 .02  0 0 0 0 .06  0 0 0 0 .1  1.9 0 0 0 -.72" />
          <feComposite in2="SourceAlpha" operator="in" />
        </filter>
        <filter id={`${id}worn`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="3" seed="3" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="9" result="d" />
          <feColorMatrix in="n" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  4 0 0 0 -1.9" result="m" />
          <feComposite in="d" in2="m" operator="in" />
        </filter>
        <filter id={`${id}soft`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
      </defs>
      <path d={body} fill="#000" opacity=".5" filter={`url(#${id}f)`} transform="translate(-10 4)" />
      <path d={body} fill={`url(#${id}b1)`} />
      <g clipPath={`url(#${id}bc)`}>
        <path d={pad} fill="#061019" opacity=".7" filter={`url(#${id}soft)`} transform="translate(-3 -4)" />
        <path d={pad} fill={`url(#${id}b2)`} />
        {creases.map((d) => (
          <g key={d} fill="none" strokeLinecap="round">
            <path d={d} stroke="#04101a" strokeWidth="9" strokeOpacity=".3" filter={`url(#${id}soft)`} />
            <path d={d} stroke="#8fbbd8" strokeWidth="5" strokeOpacity=".2" filter={`url(#${id}soft)`} transform="translate(2 8)" />
          </g>
        ))}
        <path d={body} filter={`url(#${id}cloud)`} opacity=".35" />
        {/* morning light through the window, lost when the fog comes down */}
        <g className="transition-opacity duration-[2500ms]" style={{ opacity: sunny ? 1 : 0.12, mixBlendMode: 'soft-light' }}>
          <path d={`M-60 -20H250L330 ${h + 20}H-60z`} fill={`url(#${id}sun)`} filter={`url(#${id}f)`} />
        </g>
        <path d={body} fill="#fff" filter={`url(#${id}grain)`} opacity=".5" style={{ mixBlendMode: 'multiply' }} />
        {/* the soft shine of plastic leather along the roll and the pad */}
        <path d={`M26 ${h * 0.52}C28 ${h * 0.3} 40 ${h * 0.17} 60 ${h * 0.12}C92 20 130 15 ${w} 12`} fill="none" stroke="#e9f3f8" strokeWidth="5" strokeOpacity=".4" strokeLinecap="round" filter={`url(#${id}soft)`} />
        <path d={`M70 ${h * 0.56}C70 ${h * 0.42} 82 ${h * 0.33} 112 ${h * 0.29}C150 ${h * 0.25} 190 ${h * 0.24} 230 ${h * 0.23}`} fill="none" stroke="#cfe4f0" strokeWidth="9" strokeOpacity=".2" strokeLinecap="round" filter={`url(#${id}f)`} />
        {/* piping, stitches, and the edges rubbed pale */}
        <path d={pad} fill="none" stroke="#071722" strokeWidth="4" />
        <path d={pad} fill="none" stroke="#86aecb" strokeOpacity=".55" strokeWidth="1.4" transform="translate(-1.5 -2)" />
        <path d={pad} fill="none" stroke="#8db2cb" strokeOpacity=".3" strokeWidth="1" strokeDasharray="4 3.4" transform="translate(7 7)" />
        <path d={body} fill="none" stroke="#b9cfdb" strokeWidth="4.5" strokeOpacity=".42" filter={`url(#${id}worn)`} />
        <path d={pad} fill="none" stroke="#9dbccd" strokeWidth="2.6" strokeOpacity=".3" filter={`url(#${id}worn)`} />
      </g>
      <path d={body} fill="none" stroke="#f3cf9c" strokeOpacity=".5" strokeWidth="1.6" />
    </g>
  );
}
