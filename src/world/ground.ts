import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
} from 'three';
import { celMaterial } from './cel';
import type { MakeLayer } from './layer';
import { rng } from './math';
import { spot } from './route';

/*
 * The paint of the land. LAND is shared with grass.ts, which colours every tuft
 * with the tones of the ground under its root, so the two read as one surface.
 */

const [campX, , campZ] = spot(296, 0.6);
const CAMP = `vec2(${campX.toFixed(2)}, ${campZ.toFixed(2)})`;

/** The drifts of the blue field: the ground is painted under the wide ones. */
export const BLUE_BEDS = [
  { d: 47, side: -4.6, long: 9, wide: 3, count: 900 },
  { d: 57, side: -6.5, long: 11, wide: 4.5, count: 1550 },
  { d: 67, side: -4.5, long: 8, wide: 3, count: 520 },
  { d: 57, side: -13, long: 12, wide: 5, count: 850 },
  { d: 50, side: -2.7, long: 9, wide: 0.9, count: 420 },
  { d: 55, side: 2.9, long: 6, wide: 0.9, count: 150 },
];

/** 0..0.5: above LANE_EDGE is one of the green lanes across the blue field. */
export const laneAt = (d: number, side: number) => {
  const x = (d + side * 0.35 + 1.1 * Math.sin(side * 0.6)) / 5.2;
  return Math.abs(x - Math.floor(x) - 0.5);
};
export const LANE_EDGE = 0.39;
/* laneAt() for the shaders */
const LANE = `float laneAt(float d, float side) {
  return abs(fract((d + side * 0.35 + 1.1 * sin(side * 0.6)) / 5.2) - 0.5);
}`;

const float = (n: number) => n.toFixed(2);

export const LAND = `
#ifndef FRAGMENT
float cut(float edge, float x) { return step(edge, x); }
#endif

${LANE}

/* 0 outside [a, b] metres along the road, easing to 1 over e metres inside it */
float stretch(float d, float a, float b, float e) {
  return smoothstep(a, a + e, d) * (1.0 - smoothstep(b - e, b, d));
}

/* metres from the edge of the trodden ground; negative on road, plaza or camp */
float clearing(vec2 xz, float side) {
  float d = -xz.y;
  float bank = side < 0.0 ? 9.0 : 31.0;
  float half_ = 1.3 + 2.6 * stretch(d, 118.0, 158.0, 14.0)
    + (noise(vec2(d * 0.3, bank)) - 0.5) * 0.34
    /* bites where grass has won back the earth: noise on both axes, or the
       edge steps sideways and leaves square notches */
    - 0.3 * smoothstep(0.5, 0.95, noise(xz * 0.4 + bank));
  /* the road ends behind the camp */
  half_ = mix(half_, -1.0, smoothstep(306.0, 316.0, d));
  float camp = distance(xz, ${CAMP}) - 4.4 - (noise(xz * 0.8) - 0.5) * 1.3;
  return min(abs(side) - half_, camp);
}

/* sets the edge of the road: an earth band, bare meadow or a sod lip */
float verge(float d, float side) {
  return noise(vec2(d * 0.35, sign(side) * 7.0));
}

/* metres of sod overhanging the road here; most places have none */
float sodLip(vec2 xz, float side) {
  float k = smoothstep(0.62, 0.72, verge(-xz.y, side));
  /* scalloped: an even width reads as a ribbon drawn along the road */
  return 0.12 * smoothstep(0.3, 0.7, noise(xz * 2.3)) * k;
}
#define SOD mix(GRASS, GRASS_SHADE, 0.35)

/* where the grass stands in clumps, 0..1 */
float clumps(vec2 xz) {
  return smoothstep(0.52, 0.74, noise(xz * vec2(0.42, 0.7) + 2.0));
}

/* the paler heart of a clump: x in calm air, y where a gust has swept it.
   Painted on the ground, so the tufts over it only rag its rim */
vec2 patches(vec2 xz, float press) {
  float clump = clumps(xz);
  float swept = cut(0.56, press);
  float calm = cut(0.55, clump) * cut(0.5, noise(xz * vec2(0.5, 0.9) + 11.0));
  return vec2(calm * (1.0 - swept), cut(0.7, clump) * swept);
}

/* long dabs of paint lying along the contours, with bristled ends; 0..1 */
float dab(vec2 xz, float h, float seed) {
  vec2 p = vec2(xz.x * 0.96 + xz.y * 0.28, xz.y * 0.96 - xz.x * 0.28 + h * 0.9);
  return noise(p * vec2(0.085, 0.34) + seed)
    + (noise(p * vec2(0.33, 1.05) + seed * 3.1) - 0.5) * 0.24
    + (noise(p * vec2(2.6, 0.7) + seed) - 0.5) * 0.05;
}

float woods(vec2 xz) {
  float k = stretch(-xz.y - xz.x * 0.9, 164.0, 260.0, 18.0);
  if (k <= 0.0) return 0.0;
  return cut(0.5, k + (noise(xz * vec2(0.09, 0.16)) - 0.5) * 0.7);
}

/* a gust with a brushed edge: the grass is pressed over above 0.56 */
float brushed(vec2 xz, float g) {
  if (g <= 0.01) return g;
  return g + (noise(xz * vec2(0.35, 1.2)) - 0.5) * 0.3;
}

/* what the paint needs to know of a place, worked out once */
struct Lie { float h; float side; float facing; float wood; float valley; };

/* g is field(xz) */
Lie survey(vec2 xz, vec2 g) {
  vec3 n = normalize(vec3(g.x - field(xz + vec2(2.0, 0.0)).x, 2.0,
                          g.x - field(xz + vec2(0.0, 2.0)).x));
  /* how much more (or less) the slope faces the light than flat ground does */
  float facing = dot(n, uSun) - uSun.y;
  float wobble = (noise(xz * 0.07) - 0.5) * 12.0;
  float valley = step(316.0, -xz.y) + step(120.0, abs(xz.x) + wobble);
  return Lie(g.x, g.y, facing, woods(xz), min(valley, 1.0));
}

/* 1 on the blue-green paint under the flower drifts */
float bed(vec2 xz, float side) {
  float d = -xz.y;
  if (d < 37.0 || d > 78.0 || side > 4.0 || side < -18.0) return 0.0;
  float k = 9.0;
  ${BLUE_BEDS.filter((b) => b.wide > 1)
    .map(
      (b) =>
        `k = min(k, length(vec2(d - ${float(b.d)}, side - ${float(b.side)}) / vec2(${float(b.long * 0.75)}, ${float(b.wide * 0.75)})));`,
    )
    .join('\n  ')}
  if (k > 1.3) return 0.0;
  k += (noise(xz * vec2(0.9, 2.2)) - 0.5) * 0.5 + (noise(xz * vec2(3.5, 1.2)) - 0.5) * 0.16;
  return (1.0 - cut(1.0, k)) * (1.0 - cut(${float(LANE_EDGE)}, laneAt(d, side)));
}

/* the land beyond the camp: two flat tones and one broad edge, kept quiet so
   that whatever stands there reads */
vec3 valley(vec2 xz) {
  float edge = (noise(vec2(xz.x * 0.007, 0.5)) - 0.5) * 150.0;
  return mix(GRASS, mix(GRASS, GRASS_SHADE, 0.45), cut(470.0, -xz.y + edge));
}

/* the meadow's two tones at a point: in sunlight and in cast shadow;
   press is brushed(xz, gust(xz)) */
void meadow(vec2 xz, Lie at, float press, out vec3 lit, out vec3 shade) {
  if (at.valley > 0.5) {
    lit = valley(xz);
    shade = mix(lit, GRASS_SHADE, 0.6);
    return;
  }
  vec3 base = mix(GRASS, mix(GRASS, GRASS_SHADE, 0.55), at.wood);
  vec3 pale = mix(GRASS_LIT, GRASS, at.wood * 0.45);
  vec3 deep = mix(GRASS, GRASS_SHADE, mix(0.42, 0.92, at.wood));
  /* far off only the big shapes are kept: small dabs would turn to hatching */
  /* the change of scale falls on a haze step, which hides its seam */
  float near = 1.0 - cut(62.0, distance(xz, uEye.xz));
  float grain = mix(0.25, 1.0, near);
  float broad = dab(xz * 0.6 * grain, at.h * near, 3.0);
  lit = base;
  if (near > 0.0) lit = mix(base, deep, cut(0.67, dab(xz, at.h, 11.0) - at.facing * 0.5) * near);
  lit = mix(lit, mix(base, pale, 0.5), cut(0.57, broad + at.facing * 1.3));
  lit = mix(lit, pale, cut(0.68, broad + at.facing * 1.3));
  shade = mix(GRASS_SHADE, mix(GRASS_SHADE, INK, 0.16), at.wood);
  float flowers = bed(xz, at.side);
  if (flowers > 0.0) {
    vec3 under = mix(mix(GRASS_SHADE, GRASS, 0.45), FLOWER, 0.3);
    lit = mix(lit, under, flowers);
    shade = mix(shade, mix(under, INK, 0.22), flowers);
  }
  float flip = (mix(0.42, 0.3, uNight) - 0.18 * at.wood) * (1.0 - 0.6 * flowers);
  lit = mix(lit, mix(lit, GRASS_TIP, flip), cut(0.56, press));
  vec2 pale_ = patches(xz, press) * near;
  shade = mix(shade, mix(shade, lit, 0.3), pale_.x);
  shade = mix(shade, mix(shade, GRASS, 0.45), pale_.y);
  lit = mix(lit, mix(lit, GRASS_TIP, 0.16), pale_.x);
  lit = mix(lit, mix(lit, GRASS_TIP, mix(0.34, 0.14, uNight)), pale_.y);
}

#ifdef FRAGMENT
/* the warm rings the lamps and the fire throw on the ground */
vec3 glow(vec3 c, vec3 p) {
  return mix(c, LAMP * 0.9, lamplight(p) * 0.36 * uNight);
}
#endif
`;

/* two to four flat stones lying together near an edge of the road, here and
   there: x, z, radius, seed */
function stoneBeds() {
  const random = rng(5);
  const out: number[] = [];
  for (let d = -10; d < 290; d += 2.6)
    for (const flank of [-1, 1]) {
      const along = d + 0.8 + random();
      const side = flank * (0.8 + 0.3 * random());
      const many = 2 + Math.floor(random() * 3);
      /* none in the village square */
      if (random() > 0.2 || (along > 121 && along < 155)) continue;
      for (let k = 0; k < many; k++) {
        const [x, , z] = spot(
          along + (k - 1.2) * 0.19,
          side + (random() - 0.5) * 0.36,
        );
        const radius = (k ? 0.04 : 0.09) + 0.045 * random();
        out.push(x, z, radius, random());
      }
    }
  return new Float32Array(out);
}

/* an irregular nine-sided top over the same shape pushed away from the light,
   which shows as a thin crescent of shade: corner, layer, rim */
const CORNERS = 9;
function pebbleShape() {
  const out: number[] = [];
  for (const layer of [0, 1])
    for (let i = 0; i < CORNERS; i++)
      out.push(0, layer, 0, i, layer, 1, (i + 1) % CORNERS, layer, 1);
  return new Float32Array(out);
}

const STONE_VERT = `in vec4 at; // x, z, radius, seed
out vec3 wp; flat out float top;
void main() {
  float a = at.w * 6.3, turn = position.x * ${((Math.PI * 2) / CORNERS).toFixed(5)};
  float reach = (0.8 + 0.35 * hash(vec2(position.x, at.w * 40.0))) * position.z;
  float long_ = sqrt(1.0 + 0.7 * fract(at.w * 7.0));
  vec2 q = vec2(cos(turn), sin(turn)) * reach * vec2(long_, 1.0 / long_);
  float size = at.z * (1.0 - smoothstep(24.0, 34.0, distance(at.xy, uEye.xz)));
  vec2 xz = at.xy + mat2(cos(a), sin(a), -sin(a), cos(a)) * q * size;
  xz -= normalize(uSun.xz) * size * 0.18 * (1.0 - position.y);
  wp = vec3(xz.x, field(xz).x + 0.02 + 0.004 * position.y, xz.y);
  top = position.y;
  gl_Position = project(wp);
}`;

const STONE_FRAG = `in vec3 wp; flat in float top;
${LAND}
void main() {
  float sun = sunlit(wp) * cloudless(wp.xz);
  vec3 c = top > 0.5 ? mix(ROAD_SHADE, mix(ROAD, SUN_DISC, 0.3), sun)
    : mix(ROAD_SHADE, INK, 0.16);
  outColor = finish(glow(c, wp), wp);
}`;

const FRAG = `in vec3 wp;
${LAND}
/* patches of close-set paving in the village square, worn away at the rim;
   at is metres right of the road and along it */
float paving(vec2 at) {
  float k = length((at - vec2(-1.8, 129.6)) / vec2(1.5, 2.4));
  k = min(k, length((at - vec2(1.6, 133.8)) / vec2(1.8, 2.0)));
  k = min(k, length((at - vec2(-0.6, 141.0)) / vec2(2.2, 2.8)));
  k = min(k, length((at - vec2(2.3, 147.5)) / vec2(1.4, 2.2)));
  return min(k, length((at - vec2(-2.4, 149.0)) / vec2(1.2, 1.8)));
}
vec3 setts(vec3 c, vec2 at, float sun, float px) {
  if (at.y < 125.0 || at.y > 154.0 || paving(at) > 1.6) return c;
  const float size = 0.34;
  vec2 p = at / size * vec2(0.85, 1.0), i = floor(p);
  vec2 first = vec2(9.0), second = vec2(9.0), seed = i, mid = p;
  float f1 = 9.0, f2 = 9.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 n = i + vec2(x, y);
      vec2 s = n + 0.5 + (vec2(hash(n), hash(n + 17.0)) - 0.5) * 0.6;
      s.x += mod(n.y, 2.0) * 0.5 - 0.25;
      float dist = distance(p, s);
      if (dist < f1) { f2 = f1; second = first; f1 = dist; first = s; seed = n; mid = s; }
      else if (dist < f2) { f2 = dist; second = s; }
    }
  vec2 centre = mid * size / vec2(0.85, 1.0);
  if (paving(centre) + (hash(seed + 5.0) - 0.5) * 0.6 > 1.0) return c;
  /* metres to the border with the next stone */
  float edge = dot((first + second) * 0.5 - p, normalize(second - first)) * size;
  vec3 top = mix(ROAD, ROAD_SHADE, 0.14);
  top = mix(top, mix(ROAD, SUN_DISC, 0.2), step(0.6, hash(seed + 21.0)));
  top = mix(ROAD_SHADE, top, sun);
  vec3 joint = mix(ROAD_SHADE, ROAD_EDGE, sun);
  float stone_ = smoothstep(0.014 - px, 0.014 + px, edge);
  /* a joint thinner than a pixel would only shimmer */
  return mix(top, joint, (1.0 - stone_) * (1.0 - smoothstep(0.02, 0.06, px)));
}

void main() {
  vec2 xz = wp.xz;
  vec2 g = field(xz);
  float side = g.y;
  float d = -xz.y;
  Lie lie = survey(xz, g);
  /* cloud shadows turn to water-like bands over the far valley */
  float sun = sunlit(wp) * mix(cloudless(xz), 1.0, lie.valley);
  vec3 lit, shade;
  meadow(xz, lie, brushed(xz, gust(xz)), lit, shade);
  vec3 c = mix(shade, lit, sun);
  float px = length(fwidth(xz)) * 0.5;

  float out_ = clearing(xz, side);
  if (out_ < 0.6) {
    float along = abs(side);
    float lip = sodLip(xz, side);
    c = mix(c, mix(GRASS_SHADE, SOD, sun),
            (1.0 - cut(lip, out_)) * step(0.004, lip));

    vec3 earth = mix(ROAD_SHADE, ROAD, sun);
    vec3 dim = mix(ROAD_SHADE, ROAD_EDGE, sun);
    vec3 r = earth;
    vec3 patch_ = mix(earth, dim, 0.45);
    /* worn patches, long along the way of walking */
    float worn = noise(vec2(side * 1.6, d * 0.5))
      + (noise(vec2(side * 6.0, d * 0.9)) - 0.5) * 0.2;
    r = mix(r, patch_, cut(0.66, worn));
    /* and now and then a broad one clean across */
    float stage = floor(d / 8.0);
    if (hash(vec2(stage, 4.0)) < 0.65) {
      float mid = (stage + 0.35 + 0.3 * hash(vec2(stage, 8.0))) * 8.0;
      vec2 q = vec2(side / 2.4, (d - mid - side * 0.3) / (0.8 + 0.7 * hash(vec2(stage, 2.0))));
      float k = length(q) + (noise(xz * vec2(2.2, 1.1)) - 0.5) * 0.5;
      r = mix(r, mix(earth, dim, 0.7), 1.0 - cut(1.0, k));
    }
    float camp = distance(xz, ${CAMP});
    float rutted = step(3.0, camp);
    float rut = abs(along - 0.62 - (noise(vec2(d * 0.3, sign(side) + 5.0)) - 0.5) * 0.18);
    /* brush strokes of some five metres, each side breaking at its own places:
       set down blunt and ragged at the near end, lifted to a point at the far */
    float run = fract((d + 3.0 * noise(vec2(d * 0.11, sign(side) * 3.0 + 8.0))) / 8.5
      + (side < 0.0 ? 0.0 : 0.45));
    float ragged = 0.05 * (noise(xz * vec2(5.0, 1.5)) - 0.5);
    float stroke = smoothstep(0.32, 0.345, run + ragged)
      * (1.0 - smoothstep(0.84, 1.0, run));
    float width = (0.17 + 0.08 * noise(vec2(d * 1.1, side))) * stroke;
    if (stroke > 0.0) width += ragged;
    r = mix(r, mix(ROAD_SHADE, mix(ROAD, SUN_DISC, 0.22), sun),
            (1.0 - cut(width, rut)) * step(0.01, width) * rutted);
    float band = 0.22 * (1.0 - smoothstep(0.4, 0.6, verge(d, side))) * min(1.0, 0.4 + 1.2 * noise(xz * 3.1));
    r = mix(r, dim, (1.0 - cut(band, -out_)) * step(0.004, band));

    r = setts(r, vec2(side, d), sun, px);
    /* round the fire: ash, then a ring of darker earth */
    r = mix(r, dim, 1.0 - cut(1.5 + 0.4 * noise(xz * 2.0), camp));
    r = mix(r, mix(dim, INK, 0.35), 1.0 - cut(0.65 + 0.18 * noise(xz * 4.0), camp));
    c = mix(c, r, 1.0 - cut(0.0, out_));
  }
  outColor = finish(glow(c, wp), wp);
}`;

/** Lines from a to b, `step` apart. */
const lines = (marks: [to: number, step: number][], from: number) => {
  const out = [from];
  for (const [to, step] of marks)
    while (out[out.length - 1] < to - 1e-3)
      out.push(Math.min(out[out.length - 1] + step, to));
  return out;
};

/* a still mesh over the whole country, fine along the road: nothing swims */
function sheet() {
  const xs = lines(
    [
      [-130, 40],
      [-60, 7],
      [-24, 3],
      [24, 1.25],
      [60, 3],
      [130, 7],
      [450, 40],
    ],
    -450,
  );
  /* far behind the start too: the camera turns round at the opening */
  const ds = lines(
    [
      [-16, 4],
      [345, 1.25],
      [430, 5],
      [800, 30],
    ],
    -170,
  );
  const points = ds.flatMap((d) => xs.flatMap((x) => [x, 0, -d]));
  const index: number[] = [];
  const cols = xs.length;
  for (let r = 0; r < ds.length - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const i = r * cols + c;
      index.push(i, i + 1, i + cols, i + 1, i + cols + 1, i + cols);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(points), 3),
  );
  geometry.setIndex(index);
  return geometry;
}

function stones() {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(pebbleShape(), 3));
  const beds = stoneBeds();
  geometry.setAttribute('at', new InstancedBufferAttribute(beds, 4));
  geometry.instanceCount = beds.length / 4;
  return geometry;
}

export const ground: MakeLayer = () => {
  const land = new Mesh(
    sheet(),
    celMaterial({
      vertexShader: `out vec3 wp;
void main() {
  wp = vec3(position.x, field(position.xz).x, position.z);
  gl_Position = project(wp);
}`,
      fragmentShader: FRAG,
    }),
  );
  const pebbles = new Mesh(
    stones(),
    celMaterial({
      vertexShader: STONE_VERT,
      fragmentShader: STONE_FRAG,
      side: DoubleSide,
    }),
  );
  pebbles.renderOrder = 1;
  for (const mesh of [land, pebbles]) mesh.frustumCulled = false;
  return { object: new Group().add(land, pebbles) };
};
