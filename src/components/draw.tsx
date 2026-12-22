import type { CSSProperties } from 'react';
import PROPS from './props.json';

/* What the landscape and the road below it are drawn with. */

const PICTURES = import.meta.glob<string>('../assets/props/*.webp', {
  eager: true,
  query: '?no-inline',
  import: 'default',
});

export type Pt = [number, number];
export const W = 1600;
export const H = 1000;

export const r1 = (n: number) => Math.round(n * 10) / 10;

export function rng(seed: number) {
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
export function displace(keys: Pt[], seed: number, jag: number): Pt[] {
  const rand = rng(seed);
  const out: Pt[] = [keys[0]];
  for (let i = 0; i < keys.length - 1; i++) {
    let seg: Pt[] = [keys[i], keys[i + 1]];
    let amp = jag * (keys[i + 1][0] - keys[i][0]);
    for (let d = 0; d < 5; d++) {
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

export const line = (pts: Pt[]) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join('');

/** Catmull-Rom through the points, as cubic Béziers. */
export function curve(pts: Pt[]) {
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

export const close = (d: string) => `${d}L${W} ${H}L0 ${H}Z`;

export function yAt(pts: Pt[], x: number) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    if (x >= ax && x <= bx) return ay + ((x - ax) / (bx - ax)) * (by - ay);
  }
  return pts[pts.length - 1][1];
}

/** CSS-variable paint, since SVG presentation attributes can't take var(). */
export const paint = (name: string): CSSProperties => ({
  fill: `var(--${name})`,
});

/** Samples a Catmull-Rom curve through the points. */
export function sample(pts: Pt[]): Pt[] {
  const steps = 12;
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

export function road(centre: [x: number, y: number, width: number][]) {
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

const FLOWER_PAINT = [
  'flower-a',
  'flower-b',
  'flower-c',
  'flower-b',
  'flower-a',
  'flower-b',
  'flower-d',
];

export function flowers(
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

export const THEMES = ['day', 'night'] as const;
export type PropName = keyof typeof PROPS;
export const picture = (name: PropName, view: string) =>
  PICTURES[`../assets/props/${name}-${view}.webp`];

export const walkerSheet = (theme: (typeof THEMES)[number]) =>
  PICTURES[`../assets/props/walker-${theme}.webp`];

export function Grad({
  id,
  stops,
  y1 = 0,
  y2 = 1,
  user,
}: {
  id: string;
  stops: [offset: number, cssVar: string, opacity?: number][];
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
      {stops.map(([offset, cssVar, opacity], i) => (
        <stop
          key={i}
          offset={offset}
          style={{ stopColor: `var(--${cssVar})`, stopOpacity: opacity }}
        />
      ))}
    </linearGradient>
  );
}

export function Flowers({ items }: { items: ReturnType<typeof flowers> }) {
  return (
    <>
      <g
        fill='none'
        stroke='var(--stem)'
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
