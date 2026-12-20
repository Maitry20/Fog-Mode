/** Paints the roadside things (trees, temple, huts...) once, into one texture the shader scatters by depth. */

/** The atlas is three rows of eight, which keeps it within 4096 px for phones. */
export const SPRITES = 8;
export const ROWS = 3;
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

const LUSH: [C3, C3, C3] = [[20, 40, 24], [52, 92, 42], [140, 168, 82]];

/** A long wooden boat with a thatched cabin and a man at the pole. */
function boat(g: CanvasRenderingContext2D) {
  g.fillStyle = 'rgba(30,34,34,.35)';
  g.fillRect(96, BASE - 4, 320, 6);
  g.fillStyle = '#2e2019';
  g.beginPath();
  g.moveTo(66, BASE - 62);
  g.quadraticCurveTo(110, BASE - 4, 180, BASE - 2);
  g.lineTo(350, BASE - 2);
  g.quadraticCurveTo(420, BASE - 6, 456, BASE - 70);
  g.quadraticCurveTo(410, BASE - 34, 340, BASE - 32);
  g.lineTo(170, BASE - 32);
  g.quadraticCurveTo(110, BASE - 34, 66, BASE - 62);
  g.fill();
  const gr = g.createLinearGradient(0, BASE - 100, 0, BASE - 30);
  gr.addColorStop(0, '#c79a5b');
  gr.addColorStop(1, '#6e4d2b');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(170, BASE - 30);
  g.bezierCurveTo(172, BASE - 112, 318, BASE - 112, 322, BASE - 30);
  g.fill();
  g.fillStyle = '#2a1c14';
  g.beginPath();
  g.roundRect(222, BASE - 70, 46, 36, 10);
  g.fill();
  g.strokeStyle = '#4a3424';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(402, BASE - 168);
  g.lineTo(366, BASE);
  g.stroke();
  g.fillStyle = '#e6ddca';
  g.fillRect(376, BASE - 62, 17, 28);
  g.fillStyle = '#4c2f20';
  g.fillRect(375, BASE - 92, 19, 32);
  g.beginPath();
  g.arc(385, BASE - 101, 9, 0, 7);
  g.fill();
}

/** A camel led by a man in a red turban. */
function camel(g: CanvasRenderingContext2D) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#7c5a38';
  g.lineWidth = 11;
  for (const [x, k] of [[196, -8], [216, 8], [300, -6], [320, 10]] as const) {
    g.beginPath();
    g.moveTo(x, BASE - 100);
    g.lineTo(x + k * 0.4, BASE - 52);
    g.lineTo(x + k, BASE - 4);
    g.stroke();
  }
  const gr = g.createLinearGradient(0, BASE - 200, 0, BASE - 80);
  gr.addColorStop(0, '#c99f68');
  gr.addColorStop(1, '#8c6740');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(178, BASE - 118);
  g.bezierCurveTo(186, BASE - 158, 218, BASE - 152, 236, BASE - 176);
  g.bezierCurveTo(250, BASE - 204, 272, BASE - 204, 284, BASE - 172);
  g.bezierCurveTo(300, BASE - 150, 326, BASE - 152, 336, BASE - 136);
  g.bezierCurveTo(356, BASE - 116, 366, BASE - 140, 372, BASE - 186);
  g.lineTo(378, BASE - 208);
  g.bezierCurveTo(386, BASE - 222, 404, BASE - 214, 420, BASE - 206);
  g.bezierCurveTo(426, BASE - 198, 416, BASE - 192, 394, BASE - 192);
  g.bezierCurveTo(390, BASE - 130, 372, BASE - 88, 332, BASE - 84);
  g.lineTo(200, BASE - 84);
  g.bezierCurveTo(184, BASE - 88, 176, BASE - 100, 178, BASE - 118);
  g.fill();
  // saddle cloth
  g.fillStyle = '#a8322a';
  g.beginPath();
  g.moveTo(230, BASE - 172);
  g.quadraticCurveTo(260, BASE - 214, 290, BASE - 168);
  g.lineTo(296, BASE - 108);
  g.lineTo(226, BASE - 108);
  g.fill();
  g.fillStyle = '#e0b040';
  g.fillRect(226, BASE - 118, 70, 5);
  g.strokeStyle = '#4c3a28';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(416, BASE - 200);
  g.quadraticCurveTo(432, BASE - 130, 448, BASE - 84);
  g.stroke();
  g.fillStyle = '#ece4d2';
  g.beginPath();
  g.moveTo(444, BASE - 112);
  g.lineTo(466, BASE - 112);
  g.lineTo(470, BASE - 44);
  g.lineTo(440, BASE - 44);
  g.fill();
  g.fillStyle = '#d8cfbb';
  g.fillRect(444, BASE - 46, 8, 46);
  g.fillRect(458, BASE - 46, 8, 46);
  g.fillStyle = '#5a3a28';
  g.beginPath();
  g.arc(455, BASE - 120, 8, 0, 7);
  g.fill();
  g.fillStyle = '#c23a24';
  g.beginPath();
  g.ellipse(455, BASE - 128, 12, 7, 0, 0, 7);
  g.fill();
}

/** A sandstone hill fort: long wall, round bastions, domed pavilions. */
function fort(g: CanvasRenderingContext2D, r: () => number) {
  const rock = g.createLinearGradient(0, BASE - 130, 0, BASE);
  rock.addColorStop(0, '#a97e54');
  rock.addColorStop(1, '#8a6744');
  g.fillStyle = rock;
  g.beginPath();
  g.moveTo(12, BASE);
  g.bezierCurveTo(60, BASE - 50, 70, BASE - 110, 120, BASE - 116);
  g.lineTo(396, BASE - 122);
  g.bezierCurveTo(440, BASE - 108, 450, BASE - 40, 500, BASE);
  g.fill();
  const lit = (x: number, w: number) => {
    const gr = g.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, '#9c7049');
    gr.addColorStop(0.65, '#dcae76');
    gr.addColorStop(1, '#c4935d');
    return gr;
  };
  const wall = (x: number, w: number, h: number) => {
    g.fillStyle = lit(x, w);
    g.fillRect(x, BASE - 110 - h, w, h + 8);
    for (let k = x; k < x + w - 5; k += 11) g.fillRect(k, BASE - 117 - h, 7, 8);
  };
  wall(112, 290, 52);
  wall(170, 170, 92);
  for (const [x, h] of [[102, 74], [196, 112], [300, 112], [382, 74]] as const) wall(x, 32, h);
  for (const [x, y, w] of [[118, 192, 15], [212, 230, 17], [256, 212, 22], [316, 230, 17], [398, 192, 15]] as const) {
    g.fillStyle = '#7d5837';
    for (const k of [-1, -0.33, 0.33, 1]) g.fillRect(x + k * w * 0.85 - 1.5, BASE - y - 18, 3, 20);
    g.fillStyle = '#e2b982';
    g.beginPath();
    g.ellipse(x, BASE - y - 18, w, w * 0.95, 0, Math.PI, 0);
    g.fill();
    g.fillRect(x - w - 3, BASE - y - 19, w * 2 + 6, 3);
    g.fillRect(x - 1, BASE - y - 26 - w, 2, 12);
  }
  g.fillStyle = 'rgba(60,36,22,.6)';
  for (let x = 184; x < 330; x += 21) {
    g.beginPath();
    g.roundRect(x, BASE - 184, 9, 18, [5, 5, 0, 0]);
    g.fill();
  }
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(70,42,24,${r() * 0.09})`;
    g.fillRect(r() * 512, BASE - r() * 260, 3 + r() * 14, 1 + r() * 6);
  }
  g.globalCompositeOperation = 'source-over';
}

/** Rounded granite boulders piled on each other, as around Hampi. */
function boulders(g: CanvasRenderingContext2D, r: () => number) {
  const stones: [number, number, number, number][] = [
    [120, 44, 78, 48], [400, 40, 74, 44], [262, 62, 108, 66], [190, 118, 66, 46], [326, 122, 72, 48], [256, 176, 64, 42], [290, 226, 34, 26],
  ];
  for (const [x, y, w, h] of stones) {
    g.save();
    g.translate(x, BASE - y);
    g.rotate((r() - 0.5) * 0.35);
    const gr = g.createRadialGradient(w * 0.35, -h * 0.5, 4, 0, 0, w * 1.15);
    gr.addColorStop(0, '#e3bd95');
    gr.addColorStop(0.5, '#a97f60');
    gr.addColorStop(1, '#4d3a30');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(0, 0, w, h, 0, 0, 7);
    g.fill();
    g.clip();
    for (let i = 0; i < 130; i++) {
      g.fillStyle = r() > 0.5 ? `rgba(50,34,26,${r() * 0.16})` : `rgba(255,225,190,${r() * 0.12})`;
      g.beginPath();
      g.ellipse((r() * 2 - 1) * w, (r() * 2 - 1) * h, 3 + r() * 14, 2 + r() * 5, r() * 3, 0, 7);
      g.fill();
    }
    g.restore();
  }
  g.fillStyle = '#4d3a30';
  g.fillRect(50, BASE - 6, 420, 8);
  clump(g, r, 60, BASE - 22, 44, 24, DRY, 600);
  clump(g, r, 452, BASE - 26, 46, 28, NEEM, 700);
}

/** South Indian temple gate: a stepped tower crowded with painted figures. */
function gopuram(g: CanvasRenderingContext2D, r: () => number) {
  g.fillStyle = '#b9a284';
  g.fillRect(90, BASE - 58, 332, 58);
  g.fillStyle = '#a8472f';
  for (let x = 92; x < 420; x += 26) g.fillRect(x, BASE - 58, 13, 58);
  const paint = ['#d9b45c', '#4e8f8a', '#c25a44', '#e8dcc0', '#6f8fb5', '#b9707c'];
  const tiers = 8;
  for (let i = 0; i < tiers; i++) {
    const w = 92 - i * 7.5;
    const y = BASE - 92 - i * 36;
    const gr = g.createLinearGradient(256 - w, 0, 256 + w, 0);
    gr.addColorStop(0, '#8a7356');
    gr.addColorStop(0.65, '#dcc59a');
    gr.addColorStop(1, '#cdb488');
    g.fillStyle = gr;
    g.fillRect(256 - w, y - 36, w * 2, i ? 37 : 38);
    if (i === 0) g.fillRect(256 - w - 6, y, (w + 6) * 2, 92);
    for (let x = -w + 5; x < w - 5; x += 9) {
      g.fillStyle = paint[Math.floor(r() * paint.length)];
      g.fillRect(256 + x, y - 25 - r() * 4, 6, 20);
      g.fillStyle = '#6b5138';
      g.fillRect(256 + x, y - 5, 7, 2);
    }
    g.fillStyle = '#efdfba';
    g.fillRect(256 - w - 4, y - 1, w * 2 + 8, 4);
    g.fillStyle = '#3b2b20';
    g.fillRect(250, y - 26, 12, 24);
  }
  g.fillStyle = '#c99f55';
  g.beginPath();
  g.ellipse(256, BASE - 380, 42, 24, 0, Math.PI, 0);
  g.fill();
  g.fillStyle = '#e3b64a';
  for (let x = 226; x <= 286; x += 15) g.fillRect(x, BASE - 416, 4, 16);
  g.fillStyle = '#2b1f17';
  g.beginPath();
  g.roundRect(236, BASE - 78, 40, 78, [18, 18, 0, 0]);
  g.fill();
  palm(g, r, 452, 190, 10);
}

/** Women picking tea, baskets on their backs, waist-deep in the bushes. */
function teaPickers(g: CanvasRenderingContext2D, r: () => number) {
  for (const [x, sari] of [[130, '#b3352f'], [236, '#d8a02e'], [362, '#2f6d8c']] as const) {
    g.fillStyle = '#9a7440';
    g.beginPath();
    g.roundRect(x - 34, BASE - 118, 28, 50, [4, 4, 12, 12]);
    g.fill();
    g.fillStyle = sari;
    g.beginPath();
    g.moveTo(x - 4, BASE - 134);
    g.bezierCurveTo(x + 22, BASE - 128, x + 22, BASE - 80, x + 24, BASE - 30);
    g.lineTo(x - 22, BASE - 30);
    g.bezierCurveTo(x - 20, BASE - 90, x - 20, BASE - 126, x - 4, BASE - 134);
    g.fill();
    g.strokeStyle = '#5a3826';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x + 10, BASE - 114);
    g.lineTo(x + 38, BASE - 82);
    g.stroke();
    g.fillStyle = '#5a3826';
    g.beginPath();
    g.arc(x + 3, BASE - 144, 11, 0, 7);
    g.fill();
    g.fillStyle = sari;
    g.beginPath();
    g.arc(x, BASE - 147, 12, 2.2, 5.9);
    g.fill();
  }
  for (let x = 40; x < 480; x += 48) clump(g, r, x, BASE - 34, 38, 34, LUSH, 420, 3.4);
}

/** A thatched mud house under banana plants. */
function hut(g: CanvasRenderingContext2D, r: () => number) {
  g.fillStyle = '#b48a62';
  g.fillRect(150, BASE - 84, 200, 84);
  g.fillStyle = '#e6d8bd';
  g.fillRect(150, BASE - 20, 200, 20);
  g.fillStyle = '#3a281c';
  g.fillRect(230, BASE - 70, 34, 70);
  g.fillRect(296, BASE - 62, 24, 24);
  for (let i = 0; i < 2600; i++) {
    const t = r();
    const half = 74 + t * 66;
    const x = 250 + (r() * 2 - 1) * half;
    const y = BASE - 174 + t * 104;
    g.strokeStyle = css(mix([78, 58, 36], [204, 170, 108], Math.max(0, Math.min(1, 0.45 + (x - 250) / 420 + (r() - 0.5) * 0.5))));
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (x - 250) * 0.1, y + 15);
    g.stroke();
  }
  for (const [x, h] of [[92, 150], [396, 176], [436, 128]] as const) {
    g.fillStyle = '#71804a';
    g.fillRect(x - 6, BASE - h * 0.6, 12, h * 0.6);
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i / 8 - 0.5) * 2.6;
      const ex = x + Math.cos(a) * h * 0.5;
      const ey = BASE - h * 0.6 + Math.sin(a) * h * 0.5 + Math.abs(i - 4) * 5;
      g.fillStyle = css(mix([44, 84, 38], [150, 178, 82], Math.min(1, 0.2 + i / 11 + r() * 0.2)));
      g.beginPath();
      g.moveTo(x, BASE - h * 0.58);
      g.quadraticCurveTo(x + Math.cos(a - 0.4) * h * 0.36, BASE - h * 0.6 + Math.sin(a - 0.4) * h * 0.36, ex, ey);
      g.quadraticCurveTo(x + Math.cos(a + 0.4) * h * 0.36, BASE - h * 0.6 + Math.sin(a + 0.4) * h * 0.36, x, BASE - h * 0.58);
      g.fill();
    }
  }
}

const PINE: [C3, C3, C3] = [[16, 32, 28], [38, 64, 46], [104, 124, 76]];

/** A deodar: tiers of drooping branches. */
function pine(g: CanvasRenderingContext2D, r: () => number, x: number, h: number, w: number) {
  g.fillStyle = '#35281f';
  g.fillRect(x - 5, BASE - h * 0.3, 10, h * 0.3);
  const tiers = 15;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const half = w * (0.1 + 0.9 * t ** 0.85) * (0.86 + r() * 0.22);
    const y = BASE - h + t * h * 0.86;
    for (let k = 0; k < 210; k++) {
      const u = r() * 2 - 1;
      const l = Math.max(0, Math.min(1, 0.38 + u * 0.34 + (r() - 0.5) * 0.4));
      g.strokeStyle = css(l < 0.5 ? mix(PINE[0], PINE[1], l * 2) : mix(PINE[1], PINE[2], l * 2 - 1));
      g.lineWidth = 1.8;
      const px = x + u * half;
      const py = y + Math.abs(u) * h * 0.05 + r() * h * 0.05;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + u * 7, py + 8 + r() * 8);
      g.stroke();
    }
  }
}

/** A tall straight sal tree with a narrow crown, and a thin one beside it. */
function sal(g: CanvasRenderingContext2D, r: () => number) {
  for (const [x, h, w] of [[190, 470, 74], [350, 400, 62]] as const) {
    branch(g, x, BASE, x + 4, BASE - h * 0.8, 9, 4, '#4a3d31');
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      clump(g, r, x + (r() - 0.5) * w * 0.9, BASE - h * (0.95 - t * 0.52), w * (0.42 + Math.sin(t * Math.PI) * 0.42), h * 0.085, i % 3 ? LUSH : NEEM, 430);
    }
  }
  clump(g, r, 260, BASE - 26, 150, 28, LUSH, 1300);
}

/** The steps of Varanasi: palaces, spires and umbrellas above the water. */
function ghat(g: CanvasRenderingContext2D, r: () => number) {
  const walls = ['#c9a77c', '#b98a64', '#d8c3a0', '#a9765a', '#cfae9a'];
  let x = 0;
  while (x < 512) {
    const w = 54 + r() * 52;
    const h = 92 + r() * 92;
    const top = BASE - 74 - h;
    const gr = g.createLinearGradient(x, 0, x + w, 0);
    const c = walls[Math.floor(r() * walls.length)];
    gr.addColorStop(0, '#80604a');
    gr.addColorStop(0.4, c);
    gr.addColorStop(1, c);
    g.fillStyle = gr;
    g.fillRect(x, top, w + 1, h + 10);
    g.fillStyle = '#e2cfa9';
    g.fillRect(x, top - 4, w, 5);
    for (let y = top + 16; y < BASE - 96; y += 28)
      for (let k = x + 9; k < x + w - 12; k += 18) {
        g.fillStyle = r() > 0.15 ? '#4a3427' : '#f0c27a';
        g.beginPath();
        g.roundRect(k, y, 9, 15, [5, 5, 0, 0]);
        g.fill();
      }
    x += w;
  }
  for (const [cx, w, h] of [[120, 24, 250], [160, 16, 196], [372, 28, 280]] as const) {
    const gr = g.createLinearGradient(cx - w, 0, cx + w, 0);
    gr.addColorStop(0, '#7b4a37');
    gr.addColorStop(1, '#d99a6c');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(cx - w, BASE - 74);
    g.lineTo(cx - w, BASE - 74 - h * 0.35);
    g.bezierCurveTo(cx - w * 0.9, BASE - 74 - h * 0.7, cx - w * 0.3, BASE - 74 - h * 0.88, cx, BASE - 74 - h);
    g.bezierCurveTo(cx + w * 0.3, BASE - 74 - h * 0.88, cx + w * 0.9, BASE - 74 - h * 0.7, cx + w, BASE - 74 - h * 0.35);
    g.lineTo(cx + w, BASE - 74);
    g.fill();
    g.strokeStyle = '#5b3a2a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx, BASE - 74 - h);
    g.lineTo(cx, BASE - 102 - h);
    g.stroke();
    g.fillStyle = '#e0701c';
    g.beginPath();
    g.moveTo(cx, BASE - 102 - h);
    g.lineTo(cx + 24, BASE - 94 - h);
    g.lineTo(cx, BASE - 86 - h);
    g.fill();
  }
  for (let i = 0; i < 10; i++) {
    g.fillStyle = i % 2 ? '#a98d6c' : '#d9c19a';
    g.fillRect(0, BASE - 80 + i * 8, 512, 9);
  }
  const cloth = ['#e0701c', '#b4302b', '#e7dfcd', '#d8a52b', '#3f6f91'];
  for (let i = 0; i < 46; i++) {
    g.fillStyle = cloth[Math.floor(r() * cloth.length)];
    const y = BASE - 70 + Math.floor(r() * 7) * 8;
    const px = r() * 500;
    g.fillRect(px, y - 12, 5, 12);
    g.fillStyle = '#4c3022';
    g.fillRect(px + 1, y - 16, 3, 4);
  }
  for (const u of [60, 226, 300, 452]) {
    g.fillStyle = cloth[u % 5];
    g.beginPath();
    g.ellipse(u, BASE - 62, 24, 11, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#5b4331';
    g.fillRect(u - 1, BASE - 62, 2, 24);
  }
}

function block(g: CanvasRenderingContext2D, r: () => number, x: number, w: number, h: number, dark: string, light: string, lit: number, dx = 11, dy = 13) {
  const gr = g.createLinearGradient(x, 0, x + w, 0);
  gr.addColorStop(0, dark);
  gr.addColorStop(0.35, dark);
  gr.addColorStop(0.42, light);
  gr.addColorStop(1, light);
  g.fillStyle = gr;
  g.fillRect(x, BASE - h, w, h);
  for (let y = BASE - h + 8; y < BASE - 8; y += dy)
    for (let k = x + 5; k < x + w - 6; k += dx) {
      g.fillStyle = r() < lit ? '#ffd58c' : 'rgba(34,46,58,.62)';
      g.fillRect(k, y, dx * 0.56, dy * 0.55);
    }
}

/** The skyline: glass and concrete towers, one still under its crane. */
function towers(g: CanvasRenderingContext2D, r: () => number) {
  block(g, r, 10, 70, 190, '#6f6c6a', '#b3a798', 0.16);
  block(g, r, 92, 62, 372, '#5b6b78', '#a9b7bd', 0.14, 9, 11);
  block(g, r, 168, 80, 262, '#76695f', '#c9b196', 0.18);
  block(g, r, 262, 56, 440, '#4f6272', '#9db4c0', 0.12, 9, 11);
  block(g, r, 330, 76, 310, '#786f68', '#c4b5a0', 0.16);
  block(g, r, 420, 78, 222, '#66717a', '#b5bcbc', 0.18);
  g.fillStyle = '#5b6b78';
  g.beginPath();
  g.moveTo(92, BASE - 372);
  g.lineTo(154, BASE - 400);
  g.lineTo(154, BASE - 372);
  g.fill();
  g.fillRect(288, BASE - 470, 3, 32);
  g.strokeStyle = '#b5792c';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(388, BASE - 308);
  g.lineTo(388, BASE - 408);
  g.moveTo(338, BASE - 396);
  g.lineTo(482, BASE - 396);
  g.moveTo(388, BASE - 412);
  g.lineTo(470, BASE - 396);
  g.stroke();
}

/** Old apartment blocks with balconies, water tanks and washing. */
function flats(g: CanvasRenderingContext2D, r: () => number) {
  for (const [x, w, h, d, l] of [[0, 150, 268, '#8f7a68', '#d8bf9b'], [156, 120, 350, '#78848a', '#bccacb'], [282, 130, 236, '#97705c', '#dba582'], [418, 92, 306, '#86806c', '#d1c8a6']] as const) {
    block(g, r, x, w, h, d, l, 0.2, 20, 34);
    for (let y = BASE - h + 28; y < BASE - 20; y += 34) {
      g.fillStyle = 'rgba(50,40,34,.45)';
      g.fillRect(x, y, w, 3);
      for (let k = x + 4; k < x + w - 10; k += 20)
        if (r() < 0.3) {
          g.fillStyle = ['#c4452f', '#e7dfcd', '#2f6d8c', '#d8a02e', '#7a3b63'][Math.floor(r() * 5)];
          g.fillRect(k, y - 9, 10, 11);
        }
    }
    g.fillStyle = '#1f2529';
    g.fillRect(x + w * 0.3, BASE - h - 20, 24, 20);
    g.fillRect(x + w * 0.65, BASE - h - 28, 2, 28);
  }
}

/** A street of small shops with painted boards and awnings. */
function shops(g: CanvasRenderingContext2D, r: () => number) {
  const paint = ['#c23b2b', '#1f6f8b', '#e0a526', '#2f7d4f', '#7c3d78'];
  let x = 0;
  for (let i = 0; i < 5; i++) {
    const w = 102;
    const h = 150 + r() * 90;
    const l = ['#d7c3a2', '#b9cbc8', '#e0b493', '#cfc79f', '#d3b7b3'][i];
    g.fillStyle = l;
    g.fillRect(x, BASE - h, w, h);
    g.fillStyle = 'rgba(40,30,25,.5)';
    for (let k = 0; k < 3; k++) g.fillRect(x + 12 + k * 29, BASE - h + 18, 17, 26);
    g.fillStyle = paint[i];
    g.fillRect(x + 3, BASE - 112, w - 6, 30);
    g.fillStyle = '#fff3d6';
    for (let k = 0; k < 6; k++) g.fillRect(x + 16 + k * 12, BASE - 103, 8, 12);
    g.fillStyle = '#2a211c';
    g.fillRect(x + 6, BASE - 76, w - 12, 76);
    g.fillStyle = 'rgba(255,200,110,.75)';
    g.fillRect(x + 12, BASE - 68, w - 24, 34);
    for (let k = 0; k < 8; k++) {
      g.fillStyle = k % 2 ? '#f0e4c8' : paint[(i + 2) % 5];
      g.beginPath();
      g.moveTo(x + 3 + k * 12, BASE - 82);
      g.lineTo(x + 15 + k * 12, BASE - 82);
      g.lineTo(x + 15 + k * 12, BASE - 64);
      g.lineTo(x + 3 + k * 12, BASE - 64);
      g.fill();
    }
    for (let k = 0; k < 2; k++) {
      const px = x + 18 + r() * 66;
      g.fillStyle = paint[Math.floor(r() * 5)];
      g.fillRect(px, BASE - 42, 11, 28);
      g.fillStyle = '#4c3022';
      g.fillRect(px + 2, BASE - 52, 7, 10);
      g.fillRect(px + 1, BASE - 14, 9, 14);
    }
    x += w;
  }
}

/** A black-and-yellow taxi and an auto-rickshaw. */
function traffic(g: CanvasRenderingContext2D) {
  const wheel = (x: number, s: number) => {
    g.fillStyle = '#14110f';
    g.beginPath();
    g.arc(x, BASE - s, s, 0, 7);
    g.fill();
    g.fillStyle = '#9a958c';
    g.beginPath();
    g.arc(x, BASE - s, s * 0.45, 0, 7);
    g.fill();
  };
  g.fillStyle = '#1d1c1b';
  g.beginPath();
  g.roundRect(30, BASE - 52, 226, 40, 10);
  g.fill();
  g.fillStyle = '#e9b01e';
  g.beginPath();
  g.moveTo(82, BASE - 50);
  g.lineTo(104, BASE - 86);
  g.lineTo(188, BASE - 86);
  g.lineTo(214, BASE - 50);
  g.fill();
  g.fillStyle = '#26343c';
  g.fillRect(108, BASE - 78, 34, 24);
  g.fillRect(150, BASE - 78, 34, 24);
  wheel(78, 17);
  wheel(210, 17);
  g.fillStyle = '#2f7d4f';
  g.beginPath();
  g.roundRect(336, BASE - 50, 130, 36, 8);
  g.fill();
  g.fillStyle = '#ecbb28';
  g.beginPath();
  g.moveTo(338, BASE - 48);
  g.lineTo(344, BASE - 98);
  g.quadraticCurveTo(400, BASE - 110, 440, BASE - 92);
  g.lineTo(462, BASE - 48);
  g.fill();
  g.fillStyle = '#2a211c';
  g.fillRect(356, BASE - 88, 36, 44);
  g.fillRect(402, BASE - 86, 32, 36);
  wheel(364, 13);
  wheel(446, 13);
}

/** A mother elephant and her calf. */
function elephants(g: CanvasRenderingContext2D, r: () => number) {
  const one = (x: number, k: number) => {
    g.save();
    g.translate(x, BASE);
    g.scale(k, k);
    g.fillStyle = '#413b38';
    for (const lx of [-72, 46]) g.fillRect(lx, -66, 26, 66);
    const gr = g.createLinearGradient(0, -170, 0, -20);
    gr.addColorStop(0, '#8d8078');
    gr.addColorStop(1, '#4b4441');
    g.fillStyle = gr;
    for (const lx of [-96, 22]) g.fillRect(lx, -72, 30, 72);
    g.beginPath();
    g.moveTo(-106, -70);
    g.bezierCurveTo(-118, -150, -60, -178, 0, -168);
    g.bezierCurveTo(30, -190, 80, -186, 94, -150);
    g.bezierCurveTo(104, -116, 102, -60, 112, -22);
    g.bezierCurveTo(116, -8, 130, -10, 132, -20);
    g.lineTo(138, -16);
    g.bezierCurveTo(136, 6, 104, 6, 98, -14);
    g.bezierCurveTo(88, -50, 84, -76, 72, -92);
    g.bezierCurveTo(50, -54, -80, -44, -106, -70);
    g.fill();
    g.fillStyle = '#5d5450';
    g.beginPath();
    g.moveTo(30, -166);
    g.bezierCurveTo(-8, -166, -8, -96, 28, -84);
    g.bezierCurveTo(48, -100, 54, -140, 30, -166);
    g.fill();
    g.strokeStyle = '#efe5cf';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(84, -92);
    g.quadraticCurveTo(98, -72, 122, -78);
    g.stroke();
    g.fillStyle = '#17120f';
    g.beginPath();
    g.arc(74, -138, 3, 0, 7);
    g.fill();
    g.strokeStyle = '#4b4441';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-106, -120);
    g.quadraticCurveTo(-120, -90, -114, -62);
    g.stroke();
    g.restore();
  };
  one(176, 1.05);
  one(390, 0.56);
  clump(g, r, 256, BASE - 8, 230, 13, LUSH, 900, 3.5);
}

/** A bullock cart loaded with hay, and two women carrying water pots. */
function cart(g: CanvasRenderingContext2D) {
  const hay = g.createRadialGradient(130, BASE - 130, 8, 120, BASE - 100, 84);
  hay.addColorStop(0, '#e0c07a');
  hay.addColorStop(1, '#94713a');
  g.fillStyle = hay;
  g.beginPath();
  g.moveTo(46, BASE - 62);
  g.bezierCurveTo(40, BASE - 150, 196, BASE - 156, 196, BASE - 62);
  g.fill();
  g.fillStyle = '#5a3d27';
  g.fillRect(44, BASE - 64, 232, 9);
  g.strokeStyle = '#4a2f1d';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(122, BASE - 40, 37, 0, 7);
  g.stroke();
  g.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI;
    g.beginPath();
    g.moveTo(122 - Math.cos(a) * 36, BASE - 40 - Math.sin(a) * 36);
    g.lineTo(122 + Math.cos(a) * 36, BASE - 40 + Math.sin(a) * 36);
    g.stroke();
  }
  g.fillStyle = '#e8dfcd';
  g.beginPath();
  g.moveTo(228, BASE - 66);
  g.bezierCurveTo(244, BASE - 94, 262, BASE - 70, 306, BASE - 72);
  g.lineTo(326, BASE - 88);
  g.lineTo(346, BASE - 72);
  g.lineTo(340, BASE - 58);
  g.lineTo(318, BASE - 56);
  g.lineTo(308, BASE - 32);
  g.lineTo(306, BASE);
  g.lineTo(297, BASE);
  g.lineTo(294, BASE - 32);
  g.lineTo(246, BASE - 32);
  g.lineTo(243, BASE);
  g.lineTo(234, BASE);
  g.fill();
  g.strokeStyle = '#3b2a20';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(326, BASE - 86);
  g.quadraticCurveTo(318, BASE - 104, 330, BASE - 112);
  g.stroke();
  for (const [x, sari] of [[408, '#b3352f'], [454, '#2f7d6b']] as const) {
    g.fillStyle = sari;
    g.beginPath();
    g.moveTo(x, BASE - 82);
    g.bezierCurveTo(x + 15, BASE - 76, x + 13, BASE - 30, x + 17, BASE);
    g.lineTo(x - 16, BASE);
    g.bezierCurveTo(x - 12, BASE - 30, x - 14, BASE - 76, x, BASE - 82);
    g.fill();
    g.beginPath();
    g.arc(x, BASE - 90, 10, 0, 7);
    g.fill();
    g.fillStyle = '#5a3826';
    g.beginPath();
    g.arc(x + 3, BASE - 89, 7, 0, 7);
    g.fill();
    g.fillStyle = '#b87333';
    g.beginPath();
    g.ellipse(x, BASE - 110, 13, 11, 0, 0, 7);
    g.fill();
    g.fillRect(x - 6, BASE - 125, 12, 6);
  }
}

export function paintSprites(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = CELL * SPRITES;
  cv.height = CELL * ROWS;
  const g = cv.getContext('2d')!;
  const at = (i: number, f: (r: () => number) => void) => {
    g.save();
    g.translate((i % SPRITES) * CELL, Math.floor(i / SPRITES) * CELL);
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
  at(8, () => boat(g));
  at(9, () => camel(g));
  at(10, (r) => fort(g, r));
  at(11, (r) => boulders(g, r));
  at(12, (r) => gopuram(g, r));
  at(13, (r) => teaPickers(g, r));
  at(14, (r) => hut(g, r));
  at(15, (r) => {
    pine(g, r, 150, 400, 78);
    pine(g, r, 300, 450, 88);
    pine(g, r, 416, 300, 62);
  });
  at(16, (r) => ghat(g, r));
  at(17, (r) => towers(g, r));
  at(18, (r) => flats(g, r));
  at(19, (r) => shops(g, r));
  at(20, () => traffic(g));
  at(21, (r) => sal(g, r));
  at(22, (r) => elephants(g, r));
  at(23, () => cart(g));
  return cv;
}

/** The country outside the window. The numbers are used by the shader. */
export const LAND = { plains: 0, paddy: 1, coast: 2, desert: 3, tea: 4, deccan: 5, mountains: 6, river: 7, city: 8, forest: 9, village: 10 } as const;

/** Where the train goes: each board, and the land around it. Neighbours always differ. */
export const TOUR: { id: string; name: string; land: number }[] = [
  { id: 'NDLS', name: 'New Delhi', land: LAND.plains },
  { id: 'HW', name: 'Haridwar Jn', land: LAND.mountains },
  { id: 'BSB', name: 'Varanasi Jn', land: LAND.river },
  { id: 'MMCT', name: 'Mumbai Central', land: LAND.city },
  { id: 'BHP', name: 'Bolpur', land: LAND.village },
  { id: 'JBP', name: 'Jabalpur', land: LAND.forest },
  { id: 'JP', name: 'Jaipur Jn', land: LAND.desert },
  { id: 'PURI', name: 'Puri', land: LAND.coast },
  { id: 'GHY', name: 'Guwahati', land: LAND.tea },
  { id: 'MDU', name: 'Madurai Jn', land: LAND.deccan },
  { id: 'HWH', name: 'Howrah Jn', land: LAND.paddy },
];

const HINDI: Record<string, string> = {
  NDLS: 'नई दिल्ली',
  HWH: 'हावड़ा जं.',
  HW: 'हरिद्वार जं.',
  BHP: 'बोलपुर',
  JBP: 'जबलपुर',
  GHY: 'गुवाहाटी',
  MMCT: 'मुंबई सेंट्रल',
  BSB: 'वाराणसी जं.',
  PURI: 'पुरी',
  JP: 'जयपुर जं.',
  MDU: 'मदुरै जं.',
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
