/** Paints the roadside things (trees, temple, huts...) once, into one texture the shader scatters by depth. */

export const SPRITES = 8;
export const CELL = 512;
const BASE = 500; // ground line inside a cell

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type C3 = [number, number, number];
const mix = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: C3, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** A clump of foliage: many small dabs, lit from the upper right. */
function clump(g: CanvasRenderingContext2D, r: () => number, x: number, y: number, rx: number, ry: number, pal: [C3, C3, C3], n: number, size = 4) {
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    const dx = Math.cos(a) * d;
    const dy = Math.sin(a) * d;
    const light = Math.max(0, Math.min(1, 0.42 + dx * 0.3 - dy * 0.45 + (r() - 0.5) * 0.35)) * (0.45 + 0.55 * t);
    const c = light < 0.5 ? mix(pal[0], pal[1], light * 2) : mix(pal[1], pal[2], light * 2 - 1);
    g.fillStyle = css(c, 0.9);
    g.beginPath();
    g.ellipse(x + dx * rx, y + dy * ry, size * (0.5 + r()), size * (0.3 + r() * 0.5), r() * 3, 0, 7);
    g.fill();
  }
}

function branch(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, color: string) {
  const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
  const cx = Math.cos(a);
  const cy = Math.sin(a);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x0 + cx * w0, y0 + cy * w0);
  g.quadraticCurveTo((x0 + x1) / 2 + cx * w1 + 4, (y0 + y1) / 2, x1 + cx * w1, y1 + cy * w1);
  g.lineTo(x1 - cx * w1, y1 - cy * w1);
  g.quadraticCurveTo((x0 + x1) / 2 - cx * w1 + 4, (y0 + y1) / 2, x0 - cx * w0, y0 - cy * w0);
  g.fill();
}

const NEEM: [C3, C3, C3] = [[24, 34, 24], [66, 84, 44], [156, 154, 84]];
const DRY: [C3, C3, C3] = [[40, 42, 28], [96, 98, 56], [178, 164, 102]];

function tree(g: CanvasRenderingContext2D, r: () => number, o: { h: number; spread: number; pal: [C3, C3, C3]; flat?: boolean }) {
  const top = BASE - o.h;
  const bark = '#33291f';
  const fork = BASE - o.h * 0.34;
  branch(g, 256, BASE, 254, fork, o.h * 0.034, o.h * 0.022, bark);
  const blobs: [number, number, number, number][] = [];
  const n = o.flat ? 7 : 12;
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    const x = 256 + u * o.spread * (0.72 + r() * 0.25);
    const arch = o.flat ? 0.1 : 0.42;
    const y = top + o.h * (0.2 + arch * u * u + r() * (o.flat ? 0.08 : 0.16));
    blobs.push([x, y, o.spread * (0.3 + r() * 0.16), o.h * (o.flat ? 0.07 : 0.15 + r() * 0.05)]);
    branch(g, 254, fork + 6, x, y, o.h * 0.014, 1.5, bark);
  }
  if (!o.flat) for (let i = 0; i < 5; i++) blobs.push([256 + (r() - 0.5) * o.spread, top + o.h * (0.2 + r() * 0.25), o.spread * 0.38, o.h * 0.17]);
  blobs.sort((a, b) => b[1] - a[1]);
  for (const b of blobs) clump(g, r, b[0], b[1], b[2], b[3], o.pal, o.flat ? 480 : 620);
}

function palm(g: CanvasRenderingContext2D, r: () => number, x: number, h: number, lean: number) {
  const top = BASE - h;
  const tx = x + lean;
  g.strokeStyle = '#4a3c2c';
  g.lineCap = 'round';
  for (let i = 0; i < 40; i++) {
    const t = i / 40;
    g.lineWidth = 9 - t * 3;
    g.strokeStyle = i % 2 ? '#4a3c2c' : '#5b4a35';
    g.beginPath();
    g.moveTo(x + lean * t * t, BASE - h * t);
    g.lineTo(x + lean * (t + 0.025) ** 2, BASE - h * (t + 0.025));
    g.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const a = -Math.PI / 2 + ((i / 23) * 2 - 1) * 2.35 + (r() - 0.5) * 0.15;
    const len = 78 + r() * 26;
    const ex = tx + Math.cos(a) * len;
    const ey = top + Math.sin(a) * len * 0.8 + len * 0.34;
    const mx = tx + Math.cos(a) * len * 0.55;
    const my = top + Math.sin(a) * len * 0.78;
    const lit = Math.cos(a) * 0.4 - Math.sin(a) * 0.5;
    for (let k = 4; k < 34; k++) {
      const t = k / 34;
      const px = (1 - t) ** 2 * tx + 2 * t * (1 - t) * mx + t * t * ex;
      const py = (1 - t) ** 2 * top + 2 * t * (1 - t) * my + t * t * ey;
      g.strokeStyle = css(mix([30, 42, 26], [138, 138, 74], Math.max(0, Math.min(1, 0.35 + lit * 0.6 + (r() - 0.5) * 0.3))));
      g.lineWidth = 1.7;
      const l = 17 * Math.sin(Math.PI * Math.min(1, t + 0.16));
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a + s * 0.9) * l, py + Math.sin(a + s * 0.9) * l + 5);
        g.stroke();
      }
    }
  }
}

function house(g: CanvasRenderingContext2D, r: () => number) {
  const wall = (x: number, w: number, h: number, c: string, side: string) => {
    const gr = g.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, side);
    gr.addColorStop(1, c);
    g.fillStyle = gr;
    g.fillRect(x, BASE - h, w, h);
  };
  wall(96, 190, 122, '#d9cbb0', '#a7997f');
  wall(286, 120, 88, '#8fb0b4', '#6c8b90'); // the blue-washed annexe
  g.fillStyle = '#8c7f69';
  g.fillRect(90, BASE - 130, 202, 9);
  g.fillRect(284, BASE - 94, 128, 7);
  // parapet, water tank, stairs to the roof
  g.fillStyle = '#b9ab90';
  for (let x = 96; x < 286; x += 14) g.fillRect(x, BASE - 144, 7, 14);
  g.fillStyle = '#1f2326';
  g.fillRect(232, BASE - 170, 34, 34);
  g.fillStyle = '#3b3128';
  g.fillRect(170, BASE - 74, 34, 74);
  g.fillRect(116, BASE - 84, 28, 30);
  g.fillRect(232, BASE - 84, 28, 30);
  g.fillRect(330, BASE - 60, 26, 60);
  // washing on the roof line
  const cloth = ['#b4452f', '#d9a12c', '#e8e0d0', '#37638a', '#8b2e4f'];
  for (let i = 0; i < 5; i++) {
    g.fillStyle = cloth[i];
    g.fillRect(296 + i * 21, BASE - 122 + Math.sin(i) * 2, 15, 22 + r() * 8);
  }
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(60,45,30,${r() * 0.07})`;
    g.fillRect(90 + r() * 330, BASE - r() * 140, 2 + r() * 10, 1 + r() * 8);
  }
  g.globalCompositeOperation = 'source-over';
  clump(g, r, 428, BASE - 30, 34, 30, NEEM, 500);
}

/** North Indian temple: curved shikhara, mandapa, saffron flag. */
function temple(g: CanvasRenderingContext2D, r: () => number) {
  const tower = (cx: number, w: number, h: number, base: number) => {
    const gr = g.createLinearGradient(cx - w, 0, cx + w, 0);
    gr.addColorStop(0, '#93806a');
    gr.addColorStop(0.6, '#d8c3a0');
    gr.addColorStop(1, '#ecd9b6');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(cx - w, base);
    g.bezierCurveTo(cx - w * 0.98, base - h * 0.55, cx - w * 0.5, base - h * 0.86, cx - w * 0.24, base - h);
    g.lineTo(cx + w * 0.24, base - h);
    g.bezierCurveTo(cx + w * 0.5, base - h * 0.86, cx + w * 0.98, base - h * 0.55, cx + w, base);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = 'rgba(70,50,35,.28)';
    for (let y = 0; y < h; y += 9) g.fillRect(cx - w, base - y, w * 2, 2.4);
    for (const k of [-0.55, -0.2, 0.2, 0.55]) {
      g.beginPath();
      g.moveTo(cx + w * k - 2, base);
      g.quadraticCurveTo(cx + w * k, base - h * 0.6, cx + w * k * 0.35, base - h);
      g.lineTo(cx + w * k * 0.35 + 3, base - h);
      g.quadraticCurveTo(cx + w * k + 4, base - h * 0.6, cx + w * k + 3, base);
      g.fill();
    }
    g.restore();
    g.fillStyle = '#cdb68f';
    g.beginPath();
    g.ellipse(cx, base - h - 4, w * 0.34, 7, 0, 0, 7);
    g.fill();
    g.fillStyle = '#c79334';
    g.beginPath();
    g.ellipse(cx, base - h - 16, 6, 8, 0, 0, 7);
    g.fill();
    g.fillRect(cx - 1.2, base - h - 34, 2.4, 14);
  };
  tower(226, 62, 270, BASE - 62);
  tower(318, 44, 104, BASE - 62);
  g.fillStyle = '#c4ae8a';
  g.fillRect(150, BASE - 66, 226, 50);
  g.fillStyle = '#4a3a2b';
  for (let x = 284; x < 364; x += 22) g.fillRect(x, BASE - 56, 13, 40);
  g.fillRect(212, BASE - 56, 28, 40);
  g.fillStyle = '#a8946f';
  g.fillRect(136, BASE - 18, 254, 9);
  g.fillRect(124, BASE - 9, 278, 9);
  g.strokeStyle = '#51412f';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(232, BASE - 366);
  g.lineTo(232, BASE - 416);
  g.stroke();
  g.fillStyle = '#e0701c';
  g.beginPath();
  g.moveTo(233, BASE - 416);
  g.quadraticCurveTo(254, BASE - 418, 276, BASE - 400);
  g.quadraticCurveTo(254, BASE - 400, 233, BASE - 390);
  g.fill();
  clump(g, r, 428, BASE - 42, 44, 42, NEEM, 800);
  clump(g, r, 96, BASE - 30, 42, 30, NEEM, 600);
}

function fieldLife(g: CanvasRenderingContext2D, r: () => number) {
  // Straw stacks, as left after the rice harvest.
  for (const [x, w, h] of [[110, 46, 92], [182, 34, 66]] as const) {
    for (let i = 0; i < 1500; i++) {
      const t = Math.sqrt(r());
      const half = w * Math.min(1, t * 1.35);
      const dx = (r() * 2 - 1) * half;
      const l = Math.max(0, Math.min(1, 0.45 + (dx / w) * 0.5 + (r() - 0.5) * 0.4));
      g.strokeStyle = css(mix([92, 72, 42], [214, 182, 116], l));
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x + dx, BASE - h + t * h);
      g.lineTo(x + dx * 1.08 + (r() - 0.5) * 4, BASE - h + t * h + 9);
      g.stroke();
    }
  }
  // A cow grazing.
  g.fillStyle = '#cfc2ab';
  g.beginPath();
  g.moveTo(300, BASE - 56);
  g.bezierCurveTo(312, BASE - 70, 324, BASE - 60, 340, BASE - 59);
  g.lineTo(372, BASE - 58);
  g.bezierCurveTo(384, BASE - 56, 384, BASE - 40, 378, BASE - 30);
  g.lineTo(376, BASE);
  g.lineTo(370, BASE);
  g.lineTo(368, BASE - 26);
  g.bezierCurveTo(350, BASE - 20, 334, BASE - 20, 322, BASE - 26);
  g.lineTo(320, BASE);
  g.lineTo(313, BASE);
  g.lineTo(311, BASE - 30);
  g.bezierCurveTo(300, BASE - 34, 294, BASE - 24, 288, BASE - 12);
  g.lineTo(279, BASE - 10);
  g.bezierCurveTo(280, BASE - 30, 288, BASE - 48, 300, BASE - 56);
  g.fill();
  // Someone walking the field edge in a shawl.
  g.fillStyle = '#3b3430';
  g.fillRect(437, BASE - 26, 5, 26);
  g.fillRect(446, BASE - 25, 5, 25);
  g.fillStyle = '#9c3b2c';
  g.beginPath();
  g.moveTo(443, BASE - 68);
  g.bezierCurveTo(456, BASE - 64, 455, BASE - 40, 455, BASE - 20);
  g.lineTo(432, BASE - 20);
  g.bezierCurveTo(432, BASE - 44, 432, BASE - 62, 443, BASE - 68);
  g.fill();
  g.fillStyle = '#5b3f2d';
  g.beginPath();
  g.arc(444, BASE - 73, 7, 0, 7);
  g.fill();
}

function pole(g: CanvasRenderingContext2D) {
  g.fillStyle = '#6f6a62';
  g.fillRect(252, BASE - 400, 9, 400);
  g.fillRect(206, BASE - 384, 100, 6);
  g.fillStyle = '#b8b2a6';
  for (const x of [210, 254, 296]) g.fillRect(x, BASE - 396, 5, 12);
}

export function paintSprites(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = CELL * SPRITES;
  cv.height = CELL;
  const g = cv.getContext('2d')!;
  const at = (i: number, f: (r: () => number) => void) => {
    g.save();
    g.translate(i * CELL, 0);
    g.beginPath();
    g.rect(4, 0, CELL - 8, CELL);
    g.clip();
    f(rng(i * 977 + 5));
    g.restore();
  };
  at(0, (r) => tree(g, r, { h: 420, spread: 170, pal: NEEM }));
  at(1, (r) => tree(g, r, { h: 300, spread: 200, pal: DRY, flat: true }));
  at(2, (r) => {
    palm(g, r, 190, 350, 26);
    palm(g, r, 300, 270, -20);
  });
  at(3, (r) => {
    clump(g, r, 150, BASE - 34, 90, 40, DRY, 1500);
    clump(g, r, 310, BASE - 48, 110, 56, NEEM, 2200);
    clump(g, r, 420, BASE - 24, 60, 28, DRY, 800);
  });
  at(4, (r) => house(g, r));
  at(5, (r) => temple(g, r));
  at(6, (r) => fieldLife(g, r));
  at(7, () => pole(g));
  return cv;
}

const HINDI: Record<string, string> = {
  KOTA: 'कोटा जं.',
  RTM: 'रतलाम जं.',
  BRC: 'वडोदरा जं.',
  MTJ: 'मथुरा जं.',
  NAD: 'नागदा जं.',
  SWM: 'सवाई माधोपुर जं.',
};

/** The yellow Indian Railways name board: Hindi above English, black on yellow. */
export function paintBoard(id: string, name: string): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 512;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#3f4143';
  g.fillRect(150, 300, 30, 212);
  g.fillRect(844, 300, 30, 212);
  const gr = g.createLinearGradient(0, 40, 0, 370);
  gr.addColorStop(0, '#f7c51d');
  gr.addColorStop(1, '#dfa60c');
  g.fillStyle = '#191814';
  g.beginPath();
  g.roundRect(40, 30, 944, 346, 14);
  g.fill();
  g.fillStyle = gr;
  g.beginPath();
  g.roundRect(50, 40, 924, 326, 8);
  g.fill();
  g.fillStyle = '#17150f';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const fit = (text: string, y: number, size: number, font: string) => {
    let s = size;
    do g.font = `700 ${s}px ${font}`;
    while (g.measureText(text).width > 840 && (s -= 4) > 30);
    g.fillText(text, 512, y);
  };
  const hi = HINDI[id];
  if (hi) fit(hi, 138, 140, "'Kohinoor Devanagari','Noto Sans Devanagari','Nirmala UI',sans-serif");
  fit(name.toUpperCase().replace(/ JN\.?$/, ' JN.'), hi ? 282 : 206, 112, "'IBM Plex Sans',Arial,sans-serif");
  return cv;
}
