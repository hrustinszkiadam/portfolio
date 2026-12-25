import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import atlas from '../assets/road/foliage.webp?url';
import { picture } from './assets';
import { celMaterial } from './cel';
import foliage from './foliage.json';
import type { MakeLayer } from './layer';
import { noise, rng, smooth } from './math';
import { FIELD, heightAt } from './route';

/*
 * The valley beside the start of the road, which is only seen while the camera
 * turns round: a lake with the light on it, orchards on the slope down to it,
 * a few houses on the far shore, a sail and a flight of birds.
 */

/** The camera layer of what keeps flying over a held picture. */
export const FLYING = 1;
const LEVEL = -4.5;
const BED = -8;

/* noise on every border, or the shore shows as ruled lines */
const wobble = (at: number, row: number, by: number) =>
  (noise(at, row) - 0.5) * by;

/** The ground's height once the valley is scooped out of it. */
function carved(height: number, x: number, z: number) {
  const k =
    Math.hypot((x - 76) / 52, (z - 34) / 64) +
    wobble(x * 0.05, z * 0.05, 0.6) +
    wobble(x * 0.14, z * 0.14, 0.14);
  /* clear of the road, of what grows along it, and a bank on the far side */
  const share =
    (1 - smooth(0.75, 1.45, k)) *
    smooth(9, 24, x + wobble(z * 0.09, 5, 9)) *
    smooth(-32, 0, z + wobble(x * 0.07, 3, 26)) *
    (1 - smooth(98, 122, x + wobble(z * 0.07, 9, 20)));
  return height + (Math.min(height, BED) - height) * share;
}

/** Scoops the valley out of route's field(), which every shader stands on. */
export function carve(data: Float32Array) {
  const { x, z, w, h } = FIELD;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 2;
      data[o] = carved(data[o], x + i + 0.5, z + j + 0.5);
    }
}

const ground = (x: number, z: number) => carved(heightAt(x, z), x, z);

/* bearing in degrees of the light lying on the water, seen from the start */
const GLINT = 108;
const HOUSES = [
  { x: 104, z: 6, turn: 0.3, roof: 0 },
  { x: 109, z: 17, turn: -0.2, roof: 1 },
  { x: 106, z: 45, turn: 0.15, roof: 1 },
  { x: 112, z: 57, turn: -0.35, roof: 0 },
];

const vec2 = ({ x, z }: { x: number; z: number }) =>
  `vec2(${x.toFixed(1)}, ${z.toFixed(1)})`;

const WATER_VERT = `out vec3 wp;
void main() {
  wp = position;
  gl_Position = project(wp);
}`;

const WATER_FRAG = `in vec3 wp;
const vec2 HOMES[${HOUSES.length}] = vec2[](${HOUSES.map(vec2).join(', ')});
float around(float a) { return mod(a + 180.0, 360.0) - 180.0; }
void main() {
  float depth = ${LEVEL.toFixed(2)} - field(wp.xz).x;
  if (depth < -0.3) discard;
  vec3 ray = wp - uEye;
  float far = length(ray.xz);
  vec2 way = ray.xz / far;
  float down = -ray.y / far;
  float bearing = degrees(atan(way.x, -way.y));
  /* strokes lie level on screen: long in bearing, even in height up the picture */
  vec2 q = vec2(bearing, 260.0 * down);
  float drift = uTime * 0.25;
  float ragged = (noise(q * vec2(0.22, 0.45) + vec2(drift * 0.3, 0.0)) - 0.5) * 0.05;

  /* the sky turned over: pale far off, deeper toward the near shore */
  vec3 c = mix(SKY_LOW, SKY_EDGE, 0.3);
  c = mix(c, mix(SKY_LOW, SKY_MID, 0.6), cut(0.135, down + ragged));
  c = mix(c, SKY_MID, cut(0.19, down + ragged));
  c = mix(c, mix(SKY_MID, SKY_TOP, 0.45), cut(0.27, down + ragged));
  c = mix(c, RIDGE_NEAR, 0.08);

  /* what stands on the far side, upside down */
  float bank = 0.0;
  for (int i = 0; i < 5; i++) {
    float on = 3.0 + float(i * i) * 2.6;
    float h = field(wp.xz + way * on).x + 2.2 * noise(vec2(bearing * 0.9, float(i)));
    bank = max(bank, step(${LEVEL.toFixed(2)} + on * down, h));
  }
  float broken = step(0.2, noise(q * vec2(0.16, 0.9) + vec2(-drift, 0.0)));
  c = mix(c, mix(RIDGE_NEAR, GRASS_SHADE, 0.45), bank * (0.55 + 0.25 * broken));

  /* the towers of cloud in it */
  float tower = max(1.0 - abs(around(bearing - 96.0)) / 11.0,
                    1.0 - abs(around(bearing - 128.0)) / 8.0);
  float cloud = cut(0.72, noise(q * vec2(0.14, 0.55) + vec2(drift * 0.5, 7.0)) * 0.75 + tower * 0.4);
  c = mix(c, mix(CLOUD_LIT, CLOUD_MID, 0.4), cloud * step(0.01, tower) * (1.0 - bank) * 0.7);

  /* wind lays darker patches on the water */
  float wind = gust(wp.xz) * cut(0.55, noise(q * vec2(0.4, 1.1) + vec2(drift, 3.0)));
  c = mix(c, mix(SKY_TOP, RIDGE_NEAR, 0.4), wind * 0.35);

  /* a few long pale lines of calm */
  float calm = cut(0.82, noise(q * vec2(0.09, 1.1) + vec2(drift * 0.4, 11.0)));
  c = mix(c, mix(SKY_EDGE, CLOUD_LIT, 0.5), calm * (1.0 - bank) * mix(0.5, 0.2, uNight));

  /* the light: a broad road of dashes, thick in its middle and breaking up */
  float off = abs(around(bearing - ${GLINT}.0)) / (5.0 + 22.0 * max(down - 0.06, 0.0));
  vec2 g = q * vec2(0.85, 0.95);
  g.x += 4.0 * noise(vec2(floor(g.y), 2.0)) + sin(uTime * 0.7 + floor(g.y) * 2.4) * 0.5;
  float dash = noise(vec2(g.x, floor(g.y) * 7.3 + drift));
  float line = 1.0 - cut(0.34, abs(fract(g.y) - 0.5));
  float spark = cut(0.36 + 0.42 * off, dash) * line * step(off, 1.6);
  float sheen = 1.0 - cut(1.0, off + ragged * 9.0);
  c = mix(c, SUN_DISC, sheen * 0.28 * (1.0 - bank));
  c = mix(c, mix(SUN_DISC, vec3(1.0), 0.4), spark * (1.0 - 0.6 * bank) * (1.0 - 0.35 * uNight));

  /* the windows over the water */
  float evening = smoothstep(0.3, 0.8, uNight);
  for (int i = 0; i < ${HOUSES.length}; i++) {
    vec2 to = HOMES[i] - uEye.xz;
    float away = abs(around(bearing - degrees(atan(to.x, -to.y))));
    float streak = (1.0 - cut(0.35, away + (noise(q * vec2(0.3, 1.3) + drift * 2.0) - 0.5) * 0.7))
      * step(far, length(to)) * cut(0.42, noise(vec2(float(i) * 9.0, q.y * 0.9 - drift * 3.0)))
      * smoothstep(length(to) * 0.55, length(to) * 0.9, far);
    c = mix(c, LAMP, streak * evening);
  }

  /* shallows, and a bright lip where the water meets the grass */
  c = mix(c, mix(c, mix(GRASS_LIT, SKY_EDGE, 0.5), 0.35), 1.0 - cut(1.1, depth + ragged * 8.0));
  c = mix(c, mix(SKY_EDGE, CLOUD_LIT, 0.5), (1.0 - cut(0.3, depth + ragged * 3.0)) * mix(0.9, 0.5, uNight));
  outColor = finish(c, wp);
}`;

/* sprites of the trees' atlas the valley uses */
const KINDS = ['tree', 'birch', 'pine-tall', 'bush'] as const;
const [W, H] = foliage.size;
const vec4 = (v: number[]) => `vec4(${v.map((n) => n.toFixed(6)).join(', ')})`;

const CARD_VERT = `in vec4 at;   // foot, meters tall
in vec2 look; // kind, chance
const vec4 RECT[4] = vec4[](${KINDS.map((k) => {
  const s = foliage.sprites[k];
  return vec4([s.x / W, s.y / H, s.w / W, s.h / H]);
}).join(', ')});
const vec4 SHAPE[4] = vec4[](${KINDS.map((k) => {
  const s = foliage.sprites[k];
  return vec4([s.w / s.h, s.ax / s.w, s.ay / s.h, 0]);
}).join(', ')});
out vec2 vUv; out vec3 wp; out float up; flat out vec2 vLook; flat out vec3 root;
void main() {
  int kind = int(look.x);
  vec4 rect = RECT[kind], shape = SHAPE[kind];
  vec2 to = normalize(uEye.xz - at.xz);
  vec3 right = vec3(to.y, 0.0, -to.x);
  float tall = at.w / shape.z;
  float high = (shape.z - 1.0 + position.y) * tall;
  float sway = uWind.z * 0.012 * at.w * sin(uTime * 1.7 + look.y * 6.3) * position.y * position.y;
  wp = at.xyz + right * (position.x - shape.y) * tall * shape.x + vec3(uWind.x * sway, high, uWind.y * sway);
  vUv = rect.xy + vec2(position.x, 1.0 - position.y) * rect.zw;
  up = high / at.w;
  vLook = look;
  root = at.xyz;
  gl_Position = project(wp);
}`;

const CARD_FRAG = `in vec2 vUv; in vec3 wp; in float up; flat in vec2 vLook; flat in vec3 root;
uniform sampler2D uAtlas;
void main() {
  vec4 s = texture(uAtlas, vUv);
  if (s.a < 0.5) discard;
  vec3 data = s.rgb / s.a;
  int kind = int(vLook.x);
  /* the lit side of the picture that faces the sun */
  vec2 sun = normalize(uSun.xz);
  vec2 to = normalize(uEye.xz - root.xz);
  float tone = mix(data.r, data.b, smoothstep(-0.3, 0.3, dot(sun, vec2(to.y, -to.x)))) * 3.0;
  tone = clamp(tone - (1.0 - cut(0.1, up)), 0.0, 3.0);

  vec3 c = mix(mix(mix(mix(GRASS_SHADE, INK, 0.35), GRASS_SHADE, cut(0.5, tone)),
    mix(GRASS_SHADE, GRASS_LIT, 0.66), cut(1.5, tone)),
    mix(GRASS_LIT, GRASS_TIP, 0.5), cut(2.5, tone));
  vec3 night = mix(vec3(1.0), vec3(0.3, 0.37, 0.6), uNight);
  float bark = cut(0.5, data.g * 3.0) * step(up, 0.45) * step(float(kind), 2.5);
  c = mix(c, (kind == 1 ? vec3(0.86, 0.84, 0.8) : vec3(0.36, 0.26, 0.21)) * night * (0.7 + 0.15 * tone), bark);
  c *= mix(vec3(0.92, 0.98, 1.06), vec3(1.08, 1.03, 0.9), vLook.y);
  /* the orchard is in blossom: clusters on the side the light finds */
  if (kind == 0 && vLook.y > 0.3) {
    vec2 grain = vec2(wp.x + wp.z, wp.y);
    float blossom = cut(0.6, noise(grain * 7.0 + vLook.y * 40.0))
      * cut(0.45, noise(grain * 1.7 + vLook.y * 9.0)) * cut(0.5, tone) * (1.0 - bark);
    c = mix(c, mix(CLOUD_LIT, vec3(1.0, 0.74, 0.8) * night, 0.45), blossom);
  }
  outColor = finish(c, wp);
}`;

/** Orchards in loose rows down the slope, and woods round the far shores. */
function planting() {
  const random = rng(31);
  const at: number[] = [];
  const look: number[] = [];
  const plant = (kind: number, x: number, z: number, tall: number) => {
    const y = ground(x, z);
    if (y < LEVEL + 0.25) return;
    at.push(x, y - 0.1, z, tall);
    look.push(kind, random());
  };
  for (const [row, x] of [15, 20, 25, 30].entries())
    for (let z = -8 + row * 1.7; z < 74; z += 4.6)
      if (random() > 0.12)
        plant(
          0,
          x + (random() - 0.5) * 1.4,
          z + (random() - 0.5),
          2.2 + random() * 0.8,
        );
  /* clumps: center, spread, how many, tallest, kinds */
  const woods: [number, number, number, number, number, number[]][] = [
    [112, -2, 9, 14, 8, [0, 1, 3]],
    [116, 30, 7, 14, 9, [1, 2, 0]],
    [110, 70, 11, 30, 10, [2, 2, 0]],
    [122, 14, 14, 34, 9, [2, 0, 1]],
    [120, 52, 12, 30, 8, [0, 1, 2]],
    [88, 92, 18, 34, 9, [2, 0, 3]],
    [46, 86, 12, 22, 6, [0, 1, 3]],
    [70, -16, 22, 26, 6, [0, 1, 3]],
    [34, -22, 9, 10, 5, [1, 3, 0]],
    [138, 34, 18, 26, 10, [2, 2, 1]],
    [128, -40, 20, 22, 9, [2, 0, 1]],
  ];
  for (const [x, z, spread, many, tall, kinds] of woods)
    for (let i = 0; i < many; i++) {
      const kind = kinds[Math.floor(random() * kinds.length)];
      plant(
        kind,
        x + (random() - 0.5) * spread,
        z + (random() - 0.5) * spread * 1.6,
        kind === 3 ? 1.4 + random() : tall * (0.55 + random() * 0.45),
      );
    }
  return { at: new Float32Array(at), look: new Float32Array(look) };
}

function cards(uAtlas: { value: unknown }) {
  const card = new PlaneGeometry(1, 1).translate(0.5, 0.5, 0);
  const { at, look } = planting();
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(card.index);
  geometry.setAttribute('position', card.getAttribute('position'));
  geometry.setAttribute('at', new InstancedBufferAttribute(at, 4));
  geometry.setAttribute('look', new InstancedBufferAttribute(look, 2));
  geometry.instanceCount = look.length / 2;
  return new Mesh(
    geometry,
    celMaterial({
      uniforms: { uAtlas },
      vertexShader: CARD_VERT,
      fragmentShader: CARD_FRAG,
      side: DoubleSide,
    }),
  );
}

/* colors of the houses and the boat; the fourth number marks a lit window */
const WALL = [0.97, 0.9, 0.76, 0];
const ROOFS = [
  [0.35, 0.49, 0.83, 0],
  [0.68, 0.34, 0.24, 0],
];
const WINDOW = [0.23, 0.25, 0.38, 1];
const HULL = [0.45, 0.29, 0.2, 0];
const SAIL = [1, 0.97, 0.9, 0];

/** One color over a shape; `floats` drifts it along the lake. */
function painted(shape: BufferGeometry, color: number[], floats = 0) {
  const geometry = shape.index ? shape.toNonIndexed() : shape;
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  const count = geometry.getAttribute('position').count;
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set(color, i * 4);
  geometry.setAttribute('color', new BufferAttribute(data, 4));
  geometry.setAttribute(
    'floats',
    new BufferAttribute(new Float32Array(count).fill(floats), 1),
  );
  return geometry;
}

function house({ x, z, turn, roof }: (typeof HOUSES)[number]) {
  const base = ground(x, z);
  const parts = [
    painted(new BoxGeometry(3.6, 2.8, 5.4).translate(0, 1.4, 0), WALL),
    painted(
      new ConeGeometry(1, 2.6, 4)
        .rotateY(Math.PI / 4)
        .scale(3.2, 1, 4.6)
        .translate(0, 4.1, 0),
      ROOFS[roof],
    ),
    ...[-1.7, 0, 1.7].map((along) =>
      painted(
        new BoxGeometry(0.1, 0.9, 0.7).translate(-1.82, 1.5, along),
        WINDOW,
      ),
    ),
  ];
  for (const part of parts) part.rotateY(turn).translate(x, base, z);
  return parts;
}

const sail = (from: number, to: number, high: number) =>
  new BufferGeometry().setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([0, 0.8, from, 0, 0.8, to, 0, high, from]),
      3,
    ),
  );

function boat() {
  const hull = new BoxGeometry(1.1, 0.55, 3.6).translate(0, 0.2, 0);
  const parts = [
    painted(hull, HULL, 1),
    painted(sail(-0.1, 2, 5), SAIL, 1),
    painted(sail(-0.3, -1.5, 3.9), SAIL, 1),
  ];
  for (const part of parts) part.rotateY(0.25).translate(56, LEVEL, 36);
  return parts;
}

const BUILT_VERT = `in vec4 color; in float floats;
out vec3 wp; flat out vec4 vColor;
void main() {
  wp = position;
  wp.z += floats * sin(uTime * 0.05) * 7.0;
  wp.y += floats * sin(uTime * 1.1) * 0.05;
  vColor = color;
  gl_Position = project(wp);
}`;

const BUILT_FRAG = `in vec3 wp; flat in vec4 vColor;
void main() {
  vec3 n = normalize(cross(dFdx(wp), dFdy(wp)));
  float sun = cut(0.1, dot(n, uSun));
  vec3 night = mix(vec3(1.0), vec3(0.3, 0.37, 0.6), uNight);
  vec3 c = vColor.rgb * night * mix(TINT_SHADE, TINT_LIT, sun);
  c = mix(c, LAMP * 1.1, vColor.a * smoothstep(0.2, 0.8, uNight));
  outColor = finish(c, wp);
}`;

const BIRDS = 13;
/* two swept wings: x along the wing (-1..1), y back */
const BIRD = [0, 0.12, -0.5, 0.06, -1, -0.3, 0, -0.14].concat([
  0, 0.12, 0, -0.14, 1, -0.3, 0.5, 0.06,
]);

const BIRD_VERT = `in vec4 seed;
out vec3 wp;
void main() {
  /* a loose skein that wheels slowly over the water */
  float turn = uFlight * 0.045 + 1.2;
  vec3 middle = vec3(58.0 + 9.0 * sin(turn), 14.5, 26.0 + 16.0 * cos(turn));
  vec3 at = middle + (seed.xyz - 0.5) * vec3(12.0, 7.0, 22.0);
  at.y += sin(uFlight * 0.8 + seed.w * 6.3) * 0.4;
  vec2 to = normalize(uEye.xz - at.xz);
  vec3 right = vec3(to.y, 0.0, -to.x);
  float beat = sin(uFlight * 5.0 + seed.w * 6.3) * (0.35 + 0.65 * step(0.0, sin(uFlight * 0.6 + seed.w * 9.0)));
  float size = (0.65 + 0.45 * seed.w) * (1.0 - step(0.5, uNight));
  wp = at + (right * position.x + vec3(0.0, position.y + abs(position.x) * (0.25 + 0.45 * beat), 0.0)) * size;
  gl_Position = project(wp);
}`;

const BIRD_FRAG = `in vec3 wp;
void main() {
  outColor = finish(mix(INK, SKY_MID, 0.2), wp);
}`;

function birds() {
  const geometry = new InstancedBufferGeometry();
  const points: number[] = [];
  for (let i = 0; i < BIRD.length; i += 2) points.push(BIRD[i], BIRD[i + 1], 0);
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(points), 3),
  );
  geometry.setIndex([0, 1, 3, 1, 2, 3, 4, 5, 7, 5, 6, 7]);
  const random = rng(77);
  geometry.setAttribute(
    'seed',
    new InstancedBufferAttribute(
      Float32Array.from({ length: BIRDS * 4 }, random),
      4,
    ),
  );
  geometry.instanceCount = BIRDS;
  return new Mesh(
    geometry,
    celMaterial({
      vertexShader: BIRD_VERT,
      fragmentShader: BIRD_FRAG,
      side: DoubleSide,
    }),
  );
}

export const panorama: MakeLayer = async () => {
  const water = new Mesh(
    new PlaneGeometry(124, 132).rotateX(-Math.PI / 2).translate(72, LEVEL, 32),
    celMaterial({ vertexShader: WATER_VERT, fragmentShader: WATER_FRAG }),
  );
  const built = new Mesh(
    mergeGeometries([...HOUSES.flatMap(house), ...boat()]),
    celMaterial({
      vertexShader: BUILT_VERT,
      fragmentShader: BUILT_FRAG,
      side: DoubleSide,
    }),
  );
  const meshes = [
    built,
    cards({ value: await picture(atlas) }),
    water,
    birds(),
  ];
  meshes[3].layers.set(FLYING);
  meshes.forEach((mesh, i) => {
    mesh.renderOrder = i;
    mesh.frustumCulled = false;
  });
  const object = new Group().add(...meshes);
  return {
    object,
    /* out of sight for good once he is on the road */
    update: ({ at }) => {
      object.visible = at < 0.9;
    },
  };
};
