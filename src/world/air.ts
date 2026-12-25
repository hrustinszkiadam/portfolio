import {
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  Vector3,
} from 'three';
import { shared } from './cel';
import { createGlows, FIRE, WIND } from './glows';
import type { Frame, MakeLayer } from './layer';
import { clamp, fract, lerp, rng, seeded, smooth } from './math';
import { heightAt, spot } from './route';
import { createSpell } from './spell';
import {
  airMaterial,
  colourOf,
  createSprites,
  flat,
  Kind,
  spriteMaterial,
  type Sprites,
} from './sprites';

/*
 * Everything in the air and everything that glows. Particles are placed on the
 * CPU, a few hundred at most; glows.ts holds what gives light, spell.ts the
 * magic circles, and here is what the wind carries.
 */

export { CHIMNEYS } from './glows';
export { castSpell } from './spell';

const TAU = Math.PI * 2;
const wrap = (x: number, from: number, size: number) =>
  from + fract((x - from) / size) * size;

const DRIFTERS = seeded(11, 64, (r) => ({
  x: r(),
  y: r(),
  z: r(),
  spin: 1.5 + r() * 2.5,
  phase: r() * TAU,
  size: 0.8 + r() * 0.5,
  tone: r(),
}));
const FIREFLIES = seeded(23, 90, (r) => {
  const camp = r() < 0.16;
  const d = camp ? 282 + r() * 26 : 170 + r() * 80;
  const side = (r() < 0.5 ? -1 : 1) * (1.6 + r() * r() * 10);
  return {
    d,
    at: new Vector3(...spot(d, side)),
    high: 0.35 + r() * 2,
    phase: r() * TAU,
  };
});

/** Which way the camera looks over the land, and how far it has turned from the road. */
type View = {
  ahead: Vector3;
  turned: number;
  /* CSS pixels across a metre seen from a metre away */
  focal: number;
};

function createFireflies(sprites: Sprites) {
  const colour = new Color(0.86, 1, 0.5);
  return (f: Frame, t: number, { focal }: View) => {
    const night = clamp(f.light.night * 1.5 - 0.2);
    if (night <= 0) return;
    for (let i = 0; i < FIREFLIES.length * f.quality; i++) {
      const fly = FIREFLIES[i];
      if (fly.d < f.d - 8 || fly.d > f.d + 48) continue;
      const p = fly.phase;
      const at = new Vector3(
        Math.sin(t * 0.37 + p) * 0.7 + Math.sin(t * 0.91 + p * 3) * 0.25,
        fly.high + Math.sin(t * 0.63 + p * 2) * 0.3,
        Math.cos(t * 0.29 + p) * 0.7,
      ).add(fly.at);
      const blink = f.still
        ? 1
        : smooth(-0.45, -0.1, Math.sin(t * 1.3 + p * 5));
      /* a few pixels across however far, and never a target up close */
      const px = f.camera.position.distanceTo(at) / focal;
      const size = clamp(0.07, 3 * px, 9 * px);
      sprites.face(
        at,
        size,
        size,
        colour,
        night * blink,
        Kind.glow,
        0.34,
        1,
        0.36,
      );
    }
  };
}

/* petals and seeds, in a box ahead of the camera */
function createDrift(sprites: Sprites) {
  const paper = flat(0xfffaf2);
  const pink = flat(0xffd3d6);
  /* a swarm keeps to the place where its gust set in, as the camera moves on */
  let blown = -1;
  let from = { x: 0, z: 0 };
  return (f: Frame, t: number, { ahead, turned, focal }: View) => {
    if (f.still) return;
    const day = clamp((1 - f.light.night) * 1.8 - 0.4);
    const n = Math.round(52 * f.quality * day);
    if (!n) return;
    const tint = colourOf(f, 'TINT_LIT');
    const white = paper.clone().multiply(tint);
    const rose = pink.clone().multiply(tint);
    const blue = colourOf(f, 'FLOWER').lerp(white, 0.25);
    const eye = f.camera.position;
    const cx = lerp(f.mage.x, eye.x + ahead.x * 11, turned);
    const cz = lerp(f.mage.z - 4, eye.z + ahead.z * 11, turned);
    /* every few seconds a gust carries half the petals through in a loose swarm */
    const gust = (fract(t / 8 + 0.3) - 0.5) * 24;
    const gusts = Math.floor(t / 8 + 0.3);
    if (gusts !== blown || Math.hypot(cx - from.x, cz - from.z) > 20) {
      blown = gusts;
      from = { x: cx, z: cz };
    }
    for (let i = 0; i < n; i++) {
      const p = DRIFTERS[i];
      const seed = i % 4 === 3;
      const swarm = i % 2 === 0;
      const speed = seed ? 0.55 : 1.25;
      const sway = Math.sin(t * 0.9 + p.phase) * 0.5;
      const x = swarm
        ? from.x + WIND.x * gust + (p.x - 0.5) * 6 + sway
        : wrap(p.x * 14 + WIND.x * speed * t + sway, cx - 7, 14);
      const z = swarm
        ? from.z + WIND.z * gust + (p.z - 0.5) * 5
        : wrap(p.z * 16 + WIND.z * speed * t, cz - 8, 16);
      const fall = swarm ? 0.5 : fract(p.y - t * (seed ? 0.012 : 0.05));
      const high = swarm
        ? 0.5 + p.y * 2.4 + Math.sin(t * 2.2 + p.phase) * 0.35
        : 0.15 + fall * 3.2 + Math.sin(t * 1.6 + p.phase) * 0.16;
      const at = new Vector3(x, heightAt(x, z) + high, z);
      const far = eye.distanceTo(at);
      /* fade at the edges of the box and right in front of the lens */
      const edge =
        smooth(0, 2, 7 - Math.abs(x - cx)) *
        smooth(0, 2, 8 - Math.abs(z - cz)) *
        smooth(2.5, 4.5, far) *
        smooth(0, 0.06, fall) *
        smooth(0, 0.06, 1 - fall);
      if (seed) {
        const size = 0.04 * p.size;
        /* too small to draw its hairs: a dot, or it reads as a snowflake */
        if ((2 * size * focal) / far < 14) {
          const speck = (1.5 * far) / focal;
          sprites.face(at, speck, speck, white, edge, Kind.seed, 1);
          continue;
        }
        /* hangs under its crown and swings a little */
        const tilt = Math.sin(t * 1.3 + p.phase) * 0.35 + 0.2;
        sprites.face(at, size, size, white, edge, Kind.seed, 0, 0, 0, tilt);
      } else
        sprites.petal(
          at,
          0.082 * p.size,
          p.tone < 0.55 ? white : p.tone < 0.85 ? rose : blue,
          edge,
          p.phase + t * p.spin * 0.4,
          p.phase * 2 + t * p.spin,
        );
    }
  };
}

const SEGMENTS = 96;
const STROKES = 4;

/* a wind stroke: runs downwind, loops once on itself and runs on */
const WIND_VERTEX = `
in vec4 origin;
in vec4 shape;
out float alpha;
out vec3 wp;
vec3 path(float s) {
  vec3 along = vec3(uWind.x, 0.0, uWind.y);
  float turn = smoothstep(0.3, 0.7, s) * 6.28318;
  float x = s * shape.x + shape.y * sin(turn);
  float y = shape.y * (1.0 - cos(turn)) * shape.z + sin(s * 5.0 + shape.w) * 0.16;
  return origin.xyz + along * x + vec3(0.0, y, 0.0);
}
void main() {
  /* origin.w runs 0..1 over the gust; the stroke is drawn head first and eaten from the tail */
  float head = origin.w * 1.6, tail = head - 0.6;
  float s = mix(clamp(tail, 0.0, 1.0), clamp(head, 0.0, 1.0), position.x);
  vec4 a = project(path(s)), b = project(path(s + 0.01));
  vec2 dir = normalize((b.xy / b.w - a.xy / a.w) * uScreen);
  float swell = sin(position.x * 3.14159);
  float wide = max(3.0 * uRatio * swell, 1.0);
  a.xy += vec2(-dir.y, dir.x) * position.y * wide / uScreen * a.w;
  alpha = head > 0.0 && tail < 1.0 ? smoothstep(0.0, 0.45, swell) : 0.0;
  wp = path(s);
  gl_Position = a;
}`;

const WIND_FRAGMENT = `
in float alpha;
in vec3 wp;
uniform float uStrength;
void main() {
  if (uPeek > 0.0 && gl_FragCoord.x > uPeek) discard;
  float a = alpha * uStrength;
  outColor = vec4(mix(vec3(1.0), HAZE, 0.1) * a, a);
}`;

const FLAME = FIRE.clone().setY(FIRE.y + 0.6);
/** Whether a stroke would seem to come out of the campfire: in the picture it
    passes within a metre and a half of the flame, however far behind it is. */
function crossesFire(
  { projectionMatrix, matrixWorldInverse }: Frame['camera'],
  origin: Vector3,
  [long, loop, way]: [number, number, number],
) {
  const flame = FLAME.clone().applyMatrix4(matrixWorldInverse);
  if (flame.z > 0) return false;
  const deep = -flame.z;
  const { elements } = projectionMatrix;
  flame.applyMatrix4(projectionMatrix);
  return Array.from({ length: 13 }, (_, i) => i / 12).some((s) => {
    /* the same path as in the shader */
    const turn = smooth(0.3, 0.7, s) * TAU;
    const at = origin
      .clone()
      .addScaledVector(WIND, s * long + loop * Math.sin(turn));
    at.y += loop * (1 - Math.cos(turn)) * way;
    at.applyMatrix4(matrixWorldInverse)
      .applyMatrix4(projectionMatrix)
      .sub(flame);
    return (
      Math.hypot((at.x * deep) / elements[0], (at.y * deep) / elements[5]) < 1.5
    );
  });
}

function createWind() {
  const ribbon = new PlaneGeometry(1, 2, SEGMENTS, 1).translate(0.5, 0, 0);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(ribbon.index);
  geometry.setAttribute('position', ribbon.getAttribute('position'));
  const attribute = (name: string) => {
    const values = new InstancedBufferAttribute(
      new Float32Array(STROKES * 4),
      4,
    ).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, values);
    return values;
  };
  const origins = attribute('origin');
  const shapes = attribute('shape');
  geometry.instanceCount = STROKES;
  const strength = { value: 0 };
  const mesh = new Mesh(
    geometry,
    airMaterial({
      uniforms: { uStrength: strength },
      vertexShader: WIND_VERTEX,
      fragmentShader: WIND_FRAGMENT,
    }),
  );
  mesh.frustumCulled = false;

  /* each stroke keeps the spot it started from while the walk moves on */
  const strokes = Array.from({ length: STROKES }, () => ({
    cycle: -1,
    hidden: false,
    origin: new Vector3(),
  }));

  const start = (
    f: Frame,
    { ahead, turned }: View,
    i: number,
    cycle: number,
  ) => {
    const stroke = strokes[i];
    const r = rng(cycle * 17 + i * 101 + 3);
    const side = (i % 2 ? 1 : -1) * (1.5 + r() * 6) - 2.5;
    const on = 3 + r() * 16;
    if (turned > 0.5) {
      const eye = f.camera.position;
      const x = eye.x + ahead.x * (on + 7) - ahead.z * side;
      const z = eye.z + ahead.z * (on + 7) + ahead.x * side;
      stroke.origin.set(x, heightAt(x, z), z);
    } else stroke.origin.set(...spot(f.d + on, side));
    stroke.origin.y += 0.9 + r() * 2.4;
    const long = 3.5 + r() * 3;
    const loop = long * (0.075 + r() * 0.035);
    const way = r() < 0.7 ? 1 : -1;
    shapes.setXYZW(i, long, loop, way, r() * TAU);
    shapes.needsUpdate = true;
    /* share of the screen's height it would span: far off it is only a scratch */
    const span =
      (long * f.camera.projectionMatrix.elements[5]) /
      2 /
      f.camera.position.distanceTo(stroke.origin);
    const d = -stroke.origin.z;
    stroke.hidden =
      /* among the pines a white line reads as a scratch, not as wind */
      (d > 180 && d < 250) ||
      span < 0.2 ||
      crossesFire(f.camera, stroke.origin, [long, loop, way]);
  };

  return {
    mesh,
    update(f: Frame, view: View) {
      mesh.visible = !f.still;
      if (f.still) return;
      strength.value = 0.85 * (1 - f.light.night * 0.6);
      strokes.forEach((stroke, i) => {
        const period = 4.3 + i * 1.15;
        const clock = f.time + i * 2.7 + 1.2;
        const cycle = Math.floor(clock / period);
        if (cycle !== stroke.cycle) {
          stroke.cycle = cycle;
          start(f, view, i, cycle);
        }
        const t = (clock - cycle * period) / 1.9;
        const { x, y, z } = stroke.origin;
        origins.setXYZW(i, x, y, z, t > 1 || stroke.hidden ? 2 : t);
      });
      origins.needsUpdate = true;
    },
  };
}

export const air: MakeLayer = () => {
  const paint = spriteMaterial();
  /* two batches, so that the wind and his circle can be drawn between them */
  const scene = createSprites(640, paint);
  const magic = createSprites(128, paint);
  const glows = createGlows(scene);
  const fireflies = createFireflies(scene);
  const drift = createDrift(scene);
  const wind = createWind();
  const spell = createSpell(magic);

  spell.ground.renderOrder = 0;
  scene.mesh.renderOrder = 2;
  wind.mesh.renderOrder = 3;
  magic.mesh.renderOrder = 5;

  const view: View = { ahead: new Vector3(), turned: 0, focal: 1 };

  return {
    object: new Group().add(
      spell.ground,
      spell.circle,
      scene.mesh,
      wind.mesh,
      magic.mesh,
    ),
    update: (f) => {
      f.camera.getWorldDirection(view.ahead).setY(0).normalize();
      /* the road runs along -z, and bends less than this */
      view.turned = 1 - smooth(0.8, 0.95, -view.ahead.z);
      view.focal =
        (f.camera.projectionMatrix.elements[5] * shared.uScreen.value.y) /
        shared.uRatio.value /
        2;
      const t = f.still ? 2.4 : f.time;

      scene.clear(f.camera);
      magic.clear(f.camera);
      glows(f, t);
      fireflies(f, t, view);
      drift(f, t, view);
      wind.update(f, view);
      /* on the ground it lies under the flames, standing it is over them */
      spell.circle.renderOrder = spell.update(f, t) ? 1 : 4;
      scene.commit();
      magic.commit();
    },
  };
};
