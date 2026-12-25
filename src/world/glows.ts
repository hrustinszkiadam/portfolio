import { Color, Vector3 } from 'three';
import type { Frame } from './layer';
import { PLACES, type Place } from './layout';
import { clamp, fract, lerp, seeded, smooth } from './math';
import MODELS from './models.json';
import { headingAt, spot } from './route';
import { colourOf, Kind, type Sprites } from './sprites';

/*
 * What gives light or rises from a fire: the shafts in the wood, chimney smoke,
 * the lanterns along the road and the campfire.
 */

export const WIND = new Vector3(0.86, 0, 0.5);
const UP = new Vector3(0, 1, 0);

type Anchors = { chimney?: number[][]; lamp?: number[][] };
const anchorsOf = (model: string) =>
  (MODELS.models as unknown as Record<string, { anchors: Anchors }>)[model]
    ?.anchors;

/* a model-space point of a placed prop, turned and scaled as the models are */
function onProp({ d, side, turn = 0, scale = 1 }: Place, point: number[]) {
  const angle = headingAt(d) + (turn * Math.PI) / 180;
  return new Vector3()
    .fromArray(point)
    .multiplyScalar(scale)
    .applyAxisAngle(UP, -angle)
    .add(new Vector3(...spot(d, side)));
}

export const CHIMNEYS = PLACES.flatMap((place) =>
  (anchorsOf(place.model)?.chimney ?? []).map((mouth) => onProp(place, mouth)),
);
const LANTERNS = PLACES.filter(({ model }) => model === 'lantern').map(
  (place) => onProp(place, anchorsOf('lantern')!.lamp![0]),
);

const fire = PLACES.find(({ model }) => model === 'fire')!;
export const FIRE = new Vector3(...spot(fire.d, fire.side));

/* well off the road, so that none stands against the sky at its end; the sun
   leans their tops to the left, so those on the right stand farther out */
const SHAFTS = [
  { d: 213, side: -4.4, wide: 0.75 },
  { d: 218, side: 7.5, wide: 0.95 },
  { d: 225, side: -5.8, wide: 1.05 },
  { d: 228, side: 9.5, wide: 0.9 },
].map(({ d, side, wide }, i) => ({
  foot: new Vector3(...spot(d, side)),
  wide,
  phase: i * 2.4,
}));
const MOTES = seeded(37, 56, (r) => ({
  shaft: Math.floor(r() * SHAFTS.length),
  along: r(),
  across: r() * 2 - 1,
  phase: r() * Math.PI * 2,
}));
const EMBERS = seeded(41, 22, (r) => ({
  age: r(),
  speed: 0.3 + r() * 0.25,
  x: r() - 0.5,
  z: r() - 0.5,
  phase: r() * Math.PI * 2,
}));

const toward = (from: Vector3, to: Vector3) => to.clone().sub(from).normalize();

export function createGlows(sprites: Sprites) {
  const { push, face } = sprites;

  const shafts = (f: Frame, t: number) => {
    const day =
      clamp(1 - f.light.night * 2) *
      smooth(178, 196, f.d) *
      (1 - smooth(244, 262, f.d));
    if (day <= 0) return;
    const sun = new Vector3().fromArray(f.light.sun);
    const warm = new Color(1, 0.93, 0.66);
    for (const { foot, wide, phase } of SHAFTS) {
      const across = new Vector3()
        .crossVectors(sun, f.camera.position.clone().sub(foot))
        .normalize()
        .multiplyScalar(wide);
      const half = sun.clone().multiplyScalar(3.8);
      const breathe = 0.85 + 0.15 * Math.sin(t * 0.5 + phase);
      /* where it lands */
      push(
        foot.clone().addScaledVector(UP, 0.3),
        new Vector3(wide * 1.5, 0, 0),
        new Vector3(0, 0, -wide),
        warm,
        0.34 * day * breathe,
        Kind.pool,
      );
      /* clear of the ground, which would cut the round foot off flat */
      push(
        foot
          .clone()
          .add(half)
          .addScaledVector(UP, 0.35 * wide),
        across,
        half,
        warm,
        0.18 * day * breathe,
        Kind.shaft,
      );
    }
    for (const m of MOTES.slice(0, Math.round(MOTES.length * f.quality))) {
      const { foot, wide } = SHAFTS[m.shaft];
      const h = fract(m.along - t * 0.012) * 4.5;
      const at = foot.clone().addScaledVector(sun, h + 0.4);
      at.x += m.across * wide * 0.7 + Math.sin(t * 0.6 + m.phase) * 0.25;
      at.y += Math.sin(t * 0.8 + m.phase * 2) * 0.18;
      const blink = 0.6 + 0.4 * Math.sin(t * 1.7 + m.phase * 3);
      face(at, 0.03, 0.03, warm, day * blink, Kind.glow, 0.5, 0.75, 0.5);
    }
  };

  const smoke = (f: Frame, t: number) => {
    if (f.d < 70 || f.d > 200) return;
    const colour = colourOf(f, 'CLOUD_LIT').lerp(
      colourOf(f, 'CLOUD_SHADE'),
      f.light.night * 0.45,
    );
    const puffs = 6;
    CHIMNEYS.forEach((mouth, i) => {
      for (let k = 0; k < puffs; k++) {
        const age = fract(t / 7 + k / puffs + i * 0.37);
        const at = mouth.clone().addScaledVector(WIND, age * age * 2.8);
        at.y += age * 3.6;
        at.x += Math.sin(age * 9 + k * 2.1) * 0.18;
        /* grows out of the chimney: a half-transparent puff reads as a blob */
        const size = (0.25 + Math.sqrt(age) * 0.75) * smooth(0, 0.16, age);
        const fade = 1 - smooth(0.7, 1, age);
        face(
          at,
          size,
          size * 0.82,
          colour,
          fade * 0.95,
          Kind.puff,
          Math.sin(k * 4.7 + i),
          smooth(0.45, 1, age),
        );
      }
    });
  };

  /* when each lantern came alight, for the flare as she passes */
  let lit: (number | null)[] | null = null;
  const lamps = (f: Frame, t: number) => {
    const passed = LANTERNS.map(({ z }) => f.d > -z - 1.5);
    lit ??= passed.map((on) => (on ? -9 : null));
    const colour = colourOf(f, 'LAMP');
    const night = f.light.night;
    LANTERNS.forEach((p, i) => {
      if (!passed[i]) {
        lit![i] = null;
        return;
      }
      const since = f.still ? 9 : f.time - (lit![i] ??= f.time);
      if (Math.abs(-p.z - f.d) > 80) return;
      const flare = Math.exp(-since * 4.5);
      const size =
        /* capped close to the lens, where a ring would fill the frame */
        Math.min(
          lerp(0.32, 0.62, night),
          f.camera.position.distanceTo(p) * 0.075,
        ) *
        (1 + flare * 0.9 + 0.025 * Math.sin(t * 7 + i * 2));
      /* behind the lantern, so it stays a dark shape against its own light */
      face(
        p.clone().addScaledVector(toward(p, f.camera.position), -0.35),
        size,
        size,
        colour,
        smooth(0, 0.12, since + 0.02),
        Kind.halo,
        0.45,
        lerp(0.3, 0.6, night),
        0.5 * night,
      );
    });
  };

  const campfire = (f: Frame, t: number) => {
    if (Math.abs(f.d - fire.d) > 110) return;
    /* redrawn twelve times a second, as a drawn flame is */
    const beat = Math.floor(t * 12);
    const flicker = fract(Math.sin(beat * 12.9898) * 43758.5453);
    const warm = new Color(1, 0.6, 0.24);
    const base = FIRE.clone().addScaledVector(UP, 0.1);
    const toEye = toward(base, f.camera.position);
    const glow = 1.05 + flicker * 0.08;
    /* pulled toward the lens so the ground does not slice the rings flat */
    face(
      base.clone().addScaledVector(UP, 0.45).addScaledVector(toEye, 2.6),
      glow,
      glow,
      warm,
      lerp(0.45, 1, f.light.night),
      Kind.glow,
      0,
      0.55 + flicker * 0.04,
      0.34,
    );
    const front = base.clone().addScaledVector(toEye, 0.35);
    const tall = 0.62 + flicker * 0.07;
    face(
      front.clone().addScaledVector(UP, tall - 0.04),
      0.5,
      tall,
      warm,
      1,
      Kind.flame,
      beat * 0.3,
      fract(beat * 0.37) > 0.62 ? 0.72 + flicker * 0.08 : 0,
    );
    if (f.still) return;
    const ember = new Color(1, 0.72, 0.3);
    for (const e of EMBERS.slice(0, Math.round(EMBERS.length * f.quality))) {
      const age = fract(e.age + t * e.speed);
      const at = front.clone().addScaledVector(WIND, age * age * 0.9);
      at.x += e.x * 0.45 + Math.sin(t * 2.3 + e.phase) * 0.16 * age;
      at.y += 0.45 + age * 2.6;
      at.z += e.z * 0.3;
      const size = 0.034 * (1 - age * 0.6);
      face(at, size * 0.8, size * 1.3, ember, 1 - age * age, Kind.spark);
    }
  };

  /** Far light first, then what floats in front of it. */
  return (f: Frame, t: number) => {
    shafts(f, t);
    smoke(f, t);
    lamps(f, t);
    campfire(f, t);
  };
}
