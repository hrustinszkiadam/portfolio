import { clamp, keyed, lerp, noise, pause, smooth, type V3 } from './math';

/*
 * The country the road runs through, in metres. The road heads along -z: `d` is
 * how far along it a place is (d = -z), and its middle is at x = roadX(d).
 * Everything that stands on the ground asks heightAt().
 */

/** Where the walk is at each stop: the opening, the four sections, the shore. */
export const STOPS = [0, 46, 126, 206, 292, 332] as const;
export const LENGTH = 300;
export const ROAD_WIDTH = 2.6;
/** The height of the lake beyond the camp. */
export const WATER = 2.6;

export const roadX = keyed([
  /* behind the start the road bends out of sight; -50 keeps the tangent at -40 */
  [-170, 14],
  [-90, -12],
  [-50, -5],
  [-40, -4],
  [0, 0],
  [24, 5],
  [46, 2],
  [72, -7],
  [100, -5],
  [126, 1],
  [152, 9],
  [180, 6],
  [206, 0],
  [234, -7],
  [264, -4],
  [292, 0],
  [340, 0],
]);

/* the crests between the stops hide what comes next until she is over them */
const roadY = keyed([
  [-170, -12],
  [-90, -5],
  [-50, 4.75],
  [-40, 5],
  [0, 6],
  [20, 4.4],
  [46, 2],
  [70, 5.4],
  [84, 6],
  [104, 2.8],
  [126, 1.4],
  [150, 3.6],
  [166, 4.6],
  [186, 2.4],
  [206, 2],
  [236, 5],
  [262, 10],
  [284, 13],
  [292, 13.2],
  [304, 13],
  [320, 4],
  [333, 2.65],
  [343, 2.1],
  [362, 2.1],
]);

/** Which way the road points at d, in radians: 0 is -z, positive to the right. */
export const headingAt = (d: number) =>
  Math.atan2(roadX(d + 0.5) - roadX(d - 0.5), 1);

/** Metres to the side of the road's middle; right is positive. */
export const sideOf = (x: number, z: number) =>
  (x - roadX(-z)) * Math.cos(headingAt(-z));

export function heightAt(x: number, z: number) {
  const d = -z;
  const side = Math.abs(sideOf(x, z));
  const off = smooth(3, 34, side);
  const roll =
    (noise(x * 0.028 + 40, z * 0.028) - 0.42) * 9 +
    (noise(x * 0.09, z * 0.09 + 9) - 0.5) * 1.6;
  const bank = (noise(x * 0.3, z * 0.3) - 0.5) * 0.22 * smooth(1.4, 4, side);
  const rut = -0.07 * (1 - smooth(1, 1.7, side));
  /* toward the lake the hills lie down into a flat bed under the water */
  const land = 1 - smooth(314, 332, d);
  return (
    roadY(d - bay(x, z, side)) +
    roll * off * land +
    bank * land +
    rut * land +
    ragged(x, z)
  );
}

/** How many metres later the land reaches the water here: the shore curves on
    round the bay to either side of the stairs. */
function bay(x: number, z: number, side: number) {
  const reach = Math.min((side * side) / 34, 15);
  const wander = (noise(x * 0.09, z * 0.09) - 0.5) * 5 * smooth(4, 14, side);
  return (reach + wander) * smooth(314, 346, -z);
}

/** Breaks the water line. */
function ragged(x: number, z: number) {
  const d = -z;
  const near = smooth(318, 326, d) * (1 - smooth(336, 366, d));
  return near && (noise(x * 0.2, z * 0.2 + 3) - 0.5) * 0.5 * near;
}

/** A place on the ground `side` metres right of the road at d. */
export function spot(d: number, side = 0): V3 {
  const a = headingAt(d);
  const x = roadX(d) + Math.cos(a) * side;
  const z = -d + Math.sin(a) * side;
  return [x, heightAt(x, z), z];
}

/* from the camp's stop on: up from the log and out between it and the kettle,
   by how far along the walk is */
const ownD = keyed([
  [291, 291],
  [292, 292],
  [292.85, 294.85],
  [295, 295.9],
  [297, 297.3],
  [300, 300],
  [303, 303],
]);
export const pathSide = keyed([
  [291, 0],
  [292, 0],
  [292.85, -1.17],
  [295, -1.5],
  [297, -1.85],
  [300, -1.8],
  [310, 0],
  [312, 0],
]);
const past = (d: number) => clamp(d, 292, 310) === d;

/** Where the traveller walks when the walk is at d. */
export const walkerAt = (d: number): V3 =>
  past(d)
    ? spot(ownD(Math.min(d, 303)) + Math.max(d - 303, 0), pathSide(d))
    : spot(d);

/** Which way the traveller walks there. */
export function wayAt(d: number) {
  if (!past(d)) return headingAt(d);
  const [x0, , z0] = walkerAt(d - 0.2);
  const [x1, , z1] = walkerAt(d + 0.2);
  return Math.atan2(x1 - x0, z0 - z1);
}

/**
 * How far along the road the walk is at `at`, where whole numbers are the stops.
 * She slows down near a stop, so its composition holds while its text is read.
 */
export function walkTo(at: number) {
  const a = clamp(at, 0, STOPS.length - 1);
  const i = Math.min(Math.floor(a), STOPS.length - 2);
  const t = a - i;
  const eased = lerp(t, t * t * t * (t * (t * 6 - 15) + 10), 0.86);
  return lerp(STOPS[i], STOPS[i + 1], eased);
}

/** The terrain as a texture: height and metres to the side, one texel a metre. */
export const FIELD = { x: -128, z: -352, w: 256, h: 544 };

export async function field() {
  const { x, z, w, h } = FIELD;
  const out = new Float32Array(w * h * 2);
  for (let j = 0, o = 0; j < h; j++) {
    if (j % 64 === 63) await pause();
    for (let i = 0; i < w; i++, o += 2) {
      out[o] = heightAt(x + i + 0.5, z + j + 0.5);
      out[o + 1] = sideOf(x + i + 0.5, z + j + 0.5);
    }
  }
  return out;
}
