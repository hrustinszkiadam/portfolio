import { DoubleSide, Mesh, PlaneGeometry } from 'three';
import atlas from '../assets/road/foliage.webp?url';
import { picture } from './assets';
import { casterMaterial, celMaterial } from './cel';
import foliage from './foliage.json';
import type { MakeLayer } from './layer';
import { TREES } from './layout';
import { rng, smooth } from './math';
import { spot } from './route';
import { stretchOf } from './stretch';

/*
 * Trees, bushes and rocks are upright cards that turn to the camera. The atlas
 * (blender/foliage.py) holds tones, not colours: two lightings, a material mask
 * and coverage, which the shader paints for the hour it is.
 */

const KINDS = [
  'pine-tall',
  'pine-short',
  'fir',
  'tree',
  'birch',
  'bush',
  'shrub',
  'rocks',
] as const;
/* the list runs conifers, broadleaves, bushes, rocks */
const BROADLEAF = KINDS.indexOf('tree');
const BIRCH = KINDS.indexOf('birch');
const BUSH = KINDS.indexOf('bush');
const ROCKS = KINDS.indexOf('rocks');

/* rows of the card, so that a crown can bend in the wind */
const ROWS = 4;

const [W, H] = foliage.size;
const SPRITES = KINDS.map((kind) => foliage.sprites[kind]);

const glsl = (values: number[][]) =>
  values
    .map((v) => `vec4(${v.map((n) => n.toFixed(6)).join(', ')})`)
    .join(',\n  ');

const VERTEX = `
in vec4 place; // foot, metres tall
in vec3 look;  // sprite, chance, depth in the wood
const vec4 RECT[${KINDS.length}] = vec4[](
  ${glsl(SPRITES.map((s) => [s.x / W, s.y / H, s.w / W, s.h / H]))});
/* width over height, the foot's place across and down, how far it gives to wind */
const vec4 SHAPE[${KINDS.length}] = vec4[](
  ${glsl(
    SPRITES.map((s, i) => [
      s.w / s.h,
      s.ax / s.w,
      s.ay / s.h,
      i === ROCKS ? 0 : i < BROADLEAF ? 0.8 : 1,
    ]),
  )});
out vec2 vUv;
out vec3 wp;
out float up;
flat out vec4 vLook; // and 1 where mirrored
flat out vec3 root;
flat out vec3 facing;
flat out float mist;
flat out float cloud;
void main() {
  int kind = int(look.x);
  vec4 rect = RECT[kind], shape = SHAPE[kind];
  vec3 foot = place.xyz;
  vec2 to = normalize(isOrthographic ? uSun.xz : uEye.xz - foot.xz);
  vec3 right = vec3(to.y, 0.0, -to.x);
  float tall = place.w / shape.z;
  float mirror = step(0.5, fract(look.y * 7.13));
  float high = (shape.z - 1.0 + position.y) * tall;
  float across = (position.x - shape.y) * tall * shape.x * (1.0 - 2.0 * mirror);
  float bend = max(high / place.w, 0.0);
  float sway = shape.w * uWind.z * place.w * bend * bend
    * (0.003 + 0.016 * gust(foot.xz))
    * sin(uTime * 1.7 + look.y * 6.28 + foot.x * 0.3);
  wp = foot + right * across + vec3(uWind.x * sway, high, uWind.y * sway);
  vUv = rect.xy + vec2(position.x, 1.0 - position.y) * rect.zw;
  up = high / place.w;
  vLook = vec4(look, mirror);
  facing = vec3(to.x, 0.0, to.y);
  root = foot;
  /* haze() for the whole tree at once, or its steps would slice the flat card */
  float d = distance(foot.xz, uEye.xz);
  mist = mix(0.0, 0.16, smoothstep(36.0, 40.0, d));
  mist = mix(mist, 0.34, smoothstep(60.0, 64.0, d));
  mist = mix(mist, 0.54, smoothstep(90.0, 94.0, d));
  mist = mix(mist, 0.74, smoothstep(126.0, 130.0, d));
  cloud = smoothstep(0.57, 0.67, fbm(foot.xz * 0.018 - uWind.xy * uTime * 0.012)) * (1.0 - uNight);
  gl_Position = fract(look.y * 13.7) < uQuality * 1.5 - 0.4 || place.w > 6.0
    ? project(wp)
    : vec4(0.0);
}`;

const HEADER = `in vec2 vUv;
in vec3 wp;
in float up;
flat in vec4 vLook;
flat in vec3 root;
flat in vec3 facing;
flat in float mist;
flat in float cloud;
uniform sampler2D uAtlas;`;

const PAINT = `${HEADER}
/* no smaller than a 32nd, where the pictures in the atlas would run together */
vec4 atlas(vec2 at, vec2 dx, vec2 dy) {
  const vec2 size = vec2(${W}, ${H});
  float shrunk = max(length(dx * size), length(dy * size));
  float most = min(1.0, 32.0 / max(shrunk, 1e-6));
  return textureGrad(uAtlas, at, dx * most, dy * most);
}

vec3 rgb(int hex) {
  return vec3(hex >> 16, (hex >> 8) & 255, hex & 255) / 255.0;
}
/* four tones with hard edges between them */
vec3 ramp(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
  return mix(mix(mix(a, b, cut(0.5, t)), c, cut(1.5, t)), d, cut(2.5, t));
}

void main() {
  vec2 dx = dFdx(vUv), dy = dFdy(vUv);
  vec4 s = atlas(vUv, dx, dy);
  float a = clamp((s.a - 0.5) / max(fwidth(s.a), 1e-4) + 0.5, 0.0, 1.0);
#ifdef ALPHA_TO_COVERAGE
  if (a < 0.02) discard;
#else
  if (a < 0.5) discard;
#endif
  vec3 data = s.rgb / max(s.a, 1e-3);
  int kind = int(vLook.x);

  /* the picture's two lightings: take the one on the side the sun is */
  vec2 sun = normalize(uSun.xz);
  vec3 right = vec3(facing.z, 0.0, -facing.x);
  vec2 lit = vLook.w > 0.5 ? data.bg : data.rg;
  float other = vLook.w > 0.5 ? data.r : data.b;
  float tone = mix(lit.x, other, smoothstep(-0.3, 0.3, dot(sun, right.xz))) * 3.0;
  /* against the light only the crown's rim still catches it */
  tone -= smoothstep(0.55, 0.95, -dot(sun, facing.xz)) * (1.0 - uNight) * 0.8;
  /* shade climbs the tree from the trunk under a leafy edge, so it never flips all at once */
  vec2 grain = vec2(wp.x + wp.z, wp.y);
  float ragged = noise(grain * 1.3) * 0.7 + noise(grain * 3.7) * 0.3 - 0.5;
  vec3 toSun = vec3(sun.x, 0.0, sun.y);
  float climb = max(wp.y - root.y + ragged * 2.6, 0.3);
  float thrown = (1.0 - cut(0.5, sunlit(root + vec3(0.0, climb, 0.0) + toSun * 1.2)))
    * (1.0 - smoothstep(30.0, 40.0, distance(root.xz, uEye.xz)));
  float wipe = 1.0 - cut(cloud * 1.5 - 0.25, up + ragged * 0.35);
  tone -= max(thrown, wipe) * 0.9;
  tone -= (1.0 - cut(kind >= ${BUSH} ? 0.14 : 0.07, up + ragged * 0.07));
  tone = clamp(tone, 0.0, 3.0);

  float chance = fract(vLook.y * 31.7);
  float conifer = kind < ${BROADLEAF} ? 1.0 : 0.0;
  float pale = kind == ${BIRCH} ? 1.0 : 0.0;
  float moonlit = smoothstep(0.55, 1.0, uNight);
  vec3 inky = mix(GRASS_SHADE, INK, 0.42);
  /* by day a crown's shade turns cooler, not browner */
  vec3 deep = mix(GRASS_SHADE * vec3(0.58, 0.74, 0.86), inky, smoothstep(0.0, 0.5, uNight));
  vec3 needle = mix(inky * vec3(0.8, 0.98, 1.14), HAZE, 0.12 * moonlit);
  vec3 leaf = ramp(
    mix(deep, needle, conifer),
    GRASS_SHADE * mix(vec3(0.98), vec3(0.83, 0.93, 1.03), conifer),
    mix(mix(GRASS_SHADE, GRASS_LIT, 0.66), mix(GRASS_SHADE, GRASS, 0.8), conifer),
    mix(mix(GRASS_LIT, GRASS_TIP, 0.55), mix(GRASS_LIT, GRASS_TIP, 0.15), conifer),
    tone
  );
  float above = cut(0.5, tone);
  leaf *= mix(vec3(1.0), mix(vec3(1.05, 1.04, 0.95), vec3(1.1, 1.08, 0.9), above), pale);
  leaf *= mix(vec3(1.0), mix(vec3(0.92, 0.98, 1.06), vec3(1.09, 1.03, 0.88), chance), above);

  /* bark and stone have their own colours, dimmed by night */
  vec3 night = mix(vec3(1.0), vec3(0.3, 0.37, 0.6), uNight);
  float m = lit.y * 3.0;
  vec3 c;
  float solid;
  if (kind == ${ROCKS}) {
    solid = cut(1.5, m);
    c = mix(leaf, ramp(rgb(0x565a73), rgb(0x7d818e), rgb(0xaaa694), rgb(0xd3c9ad), tone) * night, solid);
  } else {
    float bark = cut(0.5, m), birch = cut(1.5, m);
    vec3 brown = ramp(rgb(0x48362f), rgb(0x6d5140), rgb(0x99764f), rgb(0xc09a66), tone);
    vec3 white = ramp(rgb(0x55505f), rgb(0xa7a6bb), rgb(0xe4ddcf), rgb(0xfff6e2), tone);
    c = mix(leaf, mix(brown, white, birch) * night, bark);
    solid = bark;
  }
  c *= mix(mix(vec3(1.0), TINT_SHADE, 0.3), TINT_LIT, tone / 3.0);

  /* deep in the wood a tree is little more than its silhouette */
  vec3 gloom = mix(inky * vec3(0.86, 1.0, 1.16), GRASS_SHADE, cut(1.5, tone) * 0.55);
  /* and each rank further in stands in a little more mist */
  c = mix(c, mix(gloom, HAZE, vLook.z * 0.3), vLook.z);
  /* moonlight picks out the lit sides */
  float gleam = 0.13 + 0.07 * conifer * moonlit;
  c = mix(c, HAZE * 1.7, (cut(0.5, tone) * 0.07 + cut(1.5, tone) * gleam) * uNight * (1.0 - vLook.z));
  c = mix(c, LAMP * 0.85, lamplight(wp) * 0.22 * uNight);

  float near = 1.0 - smoothstep(22.0, 34.0, distance(wp.xz, uEye.xz));
  if (solid * near > 0.0) {
    /* ink round the trunks and stones close by */
    vec2 ex = dx * 1.4 * uRatio, ey = dy * 1.4 * uRatio;
    float inside = min(
      min(atlas(vUv + ex, dx, dy).a, atlas(vUv - ex, dx, dy).a),
      min(atlas(vUv + ey, dx, dy).a, atlas(vUv - ey, dx, dy).a));
    c = mix(c, INK, (1.0 - cut(0.5, inside)) * solid * near * 0.85);
  }
  /* only the peeled facets need the true position */
  bool peeled = uPeek > 0.0 && gl_FragCoord.x > uPeek;
  if (peeled) outColor = vec4(finish(c, wp).rgb, a);
  else outColor = vec4(mix(c, HAZE, mist), a);
}`;

const CUT_OUT = `${HEADER}
void main() {
  if (texture(uAtlas, vUv).a < 0.5) discard;
}`;

/** Sorted along the road before the dice are thrown, so near ones are drawn first. */
function planted() {
  const chance = rng(4);
  return TREES.toSorted((a, b) => a.d - b.d).map(({ kind, d, side, tall }) => {
    const sprite = KINDS.indexOf(kind);
    const wood = d > 176 && d < 254 ? smooth(13, 27, Math.abs(side)) : 0;
    return { d, data: [...spot(d, side), tall, sprite, chance(), wood] };
  });
}

export const trees: MakeLayer = async (renderer) => {
  /* its corners at 0 and 1; the shader does the rest */
  const card = new PlaneGeometry(1, 1, 1, ROWS).translate(0.5, 0.5, 0);
  const { geometry, show } = stretchOf(card, planted(), { place: 4, look: 3 });
  const paint = celMaterial({
    uniforms: { uAtlas: { value: await picture(atlas) } },
    vertexShader: VERTEX,
    fragmentShader: PAINT,
    side: DoubleSide,
    alphaToCoverage: renderer.capabilities.samples > 0,
  });

  const mesh = new Mesh(geometry, paint);
  mesh.customDepthMaterial = casterMaterial(paint, CUT_OUT);
  mesh.castShadow = true;
  /* the shader places the cards, so three cannot tell what is in view */
  mesh.frustumCulled = false;

  let walked = 0;
  mesh.onBeforeShadow = () => show(walked - 30, walked + 70);
  mesh.onBeforeRender = () => show(walked - 20, walked + 420);
  return {
    object: mesh,
    update: ({ d }) => {
      walked = d;
    },
  };
};
