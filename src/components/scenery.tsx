import type { CSSProperties, ReactNode } from 'react';
import { Mage } from './mage';

/*
 * A Frieren-style landscape with a day and a night palette. As in the show,
 * the far world is soft and painted (watercolour edges, haze with distance)
 * while near props are cel-shaded: two or three flat value steps, hard
 * terminators, one key light from the upper left. Colours come from CSS
 * variables (see styles.css), so the theme switch only swaps a palette.
 * Every layer shares one 1600×1000 viewBox anchored to the bottom, so they
 * stay aligned at any size, and the shapes come from fixed seeds, so server
 * and client agree.
 */

type Pt = [number, number];
const W = 1600;
const H = 1000;

const r1 = (n: number) => Math.round(n * 10) / 10;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roughens the line between key points with midpoint displacement. */
function displace(keys: Pt[], seed: number, jag: number, depth = 5): Pt[] {
  const rand = rng(seed);
  const out: Pt[] = [keys[0]];
  for (let i = 0; i < keys.length - 1; i++) {
    let seg: Pt[] = [keys[i], keys[i + 1]];
    let amp = jag * (keys[i + 1][0] - keys[i][0]);
    for (let d = 0; d < depth; d++) {
      const next: Pt[] = [seg[0]];
      for (let j = 0; j < seg.length - 1; j++) {
        const [ax, ay] = seg[j];
        const [bx, by] = seg[j + 1];
        next.push(
          [(ax + bx) / 2, (ay + by) / 2 + (rand() * 2 - 1) * amp],
          seg[j + 1],
        );
      }
      seg = next;
      amp /= 2;
    }
    out.push(...seg.slice(1));
  }
  return out;
}

const line = (pts: Pt[]) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join('');

/** Catmull-Rom through the points, as cubic Béziers. */
function curve(pts: Pt[]) {
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(i + 2, pts.length - 1)];
    d += `C${r1(p1[0] + (p2[0] - p0[0]) / 6)} ${r1(p1[1] + (p2[1] - p0[1]) / 6)} ${r1(p2[0] - (p3[0] - p1[0]) / 6)} ${r1(p2[1] - (p3[1] - p1[1]) / 6)} ${r1(p2[0])} ${r1(p2[1])}`;
  }
  return d;
}

const close = (d: string) => `${d}L${W} ${H}L0 ${H}Z`;

function yAt(pts: Pt[], x: number) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    if (x >= ax && x <= bx) return ay + ((x - ax) / (bx - ax)) * (by - ay);
  }
  return pts[pts.length - 1][1];
}

/** CSS-variable paint, since SVG presentation attributes can't take var(). */
const paint = (name: string): CSSProperties => ({ fill: `var(--${name})` });

/** Samples a Catmull-Rom curve through the points. */
function sample(pts: Pt[], steps = 12): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(i + 2, pts.length - 1)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** A road of varying width along a centre line of [x, y, width]. */
function road(centre: [number, number, number][]) {
  const mid = sample(centre.map(([x, y]) => [x, y] as Pt));
  const widths = sample(centre.map(([, , w], i) => [i, w] as Pt)).map(
    ([, w]) => w,
  );
  const left: Pt[] = [];
  const right: Pt[] = [];
  mid.forEach(([x, y], i) => {
    const [nx, ny] = mid[Math.min(i + 1, mid.length - 1)];
    const [px, py] = mid[Math.max(i - 1, 0)];
    const dx = nx - px;
    const dy = ny - py;
    const len = Math.hypot(dx, dy) || 1;
    const w = widths[i] / 2;
    left.push([x - (dy / len) * w, y + (dx / len) * w]);
    right.push([x + (dy / len) * w, y - (dx / len) * w]);
  });
  return `${line([...left, ...right.toReversed()])}Z`;
}

/* ---------- ranges ---------- */

const FAR_KEYS: Pt[] = [
  [0, 560],
  [150, 500],
  [330, 545],
  [520, 420],
  [690, 520],
  [840, 470],
  [1010, 540],
  [1190, 430],
  [1360, 515],
  [1500, 470],
  [1600, 500],
];
const FAR = displace(FAR_KEYS, 11, 0.14);

const TOWER_X = 968;
const MID_KEYS: Pt[] = [
  [0, 630],
  [120, 590],
  [250, 505],
  [380, 575],
  [480, 610],
  [610, 560],
  [760, 630],
  [880, 585],
  [TOWER_X, 552],
  [1060, 580],
  [1180, 545],
  [1330, 615],
  [1470, 560],
  [1600, 610],
];
const MID = displace(MID_KEYS, 23, 0.09);

const NEAR: Pt[] = [
  [0, 690],
  [110, 655],
  [240, 645],
  [380, 680],
  [560, 722],
  [800, 738],
  [1040, 722],
  [1240, 698],
  [1420, 676],
  [1600, 690],
];

const MEADOW: Pt[] = [
  [0, 822],
  [260, 846],
  [560, 868],
  [800, 874],
  [1060, 864],
  [1340, 838],
  [1600, 818],
];

const LAKE_Y = 638;

/**
 * The lit (left) slope of each peak, split from the shadow side by a
 * hand-drawn edge running down from the summit.
 */
function litFaces(keys: Pt[], ridge: Pt[], seed: number, base: number) {
  const rand = rng(seed);
  const faces: string[] = [];
  for (let i = 1; i < keys.length - 1; i++) {
    const [px, py] = keys[i];
    if (!(py < keys[i - 1][1] && py < keys[i + 1][1])) continue;
    const [vx] = keys[i - 1];
    const along = ridge.filter(([x]) => x >= vx && x <= px);
    const endX = px - (px - vx) * (0.1 + rand() * 0.22);
    const split: Pt[] = [];
    for (let s = 0; s <= 7; s++) {
      const t = s / 7;
      const wobble = s && s < 7 ? (rand() * 2 - 1) * 7 : 0;
      split.push([px + (endX - px) * t + wobble, py + (base - py) * t]);
    }
    const foot: Pt = [vx + (px - vx) * 0.45, base];
    faces.push(`${line([foot, ...along, ...split])}Z`);
  }
  return faces;
}

function snowCaps(keys: Pt[], seed: number, below: number) {
  const rand = rng(seed);
  return keys
    .filter(([, y]) => y < below)
    .map(([px, py]) => {
      const pts: Pt[] = [];
      for (let k = 0; k <= 10; k++) {
        const u = k / 5 - 1;
        const dip = 36 * (1 - Math.abs(u) * 0.55) * (0.55 + rand() * 0.8);
        pts.push([px + u * 80, py + dip]);
      }
      return `${line(pts)}L${px + 80} ${py - 30}L${px - 80} ${py - 30}Z`;
    });
}

const FAR_LIT = litFaces(FAR_KEYS, FAR, 13, 720);
const FAR_SNOW = snowCaps(FAR_KEYS, 19, 480);
const MID_LIT = litFaces(MID_KEYS, MID, 27, 760);

/* the inn stands on the far shore; the woods leave room for it and the tower */
const INN_X = 540;
const VILLAGE_X = 1336;
const CLEARINGS: [number, number][] = [
  [TOWER_X, 46],
  [INN_X + 72, 92],
  [VILLAGE_X + 6, 72],
];

const FOREST = (() => {
  const rand = rng(37);
  let d = '';
  for (let x = 0; x < W; x += 5 + rand() * 5) {
    if (CLEARINGS.some(([c, r]) => Math.abs(x - c) < r)) continue;
    const r = 5 + rand() * 5;
    const y = yAt(MID, x) + r * 0.35;
    d += `M${r1(x - r)} ${r1(y)}a${r1(r)} ${r1(r)} 0 1 1 ${r1(r * 2)} 0a${r1(r)} ${r1(r)} 0 1 1 ${r1(-r * 2)} 0Z`;
  }
  return d;
})();

/* ---------- sky ---------- */

const STARS = (() => {
  const rand = rng(7);
  return Array.from({ length: 190 }, () => {
    const y = rand() ** 1.6 * 560;
    return {
      cx: r1(rand() * W),
      cy: r1(y),
      r: r1(0.5 + rand() ** 3 * 1.6),
      opacity: r1(0.4 + rand() * 0.6 * (1 - y / 760)),
      twinkle: rand() < 0.25,
      delay: r1(rand() * -6),
    };
  });
})();

const sparkle = (x: number, y: number, s: number) => {
  const k = s * 0.14;
  return `M${x} ${y - s}Q${x + k} ${y - k} ${x + s} ${y}Q${x + k} ${y + k} ${x} ${y + s}Q${x - k} ${y + k} ${x - s} ${y}Q${x - k} ${y - k} ${x} ${y - s}Z`;
};

const GLINTS: [number, number, number][] = [
  [210, 118, 8],
  [470, 58, 6],
  [1170, 82, 7],
  [1430, 300, 6],
  [86, 300, 7],
  [1530, 54, 8],
];

type Lobe = { cx: number; cy: number; r: number };

function cumulus(seed: number, x0: number, x1: number, base: number) {
  const rand = rng(seed);
  const span = x1 - x0;
  const lobes: Lobe[] = [];
  for (let i = 0; i < 12; i++) {
    const t = (i + rand() * 0.7) / 12;
    const r = 26 + rand() * 30;
    lobes.push({ cx: x0 + t * span, cy: base - r * 0.4, r });
  }
  for (let i = 0; i < 8; i++) {
    const u = (i + rand() * 0.8) / 8;
    const bell = Math.sin(u * Math.PI);
    const r = (36 + rand() * 30) * (0.6 + bell * 0.6);
    lobes.push({
      cx: x0 + (0.12 + u * 0.76) * span,
      cy: base - 40 - bell * 72 - r * 0.2,
      r,
    });
  }
  for (let i = 0; i < 4; i++) {
    const r = 30 + rand() * 26;
    lobes.push({
      cx: x0 + (0.3 + ((i + rand()) / 4) * 0.4) * span,
      cy: base - 125 - rand() * 40,
      r,
    });
  }
  const big = lobes.filter((l) => l.r > 34);
  for (let i = 0; i < 22; i++) {
    const host = big[Math.floor(rand() * big.length)];
    const a = Math.PI * (1.1 + rand() * 0.8);
    lobes.push({
      cx: host.cx + Math.cos(a) * host.r * 0.82,
      cy: host.cy + Math.sin(a) * host.r * 0.82,
      r: host.r * (0.28 + rand() * 0.18),
    });
  }
  return lobes
    .toSorted((a, b) => a.cy - b.cy)
    .map((l) => ({ cx: r1(l.cx), cy: r1(l.cy), r: r1(l.r) }));
}

const BANKS = [
  { id: 'cl', lobes: cumulus(3, -60, 540, 525), base: 525 },
  { id: 'cr', lobes: cumulus(5, 1040, 1680, 505), base: 505 },
];

const WISPS = [
  { cx: 250, cy: 176, rx: 190, ry: 9 },
  { cx: 330, cy: 196, rx: 110, ry: 5 },
  { cx: 1290, cy: 150, rx: 220, ry: 11 },
  { cx: 1400, cy: 176, rx: 120, ry: 5 },
];

const BIRDS: Pt[] = [
  [0, 0],
  [-22, 9],
  [-36, -6],
  [-52, 14],
];

/* ---------- land ---------- */

const TREE = (() => {
  const rand = rng(41);
  const x = 228;
  const y = yAt(NEAR, x);
  const leaves = Array.from({ length: 44 }, () => {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand());
    return {
      cx: r1(x + Math.cos(a) * d * 76),
      cy: r1(y - 120 + Math.sin(a) * d * 40 - (1 - d) * 16),
      r: r1(13 + rand() * 14),
    };
  }).toSorted((a, b) => a.cy - b.cy);
  const trunk = `M${x - 6} ${y + 4}C${x - 4} ${y - 40} ${x - 10} ${y - 70} ${x - 22} ${y - 104}L${x - 14} ${y - 108}C${x - 2} ${y - 86} ${x + 2} ${y - 80} ${x + 6} ${y - 112}L${x + 13} ${y - 108}C${x + 8} ${y - 70} ${x + 4} ${y - 40} ${x + 8} ${y + 4}Z`;
  const shade = `M${x + 1} ${y + 4}C${x + 1} ${y - 40} ${x + 2} ${y - 80} ${x + 6} ${y - 112}L${x + 13} ${y - 108}C${x + 8} ${y - 70} ${x + 4} ${y - 40} ${x + 8} ${y + 4}Z`;
  /* cast away from the sun and laid on the slope, clipped to the hill */
  const sx = x + 30;
  const shadow = { cx: sx, cy: r1(yAt(NEAR, sx) + 3), rx: 46, ry: 6 };
  return { leaves, trunk, shade, shadow };
})();

/* the old road over the hill and down to the shore */
const ROAD_NEAR = road([
  [700, 905, 26],
  [728, 826, 16],
  [778, 776, 10],
  [830, 752, 5],
  [862, 744, 2],
]);
const ROAD_MEADOW = road([
  [520, 1030, 100],
  [590, 960, 62],
  [652, 905, 38],
  [702, 868, 24],
]);

const SHIMMER = (() => {
  const rand = rng(97);
  return Array.from({ length: 18 }, () => ({
    cx: r1(330 + rand() * 940),
    cy: r1(LAKE_Y + 8 + rand() ** 1.4 * 90),
    rx: r1(6 + rand() * 30),
    delay: r1(rand() * -4),
  }));
})();

/* grass[3] holds the lit blades, drawn behind the shaded ones */
const GRASS = (() => {
  const rand = rng(17);
  const paths = ['', '', '', ''];
  for (let x = -4; x < W + 4; x += 2.5 + rand() * 3.5) {
    const y = yAt(MEADOW, x) + 3;
    const h = 8 + rand() ** 2 * 28;
    const lean = (rand() * 2 - 1) * 7;
    const w = 1.2 + rand() * 1.4;
    const set = rand() < 0.3 ? 3 : Math.floor(rand() * 3);
    paths[set] +=
      `M${r1(x - w)} ${r1(y)}Q${r1(x + lean * 0.3)} ${r1(y - h * 0.6)} ${r1(x + lean)} ${r1(y - h)}Q${r1(x + lean * 0.4)} ${r1(y - h * 0.5)} ${r1(x + w)} ${r1(y)}Z`;
  }
  return paths;
})();

/* blue and white, with the odd gold one */
const FLOWER_PAINT = [
  'flower-a',
  'flower-b',
  'flower-c',
  'flower-b',
  'flower-a',
  'flower-b',
  'flower-d',
];

function flowers(
  seed: number,
  count: number,
  ground: Pt[],
  spread: number,
  scale: number,
) {
  const rand = rng(seed);
  return Array.from({ length: count }, (_, i) => {
    const x = rand() * W;
    const depth = rand();
    const y = yAt(ground, x) + 4 + depth * spread;
    const s = scale * (0.6 + depth * 0.9);
    const h = (7 + rand() * 12) * s;
    const lean = (rand() * 2 - 1) * 3 * s;
    return {
      stem: `M${r1(x)} ${r1(y)}Q${r1(x + lean * 0.2)} ${r1(y - h * 0.5)} ${r1(x + lean)} ${r1(y - h)}`,
      cx: r1(x + lean),
      cy: r1(y - h),
      r: r1((1.3 + rand() * 1.4) * s),
      petals: s > 1.1,
      turn: Math.round(rand() * 72),
      paint: FLOWER_PAINT[i % FLOWER_PAINT.length],
    };
  });
}

/* the meadow flowers stop short of the footer */
const MEADOW_FLOWERS = flowers(29, 84, MEADOW, 52, 1.3);
const HILL_FLOWERS = flowers(31, 46, NEAR, 70, 0.7);

const PETALS = (() => {
  const rand = rng(53);
  return Array.from({ length: 16 }, (_, i) => ({
    left: `${r1(rand() * 80)}%`,
    bottom: `${r1(8 + rand() * 50)}%`,
    width: `${r1(5 + rand() * 4)}px`,
    height: `${r1(3 + rand() * 2.5)}px`,
    background: i % 3 === 0 ? '#cfdcff' : '#ffffff',
    animationDuration: `${r1(9 + rand() * 8)}s`,
    animationDelay: `${r1(rand() * -17)}s`,
    '--dx': `${r1(180 + rand() * 260)}px`,
    '--dy': `${r1(-40 - rand() * 120)}px`,
  }));
})();

const FIREFLIES = (() => {
  const rand = rng(59);
  return Array.from({ length: 20 }, () => {
    const size = `${r1(2.5 + rand() * 2.5)}px`;
    return {
      left: `${r1(4 + rand() * 92)}%`,
      bottom: `${r1(6 + rand() * 34)}%`,
      width: size,
      height: size,
      animationDuration: `${r1(7 + rand() * 7)}s`,
      animationDelay: `${r1(rand() * -14)}s`,
      '--dx': `${r1((rand() * 2 - 1) * 40)}px`,
    };
  });
})();

/* by day: seeds and pollen drifting through the low sun */
const MOTES = (() => {
  const rand = rng(61);
  return Array.from({ length: 18 }, () => {
    const size = `${r1(2 + rand() * 2.5)}px`;
    return {
      left: `${r1(2 + rand() * 96)}%`,
      bottom: `${r1(8 + rand() * 40)}%`,
      width: size,
      height: size,
      animationDuration: `${r1(14 + rand() * 10)}s`,
      animationDelay: `${r1(rand() * -24)}s`,
      '--dx': `${r1(60 + rand() * 120)}px`,
    };
  });
})();

/* village chimney tops as [x, y]: on the plastered house and the far
   wooden one */
const VILLAGE_CHIMNEYS: [number, number][] = [
  [VILLAGE_X - 4, 612],
  [VILLAGE_X + 70, 620],
];

/* bunting: a sagging line from the chapel's bell tower to the plastered
   house, with little pennants hanging from it */
const BUNTING = (() => {
  const [x0, y0] = [VILLAGE_X + 27, 604];
  const [x1, y1] = [VILLAGE_X - 21, 616];
  const sag = 5;
  const at = (t: number): Pt => [
    x0 + (x1 - x0) * t,
    y0 + (y1 - y0) * t + sag * 4 * t * (1 - t),
  ];
  const colours = ['bunting-a', 'bunting-b', 'bunting-c', 'bunting-d'];
  const flags: [string, string][] = [];
  for (let i = 1; i < 9; i++) {
    const [ax, ay] = at((i - 0.4) / 9);
    const [bx, by] = at((i + 0.4) / 9);
    flags.push([
      `M${r1(ax)} ${r1(ay)}L${r1(bx)} ${r1(by)}L${r1((ax + bx) / 2)} ${r1((ay + by) / 2 + 3.2)}Z`,
      colours[i % 4],
    ]);
  }
  return {
    line: `M${x0} ${y0}Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + sag * 2} ${x1} ${y1}`,
    flags,
  };
})();

/* by day: shadows of the clouds sliding over the hills, as [top %, width
   vw, duration s, delay s] */
const CLOUD_SHADOWS: [number, number, number, number][] = [
  [58, 55, 70, -10],
  [72, 70, 90, -55],
  [64, 45, 80, -38],
];

/* the chimney plume as [dx, dy, radius, opacity] puffs, rising and widening */
const PLUME: [number, number, number, number][] = [
  [0.0, 0.0, 3.4, 0.85],
  [6.1, -11.3, 4.4, 0.75],
  [10.7, -22.4, 5.5, 0.65],
  [13.0, -33.2, 6.5, 0.55],
  [16.3, -43.8, 7.5, 0.45],
  [24.6, -54.1, 8.5, 0.35],
  [38.6, -64.2, 9.6, 0.25],
  [55.3, -74.0, 10.6, 0.15],
];

/* sunbeams as [angle, half width, animation delay] in degrees and seconds */
const BEAMS: [number, number, number][] = [
  [16, 1.4, 0],
  [27, 2.6, -3.1],
  [38, 1.2, -6.3],
  [51, 3, -1.7],
  [64, 1.8, -4.6],
  [76, 1.1, -7.4],
];

/* ---------- render ---------- */

function Layer({
  d,
  children,
  className,
  inner,
  delay,
}: {
  d: number;
  children: ReactNode;
  className?: string;
  /* a class for a wrapper inside the layer, to animate the whole painting
     on the compositor apart from the parallax transform */
  inner?: string;
  delay?: number;
}) {
  const svg = (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio='xMidYMax slice'
    >
      {children}
    </svg>
  );
  return (
    <div
      className={className ? `layer ${className}` : 'layer'}
      style={{ '--d': d } as CSSProperties}
    >
      {inner ? (
        <div
          className={inner}
          style={delay ? { animationDelay: `${delay}s` } : undefined}
        >
          {svg}
        </div>
      ) : (
        svg
      )}
    </div>
  );
}

/** A vertical gradient whose stops are theme variables. */
function Grad({
  id,
  stops,
  y1 = 0,
  y2 = 1,
  user,
}: {
  id: string;
  stops: [number, string, number?][];
  y1?: number;
  y2?: number;
  user?: boolean;
}) {
  return (
    <linearGradient
      id={id}
      x1='0'
      x2='0'
      y1={y1}
      y2={y2}
      gradientUnits={user ? 'userSpaceOnUse' : undefined}
    >
      {stops.map(([o, c, a], i) => (
        <stop
          key={i}
          offset={o}
          style={{ stopColor: `var(--${c})`, stopOpacity: a }}
        />
      ))}
    </linearGradient>
  );
}

/**
 * Cel-shaded lobes lit from the upper left: each lobe is drawn in its
 * shadow tone, then overlaid by smaller, offset lit tones. Lower lobes are
 * drawn last, so their shadow sides define the lobes behind them.
 */
function Lobes({
  lobes,
  tones,
  wobble,
}: {
  lobes: Lobe[];
  tones: string[];
  wobble?: number;
}) {
  const rand = wobble === undefined ? null : rng(wobble);
  return lobes.map((l, i) => (
    <g key={i}>
      {tones.map((tone, t) => {
        const k = t === 0 ? 1 : t === 1 ? 0.8 : 0.48;
        const off = t === 0 ? 0 : t === 1 ? 0.17 : 0.4;
        const cx = l.cx - l.r * off;
        const cy = l.cy - l.r * off * 1.1;
        const r = l.r * k;
        const style = tone.startsWith('url') ? { fill: tone } : paint(tone);
        return rand ? (
          <path
            key={t}
            d={blob(cx, cy, r, rand)}
            style={style}
          />
        ) : (
          <circle
            key={t}
            cx={r1(cx)}
            cy={r1(cy)}
            r={r1(r)}
            style={style}
          />
        );
      })}
    </g>
  ));
}

/**
 * A circle with a hand-painted, slightly uneven edge. This used to be an
 * SVG turbulence filter, but that re-rendered the noise for the whole layer
 * on every repaint (a theme switch took seconds on phones), so the wobble is
 * baked into the outline instead.
 */
function blob(cx: number, cy: number, r: number, rand: () => number) {
  const n = 14;
  const p1 = rand() * 6.28;
  const p2 = rand() * 6.28;
  const pts: Pt[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const rr =
      r *
      (1 +
        0.035 * Math.sin(3 * a + p1) +
        0.025 * Math.sin(5 * a + p2) +
        (rand() - 0.5) * 0.03);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  /* a closed quadratic spline through the midpoints keeps it smooth */
  const mid = (a: Pt, b: Pt) =>
    `${r1((a[0] + b[0]) / 2)} ${r1((a[1] + b[1]) / 2)}`;
  let d = `M${mid(pts[n - 1], pts[0])}`;
  for (let k = 0; k < n; k++) {
    const p = pts[k];
    d += `Q${r1(p[0])} ${r1(p[1])} ${mid(p, pts[(k + 1) % n])}`;
  }
  return `${d}Z`;
}

/* lamplight: a hard, translucent halo drawn under each window, like a cel
   glow; a blur filter here re-rendered on every flicker and theme switch */
const HALO = {
  stroke: '#ffb84d',
  strokeOpacity: 0.35,
  strokeWidth: 5,
  strokeLinejoin: 'round',
  paintOrder: 'stroke',
} as const;

export function Scenery() {
  return (
    <div
      className='scenery'
      aria-hidden
    >
      {/* sky */}
      <Layer d={3}>
        <defs>
          <Grad
            id='sky'
            stops={[
              [0, 'sky-0'],
              [0.3, 'sky-1'],
              [0.48, 'sky-2'],
              [0.6, 'sky-3'],
              [0.7, 'sky-4'],
              [1, 'sky-4'],
            ]}
          />
          <radialGradient
            id='sun'
            cx='0.06'
            cy='0.05'
            r='0.85'
          >
            <stop
              offset='0'
              style={{ stopColor: 'var(--sun)', stopOpacity: 0.95 }}
            />
            <stop
              offset='0.4'
              style={{ stopColor: 'var(--sun)', stopOpacity: 0.35 }}
            />
            <stop
              offset='1'
              style={{ stopColor: 'var(--sun)', stopOpacity: 0 }}
            />
          </radialGradient>
          <radialGradient id='wisp'>
            <stop
              offset='0.35'
              style={{ stopColor: 'var(--wisp)' }}
            />
            <stop
              offset='1'
              style={{ stopColor: 'var(--wisp)', stopOpacity: 0 }}
            />
          </radialGradient>
        </defs>
        <rect
          width={W}
          height={H}
          fill='url(#sky)'
        />
        <rect
          className='day-only'
          width={W}
          height={H}
          fill='url(#sun)'
        />
        <g
          className='night-only'
          fill='#f4f6ff'
        >
          {STARS.map(({ twinkle, delay, ...s }, i) => (
            <circle
              key={i}
              {...s}
              className={twinkle ? 'twinkle' : undefined}
              style={twinkle ? { animationDelay: `${delay}s` } : undefined}
            />
          ))}
          {GLINTS.map(([x, y, s], i) => (
            <path
              key={i}
              d={sparkle(x, y, s)}
              className='glint'
              style={{ animationDelay: `${i * -0.9}s` }}
            />
          ))}
        </g>
        <g fill='url(#wisp)'>
          {WISPS.map((w, i) => (
            <ellipse
              key={i}
              {...w}
              rx={w.rx + 10}
              ry={w.ry + 7}
            />
          ))}
        </g>
        <g
          className='flock day-only'
          fill='none'
          stroke='#26365e'
          strokeWidth='1.6'
          strokeLinecap='round'
        >
          {BIRDS.map(([x, y], i) => (
            <path
              key={i}
              className='bird'
              style={{ animationDelay: `${i * -0.23}s` }}
              d={`M${x - 7} ${y + 112}Q${x - 3.5} ${y + 107} ${x} ${y + 112}Q${x + 3.5} ${y + 107} ${x + 7} ${y + 112}`}
            />
          ))}
        </g>
      </Layer>

      {/* sunbeams fanning from the sun, each its own element so they fade
          on the compositor without repainting the sky */}
      <div
        className='layer beams day-only'
        style={{ '--d': 3 } as CSSProperties}
      >
        {BEAMS.map(([angle, half, delay], i) => (
          <i
            key={i}
            style={
              {
                '--a': `${angle}deg`,
                '--t': Math.tan((half * Math.PI) / 180).toFixed(4),
                animationDelay: `${delay}s`,
              } as CSSProperties
            }
          />
        ))}
      </div>

      <div
        className='layer'
        style={{ '--d': 4 } as CSSProperties}
      >
        <div className='moon night-only' />
      </div>

      {/* clouds: soft painted edges */}
      <Layer
        d={7}
        className='drift'
      >
        <defs>
          {BANKS.map((b) => (
            <Grad
              key={b.id}
              id={`${b.id}-shade`}
              user
              y1={b.base - 200}
              y2={b.base}
              stops={[
                [0, 'cloud-shade-0'],
                [1, 'cloud-shade-1'],
              ]}
            />
          ))}
        </defs>
        {BANKS.map((b, i) => (
          <Lobes
            key={b.id}
            lobes={b.lobes}
            tones={[`url(#${b.id}-shade)`, 'cloud-mid', 'cloud-lit']}
            wobble={61 + i}
          />
        ))}
      </Layer>

      {/* a dragon gliding over the clouds, the one big creature in this
          world: in front of them so it is never lost behind them */}
      <div
        className='layer'
        style={{ '--d': 8 } as CSSProperties}
      >
        <Dragon />
      </div>

      {/* far range: pale with distance, snow-capped */}
      <Layer d={10}>
        <defs>
          <Grad
            id='far'
            stops={[
              [0.42, 'far-0'],
              [0.66, 'far-1'],
            ]}
          />
          <Grad
            id='far-lit'
            stops={[
              [0.42, 'far-lit-0'],
              [0.66, 'far-lit-1'],
            ]}
          />
          <clipPath id='far-shape'>
            <path d={close(line(FAR))} />
          </clipPath>
          <clipPath id='far-lit-shape'>
            {FAR_LIT.map((d, i) => (
              <path
                key={i}
                d={d}
              />
            ))}
          </clipPath>
        </defs>
        <g>
          <path
            d={close(line(FAR))}
            fill='url(#far)'
          />
          {FAR_LIT.map((d, i) => (
            <path
              key={i}
              d={d}
              fill='url(#far-lit)'
            />
          ))}
          <g clipPath='url(#far-shape)'>
            {FAR_SNOW.map((d, i) => (
              <path
                key={i}
                d={d}
                style={paint('snow')}
              />
            ))}
            <g clipPath='url(#far-lit-shape)'>
              {FAR_SNOW.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  style={paint('snow-lit')}
                />
              ))}
            </g>
          </g>
        </g>
      </Layer>

      <Layer
        d={12}
        className='mist'
      >
        <defs>
          <Grad
            id='mist'
            stops={[
              [0, 'mist', 0],
              [0.6, 'mist', 0.6],
              [1, 'mist', 0],
            ]}
          />
        </defs>
        <rect
          x={-200}
          y={545}
          width={W + 400}
          height={120}
          fill='url(#mist)'
        />
      </Layer>

      {/* depth: haze over the far range */}
      <Layer
        d={10}
        className='veil-far'
      >
        <defs>
          <Grad
            id='veil-far'
            user
            y1={300}
            y2={700}
            stops={[
              [0, 'haze', 0],
              [0.75, 'haze', 1],
              [1, 'haze', 0],
            ]}
          />
        </defs>
        <rect
          x='-200'
          y='300'
          width='2000'
          height='400'
          fill='url(#veil-far)'
        />
      </Layer>

      {/* mid range: wooded hills, the tower, the inn and the lake */}
      <Layer d={16}>
        <defs>
          <Grad
            id='mid'
            stops={[
              [0.5, 'mid-0'],
              [0.66, 'mid-1'],
            ]}
          />
          <Grad
            id='mid-lit'
            stops={[
              [0.5, 'mid-lit-0'],
              [0.66, 'mid-lit-1'],
            ]}
          />
          <Grad
            id='lake'
            user
            y1={LAKE_Y}
            y2={LAKE_Y + 110}
            stops={[
              [0, 'lake-0'],
              [0.35, 'lake-1'],
              [1, 'lake-2'],
            ]}
          />
          <clipPath id='lake-clip'>
            <rect
              y={LAKE_Y}
              width={W}
              height={H - LAKE_Y}
            />
          </clipPath>
        </defs>
        <Range lit={MID_LIT} />
        <rect
          y={LAKE_Y}
          width={W}
          height={H - LAKE_Y}
          fill='url(#lake)'
        />
        <path
          d={`M0 ${LAKE_Y}H${W}`}
          stroke='var(--shore)'
          strokeWidth='1.2'
        />
      </Layer>

      {/* the reflection is a layer of its own, so its ripple fades the whole
          layer on the compositor instead of redrawing the lake every frame */}
      <Layer
        d={16}
        className='reflection'
      >
        <g clipPath='url(#lake-clip)'>
          <g transform={`matrix(1 0 0 -1 0 ${LAKE_Y * 2})`}>
            <Range
              lit={MID_LIT}
              still
            />
          </g>
        </g>
      </Layer>

      {/* moving bits at mid depth: water glints and chimney smoke */}
      <Layer d={16}>
        <g style={paint('shimmer')}>
          {SHIMMER.map((s, i) => (
            <ellipse
              key={i}
              cx={s.cx}
              cy={s.cy}
              rx={s.rx}
              ry={0.9}
              className='shimmer'
              style={{ animationDelay: `${s.delay}s` }}
            />
          ))}
        </g>
        <Boat />
        <defs>
          <radialGradient id='smoke-soft'>
            <stop
              offset='0.45'
              style={{ stopColor: 'var(--smoke)' }}
            />
            <stop
              offset='1'
              style={{ stopColor: 'var(--smoke)', stopOpacity: 0 }}
            />
          </radialGradient>
        </defs>
        {/* thin smoke from the village chimneys */}
        <g style={paint('smoke')}>
          {VILLAGE_CHIMNEYS.map(([x, y], c) =>
            [0, 1, 2].map((i) => (
              <circle
                key={`${c}-${i}`}
                cx={x}
                cy={y - 1}
                r={1.8}
                className='smoke smoke-thin'
                style={{ animationDelay: `${i * -2.1 - c * 1.3}s` }}
              />
            )),
          )}
        </g>
        <SailBoat />
        {/* a permanent plume curling from the chimney, widening and fading
            as it rises; it thickens and thins */}
        <g className='inn'>
          <g
            className='plume'
            fill='url(#smoke-soft)'
          >
            {PLUME.map(([dx, dy, r, o], k) => (
              <circle
                key={k}
                cx={INN_X + 82 + dx}
                cy={583 + dy}
                r={r + 2.5}
                opacity={o}
              />
            ))}
          </g>
          <g style={paint('smoke')}>
            {[0, 1, 2, 3].map((i) => (
              <circle
                key={i}
                cx={INN_X + 82}
                cy={581}
                r={4}
                className='smoke'
                style={{ animationDelay: `${i * -1.6}s` }}
              />
            ))}
          </g>
        </g>
      </Layer>

      {/* depth: haze over the castle, the inn and the lake */}
      <Layer
        d={16}
        className='veil-mid'
      >
        <defs>
          <Grad
            id='veil-mid'
            user
            y1={380}
            y2={760}
            stops={[
              [0, 'haze', 0],
              [0.7, 'haze', 1],
              [1, 'haze', 0],
            ]}
          />
        </defs>
        <rect
          x='-200'
          y='380'
          width='2000'
          height='380'
          fill='url(#veil-mid)'
        />
      </Layer>

      {/* near hills, the tree and the road */}
      <Layer d={26}>
        <defs>
          <clipPath id='near-shape'>
            <path d={close(curve(NEAR))} />
          </clipPath>
          <symbol
            id='flower'
            viewBox='-10 -10 20 20'
          >
            {[0, 72, 144, 216, 288].map((a) => (
              <ellipse
                key={a}
                cy={-4.6}
                rx={2.7}
                ry={4.6}
                transform={`rotate(${a})`}
              />
            ))}
            <circle
              r={2}
              style={paint('flower-eye')}
            />
          </symbol>
        </defs>
        <path
          d={close(curve(NEAR))}
          style={paint('near')}
        />
        <g clipPath='url(#near-shape)'>
          <path
            d={curve(NEAR)}
            fill='none'
            stroke='var(--near-crest)'
            strokeWidth='34'
          />
          <path
            d={ROAD_NEAR}
            style={paint('road')}
            stroke='var(--road-edge)'
            strokeWidth='1.2'
          />
          <ellipse
            {...TREE.shadow}
            style={paint('tree-shadow')}
          />
        </g>
        <path
          d={TREE.trunk}
          style={paint('trunk')}
        />
        <path
          d={TREE.shade}
          style={paint('trunk-shade')}
        />
        <Lobes
          lobes={TREE.leaves}
          tones={['tree-0', 'tree-1', 'tree-2']}
        />
        <Flowers
          items={HILL_FLOWERS}
          stem='stem'
        />
      </Layer>

      {/* the mage who lives by the tree, in a layer of her own so her small
          animations only ever repaint her */}
      <Layer
        d={26}
        className='mage'
      >
        <Mage
          day={[300, r1(yAt(NEAR, 300) + 3)]}
          night={[243, r1(yAt(NEAR, 243) + 4)]}
          scale={0.68}
        />
      </Layer>

      {/* meadow: the grass sways as whole layers on the compositor, so the
          painted meadow never re-renders while it moves */}
      <Layer
        d={40}
        inner='sway grass-glint'
      >
        <path
          d={GRASS[3]}
          style={paint('grass-lit')}
        />
      </Layer>
      <Layer d={40}>
        <defs>
          <Grad
            id='meadow'
            y1={0.84}
            y2={1}
            stops={[
              [0, 'meadow-0'],
              [0.55, 'meadow-1'],
              [1, 'meadow-2'],
            ]}
          />
          <clipPath id='meadow-shape'>
            <path d={close(curve(MEADOW))} />
          </clipPath>
        </defs>
        <path
          d={close(curve(MEADOW))}
          fill='url(#meadow)'
        />
        <g clipPath='url(#meadow-shape)'>
          <path
            d={curve(MEADOW)}
            fill='none'
            stroke='var(--meadow-crest)'
            strokeWidth='26'
          />
          <path
            d={ROAD_MEADOW}
            style={paint('road')}
            stroke='var(--road-edge)'
            strokeWidth='1.5'
          />
        </g>
      </Layer>
      <Layer
        d={40}
        inner='sway'
        delay={-1.7}
      >
        <path
          d={GRASS[0] + GRASS[1]}
          style={paint('grass')}
        />
      </Layer>
      <Layer
        d={40}
        inner='sway'
        delay={-3.4}
      >
        <path
          d={GRASS[2]}
          style={paint('grass')}
        />
        <Flowers
          items={MEADOW_FLOWERS}
          stem='stem'
        />
      </Layer>

      {/* shadows of passing clouds slide over the hills and the meadow */}
      <div
        className='layer day-only'
        style={{ '--d': 30 } as CSSProperties}
      >
        {CLOUD_SHADOWS.map(([top, width, dur, delay], i) => (
          <span
            key={i}
            className='cloud-shadow'
            style={{
              top: `${top}%`,
              width: `${width}vw`,
              animationDuration: `${dur}s`,
              animationDelay: `${delay}s`,
            }}
          />
        ))}
      </div>

      <div
        className='layer'
        style={{ '--d': 48 } as CSSProperties}
      >
        {MOTES.map((m, i) => (
          <span
            key={`m${i}`}
            className='mote day-only'
            style={m as CSSProperties}
          />
        ))}
        {PETALS.map((p, i) => (
          <span
            key={i}
            className='petal day-only'
            style={p as CSSProperties}
          />
        ))}
        {FIREFLIES.map((f, i) => (
          <span
            key={i}
            className='firefly night-only'
            style={f as CSSProperties}
          />
        ))}
      </div>

      {/* the edges of the reader's view */}
      <div className='vignette' />
    </div>
  );
}

/**
 * A dragon far away: small, hazed like the far mountains by day and a dark
 * silhouette by night. It glides across the sky (crossing the moon), with
 * a few wingbeats between long glides.
 */
const DRAGON = {
  body: 'M52 -6L44 -11L40 -11L33 -19L37 -11L35 -10L30 -16L32 -9Q26 -8 20 -6Q4 -5 -14 -2Q-30 0 -42 -1Q-52 -2 -58 -6L-63 -11L-64 -2L-58 -3Q-50 3 -40 5Q-26 7 -14 5Q0 8 14 4Q24 1 32 -1Q38 -2 46 -3Z',
  legs: 'M-6 5L-11 12H-7L-2 6ZM12 3L10 9H13L16 3Z',
  near: 'M14 -5Q10 -20 2 -32L-24 -48Q-21 -39 -29 -34Q-27 -26 -36 -21Q-25 -14 -12 -3Z',
  far: 'M18 -6Q22 -22 18 -34L31 -45Q27 -37 33 -31Q25 -26 29 -18Q23 -12 21 -4Z',
};

/* one silhouette part, with a thin moonlit edge along its upper side at
   night (a lit copy peeking out up and to the right) */
function Lit({ d }: { d: string }) {
  return (
    <>
      <path
        d={d}
        transform='translate(1.2 -1.2)'
        style={paint('dragon-rim')}
      />
      <path d={d} />
    </>
  );
}

/* the dragon is HTML laid over the sky, so its path is measured in screen
   widths: it leaves the right edge and re-enters on the left at once,
   whatever the screen's shape */
function Dragon() {
  return (
    <div className='dragon'>
      <div className='dragon-y'>
        <svg viewBox='-66 -50 120 64'>
          <g
            className='wing wing-far'
            style={paint('dragon-far')}
          >
            <Lit d={DRAGON.far} />
          </g>
          <g style={paint('dragon')}>
            <Lit d={DRAGON.body} />
            <path d={DRAGON.legs} />
            <g className='wing'>
              <Lit d={DRAGON.near} />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}

/** The mid range with its lit faces, woodland, the tower and the inn. */
function Range({ lit, still = false }: { lit: string[]; still?: boolean }) {
  const t = TOWER_X;
  return (
    <>
      <Castle still={still} />
      <g className='village'>
        <FarVillage still={still} />
      </g>
      <path
        d={close(line(MID))}
        fill='url(#mid)'
      />
      {lit.map((d, i) => (
        <path
          key={i}
          d={d}
          fill='url(#mid-lit)'
        />
      ))}
      <path
        d={FOREST}
        style={paint('forest')}
      />
      <g className='village'>
        <Village still={still} />
      </g>

      {/* tower: lit stone on the left, shade on the right, slate roof */}
      <path
        d={`M${t + 20} 572L${t + 22} 512L${t + 26} 507L${t + 30} 515L${t + 33} 509L${t + 35} 576Z`}
        style={paint('stone-shade')}
      />
      <path
        d={`M${t - 13} 560L${t - 10} 466L${t + 10} 466L${t + 13} 560Z`}
        style={paint('stone')}
      />
      <path
        d={`M${t + 2} 560L${t + 2} 466L${t + 10} 466L${t + 13} 560Z`}
        style={paint('stone-shade')}
      />
      <path
        d={`M${t - 14} 468L${t} 414L${t + 14} 468Z`}
        style={paint('slate')}
      />
      <path
        d={`M${t} 414L${t + 14} 468L${t + 1} 468Z`}
        style={paint('slate-shade')}
      />
      <rect
        x={t - 4}
        y={482}
        width={5}
        height={9}
        rx={2.5}
        style={paint('glass')}
      />
      <rect
        className={still ? 'night-only' : 'night-only lamplight'}
        x={t - 4}
        y={482}
        width={5}
        height={9}
        rx={2.5}
        fill='#ffd27a'
        {...HALO}
      />

      <g className='inn'>
        <Inn still={still} />
      </g>
    </>
  );
}

/**
 * A half-timbered inn: a gabled front house and a lower side wing with a
 * chimney, white plaster, dark timber, warm windows and a gold sign.
 */
function Inn({ still }: { still: boolean }) {
  const x = INN_X;
  const b = LAKE_Y;
  const windows: [number, number, number, number][] = [
    [x + 6, b - 29, 7, 8],
    [x + 31, b - 29, 7, 8],
    [x + 5, b - 13, 7, 7],
    [x + 32, b - 13, 7, 7],
    [x + 55, b - 16, 7, 7],
    [x + 72, b - 16, 7, 7],
    [x + 19, b - 50, 6, 6],
  ];
  return (
    <g>
      {/* side wing */}
      <path
        d={`M${x + 44} ${b}V${b - 24}H${x + 98}V${b}Z`}
        style={paint('plaster-shade')}
      />
      <path
        d={`M${x + 42} ${b - 22}L${x + 100} ${b - 22}L${x + 92} ${b - 42}L${x + 44} ${b - 48}Z`}
        style={paint('roof-shade')}
      />
      <path
        d={`M${x + 42} ${b - 22}L${x + 100} ${b - 22}L${x + 97} ${b - 29}L${x + 43} ${b - 29}Z`}
        style={paint('roof')}
      />
      <rect
        x={x + 78}
        y={b - 58}
        width={8}
        height={18}
        style={paint('stone-shade')}
      />
      <rect
        x={x + 77}
        y={b - 60}
        width={10}
        height={3}
        style={paint('stone')}
      />

      {/* front house, gable to the viewer */}
      <path
        d={`M${x} ${b}V${b - 32}L${x + 22} ${b - 60}L${x + 44} ${b - 32}V${b}Z`}
        style={paint('plaster')}
      />
      <g
        fill='none'
        stroke='var(--timber)'
        strokeWidth='2'
      >
        <path
          d={`M${x + 1} ${b}V${b - 32}M${x + 43} ${b}V${b - 32}M${x + 22} ${b - 60}V${b - 32}M${x} ${b - 32}H${x + 44}M${x} ${b - 17}H${x + 44}M${x + 44} ${b - 24}V${b}M${x + 66} ${b - 24}V${b}M${x + 97} ${b - 24}V${b}M${x + 44} ${b - 23}H${x + 98}`}
        />
        <path
          d={`M${x + 2} ${b - 18}L${x + 14} ${b - 31}M${x + 42} ${b - 18}L${x + 30} ${b - 31}`}
          strokeWidth='1.4'
        />
      </g>
      {/* roof edges over the gable */}
      <path
        d={`M${x - 6} ${b - 29}L${x + 22} ${b - 66}L${x + 50} ${b - 29}L${x + 45} ${b - 29}L${x + 22} ${b - 59}L${x - 1} ${b - 29}Z`}
        style={paint('roof')}
      />
      <path
        d={`M${x + 22} ${b - 66}L${x + 50} ${b - 29}L${x + 45} ${b - 29}L${x + 22} ${b - 59}Z`}
        style={paint('roof-shade')}
      />

      {windows.map(([wx, wy, w, h], i) => (
        <rect
          key={i}
          x={wx}
          y={wy}
          width={w}
          height={h}
          rx={1}
          style={paint('glass')}
        />
      ))}
      <g
        className='night-only'
        fill='#ffcf6b'
      >
        {windows.map(([wx, wy, w, h], i) => (
          <rect
            key={i}
            className={still ? undefined : 'lamplight'}
            style={still ? undefined : { animationDelay: `${i * -0.73}s` }}
            {...HALO}
            x={wx}
            y={wy}
            width={w}
            height={h}
            rx={1}
          />
        ))}
      </g>
      {/* door */}
      <path
        d={`M${x + 18} ${b}V${b - 9}a4 4 0 0 1 8 0V${b}Z`}
        style={paint('timber')}
      />
      {/* hanging sign */}
      <path
        d={`M${x + 1} ${b - 24}H${x - 9}`}
        stroke='var(--timber)'
        strokeWidth='1.4'
      />
      <rect
        x={x - 12}
        y={b - 23}
        width={9}
        height={7}
        rx={1}
        style={paint('sign')}
      />
    </g>
  );
}

/**
 * A castle on the far side of the ridge: only its walls and towers clear
 * the hill, slightly hazed with distance. Lit on the left like the tower.
 */
function Castle({ still }: { still: boolean }) {
  const base = 650;
  /* [left, right, top, crenellated] */
  const blocks: [number, number, number, boolean][] = [
    [812, 934, 556, true],
    [842, 890, 506, true],
    [804, 826, 522, false],
    [912, 930, 532, false],
    [858, 873, 474, false],
  ];
  /* [left, right, eave, peak] */
  const roofs: [number, number, number, number][] = [
    [801, 829, 524, 488],
    [909, 933, 534, 502],
    [855, 876, 476, 440],
  ];
  const windows: [number, number][] = [
    [812, 534],
    [919, 544],
    [863, 486],
    [850, 520],
    [876, 520],
    [826, 566],
    [902, 566],
  ];
  /* drawn full size, then shrunk towards its right foot so it sits far
     back, with the tower in front standing as its lookout */
  return (
    <g transform='translate(934 608) scale(0.82) translate(-934 -600)'>
      {blocks.map(([l, r, top, crenel], i) => {
        const split = l + (r - l) * 0.62;
        let merlons = '';
        if (crenel) {
          for (let x = l; x < r - 2; x += 8) merlons += `M${x} ${top}v-5h4v5Z`;
        }
        return (
          <g key={i}>
            <path
              d={`M${l} ${base}V${top}H${r}V${base}Z${merlons}`}
              style={paint('castle')}
            />
            <path
              d={`M${split} ${base}V${top}H${r}V${base}Z`}
              style={paint('castle-shade')}
            />
          </g>
        );
      })}
      {roofs.map(([l, r, eave, peak], i) => {
        const m = (l + r) / 2;
        return (
          <g key={i}>
            <path
              d={`M${l} ${eave}L${m} ${peak}L${r} ${eave}Z`}
              style={paint('castle-roof')}
            />
            <path
              d={`M${m} ${peak}L${r} ${eave}L${m + 1} ${eave}Z`}
              style={paint('castle-roof-shade')}
            />
          </g>
        );
      })}
      {/* a pennant over the keep */}
      <path
        d='M865.5 440V426'
        stroke='var(--castle-shade)'
        strokeWidth='1'
      />
      <path
        d='M866 426l11 3l-11 3Z'
        style={paint('sign')}
      />
      {windows.map(([x, y], i) => (
        <path
          key={i}
          d={`M${x} ${y + 7}V${y + 2}a2 2 0 0 1 4 0V${y + 7}Z`}
          style={paint('glass')}
        />
      ))}
      <g
        className='night-only'
        fill='#ffcf6b'
      >
        {windows.map(([x, y], i) => (
          <path
            key={i}
            className={still ? undefined : 'lamplight'}
            style={still ? undefined : { animationDelay: `${i * -0.9}s` }}
            {...HALO}
            d={`M${x} ${y + 7}V${y + 2}a2 2 0 0 1 4 0V${y + 7}Z`}
          />
        ))}
      </g>
    </g>
  );
}

/**
 * A handful of cottages and a chapel in the valley by the shore: a gabled
 * front in plaster, a shaded side wall and roof running off to the right.
 */
/**
 * A fishing boat with one sail, drifting slowly back and forth on the far
 * side of the lake, between the castle and the village.
 */
function SailBoat() {
  return (
    <g transform={`translate(1150 ${LAKE_Y + 10})`}>
      <g className='sail-drift'>
        {/* its reflection, faint and broken */}
        <path
          d='M-9 1.5H9M-6 4H6M-3 6.5H3'
          stroke='var(--shimmer)'
          strokeWidth='0.8'
          opacity={0.45}
        />
        <g className='sail-rock'>
          <path
            d='M-11 -3H11L7 1H-7Z'
            style={paint('boat')}
          />
          <path
            d='M-11 -3H11L10 -1.6H-10Z'
            style={paint('boat-shade')}
          />
          <path
            d='M0 -3V-25'
            stroke='var(--boat-shade)'
            strokeWidth='0.8'
          />
          <path
            d='M0.8 -24Q9 -14 8 -4H0.8Z'
            style={paint('plaster')}
          />
          <path
            d='M0.8 -24Q5 -13 4.4 -4H0.8Z'
            style={paint('plaster-shade')}
          />
          <path
            d='M-0.8 -20Q-6 -12 -7 -4H-0.8Z'
            style={paint('plaster')}
          />
          {/* a lamp at the stern for night fishing */}
          <circle
            className='night-only lamplight'
            cx={-9}
            cy={-5}
            r={1.4}
            fill='#ffcf6b'
          />
        </g>
      </g>
    </g>
  );
}

function Village({ still }: { still: boolean }) {
  const v = VILLAGE_X;
  /* [x, base, width, wall height, gable height, side depth, wooden] */
  const houses: [number, number, number, number, number, number, boolean][] = [
    [v - 64, 637, 16, 12, 10, 12, true],
    [v - 30, 637, 18, 13, 11, 14, false],
    [v + 48, 637, 15, 11, 9, 12, true],
  ];
  const lights: [number, number][] = houses.map(([x, b, w, h]) => [
    x + w / 2 - 2,
    b - h + 3,
  ]);
  /* chapel: nave, then a bell tower with a spire */
  const c = v + 4;
  const cb = 634;
  lights.push([c + 9, cb - 11]);
  return (
    <g>
      {houses.map(([x, b, w, h, g, d, wooden], i) => {
        const peak = b - h - g;
        let planks = '';
        if (wooden) {
          for (let y = b - 3; y > b - h; y -= 3)
            planks += `M${x} ${y}H${x + w + d}`;
        }
        return (
          <g key={i}>
            <path
              d={`M${x + w} ${b}V${b - h}H${x + w + d}V${b}Z`}
              style={paint(wooden ? 'wood-shade' : 'plaster-shade')}
            />
            <path
              d={`M${x + w / 2} ${peak}H${x + w / 2 + d}L${x + w + d + 2} ${b - h + 1}H${x + w + 2}Z`}
              style={paint('roof-shade')}
            />
            <path
              d={`M${x} ${b}V${b - h}L${x + w / 2} ${peak}L${x + w} ${b - h}V${b}Z`}
              style={paint(wooden ? 'wood' : 'plaster')}
            />
            {wooden && (
              <path
                d={planks}
                stroke='var(--timber)'
                strokeWidth='0.6'
                opacity={0.5}
              />
            )}
            <path
              d={`M${x - 2} ${b - h + 1}L${x + w / 2} ${peak - 1}L${x + w + 2} ${b - h + 1}`}
              fill='none'
              stroke='var(--roof)'
              strokeWidth='2.4'
              strokeLinejoin='round'
            />
          </g>
        );
      })}

      {/* chimneys, smoking (the smoke is in the moving layer) */}
      {VILLAGE_CHIMNEYS.map(([x, y], i) => (
        <path
          key={i}
          d={`M${x - 1.3} ${y + 6}V${y}H${x + 1.3}V${y + 6}Z`}
          style={paint('roof-shade')}
        />
      ))}

      {/* bunting strung from the bell tower down to the nearest house,
          for whatever the village is celebrating */}
      <path
        d={BUNTING.line}
        fill='none'
        stroke='var(--timber)'
        strokeWidth='0.4'
      />
      {BUNTING.flags.map(([d, colour], i) => (
        <path
          key={i}
          d={d}
          style={paint(colour)}
        />
      ))}

      <path
        d={`M${c} ${cb}V${cb - 16}H${c + 28}V${cb}Z`}
        style={paint('plaster-shade')}
      />
      <path
        d={`M${c - 2} ${cb - 15}L${c + 4} ${cb - 25}H${c + 26}L${c + 30} ${cb - 15}Z`}
        style={paint('slate-shade')}
      />
      <path
        d={`M${c + 22} ${cb}V${cb - 34}H${c + 32}V${cb}Z`}
        style={paint('stone')}
      />
      <path
        d={`M${c + 28} ${cb}V${cb - 34}H${c + 32}V${cb}Z`}
        style={paint('stone-shade')}
      />
      <path
        d={`M${c + 21} ${cb - 33}L${c + 27} ${cb - 54}L${c + 33} ${cb - 33}Z`}
        style={paint('slate')}
      />
      <path
        d={`M${c + 27} ${cb - 54}L${c + 33} ${cb - 33}H${c + 27.5}Z`}
        style={paint('slate-shade')}
      />
      <path
        d={`M${c + 25} ${cb - 22}v-4a2 2 0 0 1 4 0v4Z`}
        style={paint('glass')}
      />

      {lights.map(([x, y], i) => (
        <rect
          key={i}
          x={x}
          y={y}
          width={4}
          height={4}
          rx={0.8}
          style={paint('glass')}
        />
      ))}
      <g
        className='night-only'
        fill='#ffcf6b'
      >
        {lights.map(([x, y], i) => (
          <rect
            key={i}
            className={still ? undefined : 'lamplight'}
            style={still ? undefined : { animationDelay: `${i * -0.61}s` }}
            {...HALO}
            x={x}
            y={y}
            width={4}
            height={4}
            rx={0.8}
          />
        ))}
      </g>
    </g>
  );
}

/**
 * The rest of the village, further up the valley: smaller, hazed roofs that
 * peek over the ridge, their walls hidden by the hill in front.
 */
function FarVillage({ still }: { still: boolean }) {
  const v = VILLAGE_X;
  /* [x, width, wall height, gable height, side depth, sunk, wooden] */
  const houses: [number, number, number, number, number, number, boolean][] = [
    [v - 40, 12, 9, 7, 9, 4, false],
    [v + 12, 13, 9, 8, 9, 6, true],
    [v + 54, 11, 8, 7, 8, 2, false],
  ];
  return (
    <g>
      {houses.map(([x, w, h, g, d, sunk, wooden], i) => {
        const b = yAt(MID, x + w / 2) + sunk;
        const peak = b - h - g;
        return (
          <g key={i}>
            <path
              d={`M${x + w} ${b + 20}V${b - h}H${x + w + d}V${b + 20}Z`}
              style={paint(wooden ? 'far-wood-shade' : 'castle-shade')}
            />
            <path
              d={`M${x + w / 2} ${peak}H${x + w / 2 + d}L${x + w + d + 1.5} ${b - h + 1}H${x + w + 1.5}Z`}
              style={paint('far-roof-shade')}
            />
            <path
              d={`M${x} ${b + 20}V${b - h}L${x + w / 2} ${peak}L${x + w} ${b - h}V${b + 20}Z`}
              style={paint(wooden ? 'far-wood' : 'castle')}
            />
            <path
              d={`M${x - 1.5} ${b - h + 1}L${x + w / 2} ${peak - 1}L${x + w + 1.5} ${b - h + 1}`}
              fill='none'
              stroke='var(--far-roof)'
              strokeWidth='2'
              strokeLinejoin='round'
            />
            <rect
              x={x + w / 2 - 1.5}
              y={b - h + 2.5}
              width={3}
              height={3}
              rx={0.6}
              style={paint('glass')}
            />
            <rect
              className={still ? 'night-only' : 'night-only lamplight'}
              style={still ? undefined : { animationDelay: `${i * -0.83}s` }}
              {...HALO}
              x={x + w / 2 - 1.5}
              y={b - h + 2.5}
              width={3}
              height={3}
              rx={0.6}
              fill='#ffcf6b'
            />
          </g>
        );
      })}
    </g>
  );
}

/**
 * An empty rowboat out on the lake, just right of the tower, its oar shipped,
 * a faint reflection, and a lantern on the bow that is lit at night.
 */
function Boat() {
  const x = 980;
  const y = 688;
  const hull = `M${x - 18} ${y - 3}Q${x} ${y + 1} ${x + 18} ${y - 4}L${x + 14} ${y + 2}Q${x} ${y + 6} ${x - 15} ${y + 2}Z`;
  return (
    <g transform={`translate(${x} ${y}) scale(1.8) translate(${-x} ${-y})`}>
      {/* reflection and ripples stay put while the boat rocks */}
      <path
        d={hull}
        transform={`matrix(1 0 0 -0.6 0 ${(y + 4) * 1.6})`}
        style={paint('boat-shade')}
        opacity={0.35}
      />
      <g
        fill='none'
        stroke='var(--shimmer)'
        strokeWidth='0.8'
        opacity={0.55}
      >
        <ellipse
          cx={x}
          cy={y + 5}
          rx={26}
          ry={2}
        />
        <ellipse
          cx={x - 22}
          cy={y + 6}
          rx={5}
          ry={1}
        />
        <ellipse
          cx={x + 23}
          cy={y + 6}
          rx={5}
          ry={1}
        />
      </g>
      {/* the lantern lights a warm pool on the water around the boat, so it
          stands out against the dark lake at night */}
      <defs>
        <radialGradient id='lantern-pool'>
          <stop
            offset='0'
            stopColor='#ffd27a'
            stopOpacity='0.4'
          />
          <stop
            offset='1'
            stopColor='#ffd27a'
            stopOpacity='0'
          />
        </radialGradient>
      </defs>
      <ellipse
        className='night-only'
        cx={x + 6}
        cy={y + 2}
        rx={34}
        ry={9}
        fill='url(#lantern-pool)'
      />
      <g
        className='night-only'
        opacity={0.3}
      >
        <ellipse
          className='lamplight'
          cx={x + 18}
          cy={y + 9}
          rx={1.2}
          ry={4.5}
          fill='#ffd27a'
        />
      </g>
      <g className='boat'>
        {/* the inside, seen a little from above, with two benches and an
            oar laid along it, its blade over the stern */}
        <path
          d={`M${x - 18} ${y - 3}Q${x} ${y - 8} ${x + 18} ${y - 4}Q${x} ${y + 1} ${x - 18} ${y - 3}Z`}
          style={paint('boat-inner')}
        />
        <path
          d={`M${x - 8} ${y - 6.2}L${x - 7} ${y - 1.4}M${x + 5} ${y - 6.6}L${x + 6} ${y - 1.6}`}
          stroke='var(--boat-rim)'
          strokeWidth='1.6'
        />
        <g
          style={paint('boat-oar')}
          stroke='var(--boat-shade)'
          strokeWidth='0.5'
        >
          <path
            d={`M${x - 24} ${y - 1.3}L${x + 11} ${y - 4.4}L${x + 11.2} ${y - 3}L${x - 24} ${y + 0.1}Z`}
            strokeLinejoin='round'
          />
          <ellipse
            cx={x - 26}
            cy={y - 0.6}
            rx={5}
            ry={2}
            transform={`rotate(-5 ${x - 26} ${y - 0.6})`}
          />
        </g>
        <path
          d={hull}
          style={paint('boat')}
        />
        <path
          d={`M${x - 15} ${y + 2}Q${x} ${y + 6} ${x + 14} ${y + 2}L${x + 16} ${y - 1}Q${x} ${y + 3} ${x - 17} ${y - 1}Z`}
          style={paint('boat-shade')}
        />
        {/* the gunwale catches the light, sun or moon */}
        <path
          d={`M${x - 18} ${y - 3}Q${x} ${y - 8} ${x + 18} ${y - 4}Q${x} ${y + 1} ${x - 18} ${y - 3}Z`}
          fill='none'
          stroke='var(--boat-rim)'
          strokeWidth='1'
          strokeLinejoin='round'
        />
        {/* lantern on the bow */}
        <path
          d={`M${x + 15} ${y - 4}V${y - 11}H${x + 18}`}
          fill='none'
          stroke='var(--boat-shade)'
          strokeWidth='0.9'
        />
        <rect
          x={x + 16.6}
          y={y - 11}
          width={2.8}
          height={3.4}
          rx={0.6}
          style={paint('glass')}
        />
        <rect
          className='night-only lamplight'
          x={x + 16.6}
          y={y - 11}
          width={2.8}
          height={3.4}
          rx={0.6}
          fill='#ffd27a'
          {...HALO}
          strokeWidth={2.6}
        />
      </g>
    </g>
  );
}

function Flowers({
  items,
  stem,
}: {
  items: ReturnType<typeof flowers>;
  stem: string;
}) {
  return (
    <>
      <g
        fill='none'
        stroke={`var(--${stem})`}
        strokeWidth='1'
      >
        {items.map((f, i) => (
          <path
            key={i}
            d={f.stem}
          />
        ))}
      </g>
      <g>
        {items.map((f, i) => {
          if (!f.petals)
            return (
              <circle
                key={i}
                cx={f.cx}
                cy={f.cy}
                r={f.r}
                style={paint(f.paint)}
              />
            );
          const size = r1(f.r * 4.4);
          return (
            <use
              key={i}
              href='#flower'
              x={r1(f.cx - size / 2)}
              y={r1(f.cy - size / 2)}
              width={size}
              height={size}
              transform={`rotate(${f.turn} ${f.cx} ${f.cy})`}
              style={paint(f.paint)}
            />
          );
        })}
      </g>
    </>
  );
}
