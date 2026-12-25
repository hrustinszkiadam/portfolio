/*
 * Scalars only. The page itself imports layout and route, so nothing they use may
 * pull in three; vectors and matrices are three's, in the layers.
 */

export type V3 = [x: number, y: number, z: number];

export const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const fract = (x: number) => x - Math.floor(x);

/** Catmull-Rom through keys sorted by their first number. */
export function keyed(keys: readonly (readonly [number, number])[]) {
  return (x: number) => {
    let i = 0;
    while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
    const [x1, y1] = keys[i];
    const [x2, y2] = keys[i + 1];
    const [x0, y0] = keys[Math.max(i - 1, 0)];
    const [x3, y3] = keys[Math.min(i + 2, keys.length - 1)];
    const w = x2 - x1;
    const t = clamp((x - x1) / w);
    const m1 = ((y2 - y0) / (x2 - x0)) * w;
    const m2 = ((y3 - y1) / (x3 - x1)) * w;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * y1 +
      (t3 - 2 * t2 + t) * m1 +
      (3 * t2 - 2 * t3) * y2 +
      (t3 - t2) * m2
    );
  };
}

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

/** `n` things made with one stream of random numbers. */
export const seeded = <T>(
  seed: number,
  n: number,
  make: (r: () => number) => T,
) => {
  const r = rng(seed);
  return Array.from({ length: n }, () => make(r));
};

const hash = (a: number, b: number) => {
  let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

/** Smooth 2D value noise, 0..1. */
export function noise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(0, 1, x - xi);
  const v = smooth(0, 1, y - yi);
  return lerp(
    lerp(hash(xi, yi), hash(xi + 1, yi), u),
    lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u),
    v,
  );
}

/** Lets the page answer its visitor between two long pieces of work. */
export const pause = () => new Promise<void>((done) => setTimeout(done));
