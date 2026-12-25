import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Vector3,
} from 'three';
import { celMaterial } from './cel';
import { BLUE_BEDS, LAND, LANE_EDGE, laneAt } from './ground';
import type { MakeLayer } from './layer';
import { rng } from './math';
import { roadX, spot } from './route';
import { stretchOf } from './stretch';

/*
 * Tufts and flowers. Tufts wrap round the camera in two boxes (a dense near one,
 * a sparse wide one) anchored to the world, and shrink away at their borders.
 * Flowers stand where they were sown, stored by distance along the road.
 */

/* one tuft of three blades: x across, y up (1 at the middle blade's tip) */
const TUFT = [
  [-0.2, 0],
  [-0.62, 0.66],
  [-0.13, 0.34],
  [0.07, 1],
  [0.12, 0.36],
  [0.56, 0.58],
  [0.2, 0],
];
const TUFT_INDEX = [0, 2, 1, 0, 6, 2, 2, 4, 3, 2, 6, 4, 4, 6, 5];

const BOXES = [
  /* squares, so they can turn with the camera: width, nearest metres ahead of
     the eye, tufts, blade size */
  { width: 29, lead: -3, count: 25000, size: 1 },
  { width: 70, lead: -3, count: 10500, size: 1.5 },
];

/* evenly spread and shuffled, so any first part of them is evenly spread too */
function scatter(count: number, seed: number) {
  const random = rng(seed);
  const side = Math.ceil(Math.sqrt(count));
  const cells = Array.from({ length: side * side }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  const out = new Float32Array(count * 4);
  for (let i = 0; i < count; i++)
    out.set(
      [
        ((cells[i] % side) + random()) / side,
        (Math.floor(cells[i] / side) + random()) / side,
        random(),
        random(),
      ],
      i * 4,
    );
  return out;
}

function tufts(box: (typeof BOXES)[number], seed: number) {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(TUFT_INDEX);
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(TUFT.flatMap((p) => [...p, 0])), 3),
  );
  geometry.setAttribute(
    'seed',
    new InstancedBufferAttribute(scatter(box.count, seed), 4),
  );
  return geometry;
}

const BLADE_VERT = `in vec4 seed;
uniform vec3 uBox;   // width, lead, blade size
out vec3 wp;
flat out vec3 vLit; flat out vec3 vShade; flat out vec4 vFoot; // w: in the sun
flat out float vLone; // no ground is seen behind its tip
${LAND}
void main() {
  float size = uBox.x;
  /* the way the camera looks, on the ground */
  vec2 fwd = normalize(vec2(uViewProj[0][3], uViewProj[2][3]));
  vec2 mid = uEye.xz + fwd * (uBox.y + size * 0.5);
  vec2 lo = mid - size * 0.5;
  vec2 xz = lo + mod(seed.xy * size - lo, size);
  float ahead = dot(xz - uEye.xz, fwd);
  vec2 inside = size * 0.5 - abs(xz - mid);
  float fade = smoothstep(0.0, 5.0, min(inside.x, inside.y));
  /* the cheap tests first: most of the cost is below */
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (fade <= 0.0) return;
  vec2 g = field(xz);
  vec3 foot = vec3(xz.x, g.x - 0.03, xz.y);
  vec4 clip = uViewProj * vec4(foot, 1.0);
  if (clip.w < -1.0 || abs(clip.x) > abs(clip.w) * 1.2 + 2.0) return;
  float bare = clearing(xz, g.y);
  if (bare < -0.02) return;
  Lie lie = survey(xz, g);

  /* most of the field is a short nap; here and there stands a clump */
  float clump = clumps(xz);
  float tall = 0.07 + 0.07 * seed.z + clump * (0.14 + 0.16 * seed.w);
  float crest = g.x - 0.5 * (field(xz - vec2(0, 7)).x + field(xz + vec2(0, 7)).x);
  tall *= 1.0 + smoothstep(0.25, 1.1, crest) * 0.8;
  float g_ = gust(xz);
  float press = brushed(xz, g_);
  float rim = smoothstep(0.55, 1.0, abs(clip.x / max(clip.w, 1.0)));
  float grown = 1.0 + rim * (1.0 - smoothstep(9.0, 18.0, ahead)) * (0.15 + 0.6 * clump);
  /* tall dark tufts at the frame's edge read as shards */
  vec2 pale_ = patches(xz, press);
  tall *= max(pale_.x, pale_.y) > 0.5 ? grown : min(grown, 1.15);
  tall *= mix(0.72, 1.0, smoothstep(0.1, 2.2, bare));
  tall *= mix(1.0, 0.8, lie.wood);
  tall *= 0.7 + 0.7 * fract(seed.w * 13.7);
  float wide = (0.17 + 0.14 * seed.w + 0.08 * clump) * uBox.z;
  wide *= 0.7 + 0.6 * fract(seed.z * 11.3);
  /* close to the eye a blade is large on screen: keep it fine */
  wide *= mix(0.65, 1.0, smoothstep(6.0, 16.0, ahead));
  /* here and there a longer clump hangs over the edge of the road */
  float over = bare < 0.35 ? step(0.62, noise(xz * 1.7 + 5.0)) : 0.0;
  if (over > 0.5) tall = 0.18 + 0.12 * fract(seed.w * 3.9);
  else if (bare < 0.25) wide *= 0.65;
  /* the sod lip is grassed with its own tone */
  bool sod = bare < sodLip(xz, g.y);
  if (sod) tall = max(tall, 0.14 + 0.08 * seed.z);
  /* pressed flat, the short ones do not stick out over the edge of the gust */
  if (press > 0.56 && clump <= 0.7) tall *= 0.6;
  meadow(xz, lie, press, vLit, vShade);
  tall *= fade * mix(1.0, uBox.z, 0.5);
  wide *= fade;

  /* near the eye a dark tuft standing up against paler paint reads as a shard
     of glass: it is left out */
  vec3 seen = foot;
  bool lone = distance(xz, uEye.xz) >= 9.0;
  if (!lone) {
    float reach = (uEye.y - foot.y) / max(uEye.y - foot.y - tall, 0.3);
    seen.xz = uEye.xz + (xz - uEye.xz) * reach;
    vec3 behind, behindShade;
    meadow(seen.xz, lie, press, behind, behindShade);
    if (dot(behind - vLit, vec3(1.0)) > 0.04) return;
  }
  if (sod) { vLit = SOD; vShade = GRASS_SHADE; }
  /* lit from the foot: a low sun would slice every leaning blade into bars */
  vec3 root = foot + vec3(0.0, 0.09, 0.0);
  float sun = sunlit(root);
  /* likewise a cast shadow: a tuft is only shaded if the ground seen behind its
     tip is shaded too */
  if (!lone && sun < 0.5 && sunlit(vec3(seen.x, root.y, seen.z)) > 0.5) return;

  vec2 face = normalize(uEye.xz - xz);
  vec2 across = vec2(face.y, -face.x);
  float flip = seed.z > 0.5 ? 1.0 : -1.0;
  float curl = fract(seed.w * 5.3) > 0.5 ? 1.0 : -1.0;
  vec3 v = foot;
  v.xz += across * (position.x * flip + curl * 0.18 * position.y * position.y) * wide;
  v.y += position.y * tall;

  float sway = sin(uTime * 2.3 + seed.z * 6.3 + xz.x * 0.7) * 0.12 * uWind.z;
  float lean = (seed.w - 0.5) * 0.5 + sway + g_ * 1.3;
  vec2 bend = uWind.xy * lean;
  bend.x -= over * sign(g.y) * 0.8;
  vec2 from = xz - uMage.xz;
  float near = 1.0 - smoothstep(0.25, 0.95, length(from));
  bend += normalize(from + 1e-4) * near * 2.2;
  float k = position.y * position.y * tall;
  v.xz += bend * k;
  v.y -= min(dot(bend, bend) * 0.22, 0.55) * k;

  vFoot = vec4(foot, sun);
  vLone = lone ? 1.0 : 0.0;
  wp = v;
  gl_Position = project(v);
}`;

const BLADE_FRAG = `in vec3 wp;
flat in vec3 vLit; flat in vec3 vShade; flat in vec4 vFoot; flat in float vLone;
${LAND}
void main() {
  float sun = vFoot.w;
  /* a cast shadow on the ground runs on over the tufts in front of it, or it
     shows through their gaps as dark slivers */
  if (vLone < 0.5 && sun > 0.5) {
    float reach = (uEye.y - vFoot.y) / max(uEye.y - wp.y, 0.3);
    vec2 past = uEye.xz + (wp.xz - uEye.xz) * reach;
    sun = sunlit(vec3(past.x, field(past).x + 0.06, past.y));
  }
  sun *= cloudless(vFoot.xz);
  outColor = finish(glow(mix(vShade, vLit, sun), vFoot.xyz), wp);
}`;

/* kinds of flower: which colour of the palette */
const BLUE = 0;
const WHITE = 1;
const GOLD = 2;

type Drift = {
  d: number;
  side: number;
  /* half length along the road and half width, in metres */
  long: number;
  wide: number;
  count: number;
  kind: number;
};

const DRIFTS: Drift[] = [
  /* the opening crest */
  { d: 4, side: -4.5, long: 6, wide: 2.5, count: 90, kind: BLUE },
  { d: 9, side: 4, long: 4, wide: 2, count: 40, kind: WHITE },
  { d: 18, side: -6, long: 7, wide: 3, count: 70, kind: WHITE },
  { d: 24, side: 5.5, long: 6, wide: 2.5, count: 60, kind: BLUE },
  /* the blue field left of the road, round the lone tree, and its verges */
  ...BLUE_BEDS.map((bed) => ({ ...bed, kind: BLUE })),
  { d: 49, side: -3.2, long: 6, wide: 1.4, count: 50, kind: WHITE },
  { d: 52, side: 4.6, long: 4, wide: 2, count: 60, kind: WHITE },
  { d: 44, side: 3.4, long: 3, wide: 1.2, count: 26, kind: GOLD },
  { d: 64, side: 6, long: 6, wide: 3, count: 90, kind: BLUE },
  { d: 80, side: -5, long: 6, wide: 3, count: 80, kind: WHITE },
  { d: 98, side: 5, long: 7, wide: 3, count: 80, kind: GOLD },
  { d: 112, side: -5, long: 6, wide: 2.5, count: 60, kind: BLUE },
  /* the village keeps a few by the verges */
  { d: 128, side: 6, long: 3, wide: 1.2, count: 34, kind: GOLD },
  { d: 141, side: -5.8, long: 4, wide: 1.2, count: 40, kind: WHITE },
  { d: 151, side: 5, long: 4, wide: 1.5, count: 36, kind: BLUE },
  /* white ones under the pines */
  { d: 184, side: -4, long: 5, wide: 2, count: 60, kind: WHITE },
  { d: 199, side: 4.5, long: 6, wide: 2.5, count: 80, kind: WHITE },
  { d: 210, side: -3.6, long: 5, wide: 1.8, count: 70, kind: WHITE },
  { d: 222, side: 4, long: 6, wide: 2, count: 60, kind: WHITE },
  { d: 240, side: -5, long: 7, wide: 3, count: 70, kind: WHITE },
  /* the climb and the camp */
  { d: 264, side: -5, long: 7, wide: 3, count: 80, kind: GOLD },
  { d: 278, side: 5, long: 6, wide: 3, count: 80, kind: BLUE },
  { d: 291, side: -7.5, long: 5, wide: 2.5, count: 46, kind: BLUE },
  { d: 302, side: -6, long: 5, wide: 2.5, count: 30, kind: WHITE },
];

/** x, y, z, kind + a random fraction */
function sow() {
  const random = rng(19);
  const gauss = () => (random() + random() + random()) / 1.5 - 1;
  const all: number[][] = [];
  const put = (d: number, side: number, kind: number) => {
    /* none on the road, the plaza or the camp */
    const clear = d > 122 && d < 154 ? 4.4 : 1.75;
    if (Math.abs(side) < clear) return;
    const inField = d > 37 && d < 78 && side > -18 && side < 4;
    if (kind === BLUE && inField && laneAt(d, side) > LANE_EDGE) return;
    const [x, y, z] = spot(d, side);
    if (Math.hypot(x - roadX(296) - 0.6, z + 296) < 5.6) return;
    all.push([x, y, z, kind + random() * 0.999]);
  };
  for (const { d, side, long, wide, count, kind } of DRIFTS) {
    /* a drift is a few knots and the strays between them */
    const knots = Array.from({ length: Math.ceil(count / 22) }, () => [
      gauss() * long,
      gauss() * wide,
    ]);
    for (let i = 0; i < count; i++) {
      const knot = knots[i % knots.length];
      const stray = i % 5 === 0;
      put(
        d + (stray ? gauss() * long * 1.3 : knot[0] + gauss() * 0.9),
        side + (stray ? gauss() * wide * 1.3 : knot[1] + gauss() * 0.55),
        kind,
      );
    }
  }
  /* and the odd one everywhere else, in threes */
  for (let d = -6; d < 310; d += 1.6) {
    const side = (2 + random() * 9) * (random() < 0.5 ? -1 : 1);
    const kind = d > 170 && d < 250 ? WHITE : Math.floor(random() * 2.4);
    for (let i = 0; i < 3; i++) put(d + gauss(), side + gauss(), kind);
  }
  /* behind the start, seen while the camera turns; sown last so that nothing
     ahead moves */
  for (let d = -30; d < -6; d += 1.2) {
    const side = (2 + random() * 9) * (random() < 0.5 ? -1 : 1);
    const kind = Math.floor(random() * 2.4);
    for (let i = 0; i < 5; i++) put(d + gauss(), side + gauss(), kind);
  }
  return all;
}

const onFace = (turn: number, r: number, eye = 0) => [
  Math.sin(turn) * r,
  Math.cos(turn) * r,
  eye,
];

/* five broad petals round a small eye: x, y on the flower's face, z: 1 in the eye */
function bloom() {
  const out: number[] = [];
  const fifth = (Math.PI * 2) / 5;
  for (let i = 0; i < 5; i++) {
    const a = i * fifth;
    const rim = [
      onFace(a - fifth * 0.46, 0.62),
      onFace(a - fifth * 0.24, 1),
      onFace(a + fifth * 0.24, 1),
      onFace(a + fifth * 0.46, 0.62),
    ];
    for (let j = 0; j < 3; j++) out.push(0, 0, 0, ...rim[j], ...rim[j + 1]);
  }
  for (let i = 0; i < 5; i++)
    out.push(
      0,
      0,
      1,
      ...onFace(i * fifth, 0.3, 1),
      ...onFace((i + 1) * fifth, 0.3, 1),
    );
  /* the stalk, below the face */
  out.push(-0.12, 0, 2, 0.12, 0, 2, 0, -1, 2);
  return new Float32Array(out);
}

const FLOWER_VERT = `in vec4 at; // foot, kind and chance
out vec3 wp; flat out vec4 vFoot; flat out float part; flat out vec2 vLook; // tone, close
${LAND}
void main() {
  if (fract(at.w * 29.7) >= uQuality) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float kind = floor(at.w), r = fract(at.w);
  vec3 foot = at.xyz;
  vec3 to = uEye - foot;
  float far = length(to);
  float size = mix(0.035, 0.095, fract(r * 3.17))
    * (1.0 + smoothstep(12.0, 45.0, far) * 0.7) * (1.0 - smoothstep(52.0, 68.0, far));
  /* 0: deep and low, 1: plain, 2: pale and on top */
  float t = fract(r * 5.31);
  float tone = t < 0.25 ? 0.0 : t < 0.8 ? 1.0 : 2.0;
  float tall = 0.085 + 0.06 * tone + 0.07 * fract(r * 7.7);
  float g = gust(foot.xz);
  float sway = sin(uTime * 2.3 + r * 6.3 + foot.x * 0.7) * 0.03 * uWind.z + g * 0.13;
  vec3 head = foot + vec3(uWind.x * sway, tall - g * 0.04, uWind.y * sway);
  vec2 from = foot.xz - uMage.xz;
  head.xz += normalize(from + 1e-4) * (1.0 - smoothstep(0.25, 0.95, length(from))) * 0.3;

  vec2 face = normalize(to.xz);
  vec3 right = vec3(face.y, 0.0, -face.x);
  /* tipped half up, half toward whoever looks */
  float tip = 0.55 + 0.35 * fract(r * 13.1);
  vec3 top = vec3(-face.x * cos(tip), sin(tip), -face.y * cos(tip));
  float turn = r * 6.3;
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy;
  /* a third are seen from the side */
  if (fract(r * 9.7) < 0.33) q.y *= 0.4 + 0.2 * fract(r * 17.3);
  /* far off the heads run together into flat dabs */
  float merged = smoothstep(22.0, 30.0, far);
  q *= mix(vec2(1.0), vec2(1.8, 0.72), merged);
  if (position.z > 1.5) {
    wp = head + right * position.x * size * (1.0 - merged) + vec3(0.0, position.y * tall, 0.0);
  } else {
    wp = head + right * q.x * size + top * q.y * size;
    if (position.z > 0.5) wp += normalize(to) * 0.008;
  }
  vFoot = vec4(foot, kind);
  vLook = vec2(tone, step(far, 14.0));
  part = position.z;
  gl_Position = project(wp);
}`;

const FLOWER_FRAG = `in vec3 wp; flat in vec4 vFoot; flat in float part; flat in vec2 vLook;
${LAND}
void main() {
  vec3 root = vFoot.xyz + vec3(0.0, 0.06, 0.0);
  float sun = sunlit(root) * cloudless(vFoot.xz);
  vec3 white = mix(CLOUD_LIT, SUN_DISC, uNight * 0.55);
  vec3 blue = vLook.x < 0.5 ? mix(FLOWER, INK, 0.18)
    : vLook.x < 1.5 ? FLOWER : mix(FLOWER, CLOUD_LIT, 0.28);
  vec3 c = vFoot.w < 0.5 ? blue : vFoot.w < 1.5 ? white : LAMP;
  vec3 eye = vFoot.w > 1.5 ? mix(LAMP, INK, 0.35) : vFoot.w > 0.5 ? LAMP : white;
  if (part > 0.5 && vLook.y > 0.5) c = eye;
  /* shade keeps the colour, only dimmer and cooler */
  c *= mix(mix(TINT_SHADE, vec3(1.0), 0.25), vec3(1.0), sun);
  if (part > 1.5) c = mix(GRASS_SHADE, GRASS, sun);
  outColor = finish(glow(c, root), wp);
}`;

function flowers() {
  const shape = new BufferGeometry().setAttribute(
    'position',
    new BufferAttribute(bloom(), 3),
  );
  const items = sow().map((data) => ({ d: -data[2], data }));
  return stretchOf(shape, items, { at: 4 });
}

export const grass: MakeLayer = () => {
  const boxes = BOXES.map((box, i) => {
    const geometry = tufts(box, 71 + i);
    const uBox = new Vector3(box.width, box.lead, box.size);
    const paint = celMaterial({
      uniforms: { uBox: { value: uBox } },
      vertexShader: BLADE_VERT,
      fragmentShader: BLADE_FRAG,
      side: DoubleSide,
    });
    return { geometry, count: box.count, mesh: new Mesh(geometry, paint) };
  });
  const { geometry, show } = flowers();
  const petals = new Mesh(
    geometry,
    celMaterial({
      vertexShader: FLOWER_VERT,
      fragmentShader: FLOWER_FRAG,
      side: DoubleSide,
    }),
  );

  const meshes = [...boxes.map(({ mesh }) => mesh), petals];
  meshes.forEach((mesh, i) => {
    mesh.renderOrder = i;
    mesh.frustumCulled = false;
  });

  const forward = new Vector3();
  return {
    object: new Group().add(...meshes),
    update: ({ camera, quality }) => {
      for (const box of boxes)
        box.geometry.instanceCount = Math.round(box.count * quality);
      /* how much of the camera's heading runs on along the road, -1..1 */
      camera.getWorldDirection(forward);
      const onward = -forward.z / Math.hypot(forward.x, forward.z);
      const beside = 40 * (1 - Math.abs(onward)) + 4;
      const eye = -camera.position.z;
      show(
        eye + 70 * Math.min(onward, 0) - beside,
        eye + 70 * Math.max(onward, 0) + beside,
      );
    },
  };
};
