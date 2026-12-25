import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Group,
  type IUniform,
  MathUtils,
  Matrix4,
  Mesh,
  type PerspectiveCamera,
  type ShaderMaterial,
  type Texture,
  Vector3,
  Vector4,
} from 'three';
import clouds from '../assets/clouds.webp?url';
import castleDay from '../assets/props/citadel-day.webp?url';
import castleNight from '../assets/props/citadel-night.webp?url';
import { DRAGON } from '../components/dragon';
import { picture } from './assets';
import { backcloth } from './backcloth';
import { celMaterial } from './cel';
import type { Frame, MakeLayer } from './layer';

/*
 * Everything behind the land, painted on one triangle at the far plane, after the
 * solid things. It is laid out in bearing and elevation (degrees) all the way
 * round, so nothing swims when the camera moves; the sun and moon are the
 * exception, measured on screen so they stay round.
 * The cumulus come from an atlas baked by scripts/clouds.mjs, the dragon from
 * the hero's own outline.
 */

/* width of one atlas cell and the outline distance stored either side, in texels */
const CELL = 896;
const SPREAD = 8;

/** An angle in degrees the short way round, -180..180. */
const turn = (angle: number) =>
  MathUtils.euclideanModulo(angle + 180, 360) - 180;

/* the box of dragon units the wing textures cover */
const BOX = { x: -68, y: -54, w: 126, h: 76 };

/* bearing, base elevation, width, atlas cell (from 8 up mirrored): painted in this
   order, and drifting on round the circle */
const CUMULUS = [
  [-92, -1, 30, 0],
  [-64, -1, 34, 4],
  [-40, -1.5, 25, 1],
  [-20, -0.5, 26, 0],
  [-4, -1.5, 17, 5],
  [13, -0.5, 27, 2],
  [33, -2, 21, 11],
  [52, -1, 31, 4],
  [80, -1, 30, 9],
  /* behind the opening view; the tallest stand off its right shoulder */
  [98, -1.5, 45, 0],
  [124, -1, 38, 9],
  [150, -1, 26, 4],
  [176, -1.5, 31, 5],
  [-154, -0.5, 27, 2],
  [-126, -1.5, 33, 11],
  [112, 19, 10, 13],
  [-140, 17, 8, 10],
  [-27, 15.5, 9, 5],
  [-10, 23, 7, 10],
];

/** The body in red, the near wing in green, the far wing in blue. */
function dragonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const draw = canvas.getContext('2d')!;
  draw.fillStyle = '#000';
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.scale(canvas.width / BOX.w, canvas.height / BOX.h);
  draw.translate(-BOX.x, -BOX.y);
  draw.globalCompositeOperation = 'lighter';
  const parts = [
    ['#f00', DRAGON.body],
    ['#f00', DRAGON.legs],
    ['#0f0', DRAGON.nearWing],
    ['#00f', DRAGON.farWing],
  ];
  for (const [color, outline] of parts) {
    draw.fillStyle = color;
    // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- a canvas, not an array
    draw.fill(new Path2D(outline));
  }
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
}

/* where the citadel stands and how large, shared with its reflection; needs
   noise() and uAt */
export const CITADEL = `
const float CASTLE_ASPECT = 1140.0 / 1078.0;
float castleAt() { return uPicture.y > uPicture.x ? 0.5 : 5.0; }
float castleTall() { return mix(6.5, 17.2, smoothstep(1.0, 4.0, uAt)); }
float castleFoot(float tall) { return 2.35 - tall * 0.07; }
/* the ridge under it, low on the left where the causeway crosses the valley */
float cragTop(float b) {
  float k = castleTall() / 17.2;
  float db = (b - castleAt()) / k;
  float top = mix(1.6, 2.6, smoothstep(-6.5, -4.0, db))
    - max(-db - 10.0, 0.0) * 0.45 - max(db - 9.0, 0.0) * 0.4;
  return top + (noise(vec2(b * 0.75, 4.0)) - 0.5) * 1.1
    + (noise(vec2(b * 2.6, 11.0)) - 0.5) * 0.3;
}
`;

const VERTEX = `
out vec3 ray;
#ifdef LAID
uniform mat4 uFromView;
uniform mat4 uToView;
out vec3 onFrom;
out vec3 onTo;
vec3 onCloth(mat4 view) {
  vec4 p = view * vec4(ray, 0.0);
  return vec3((p.xy + p.w) * 0.5, p.w);
}
#endif
void main() {
  gl_Position = vec4(position.xy, 1.0, 1.0);
  vec4 a = inverse(uViewProj) * vec4(position.xy, 0.0, 1.0);
  ray = a.xyz / a.w - uEye;
#ifdef LAID
  onFrom = onCloth(uFromView);
  onTo = onCloth(uToView);
#endif
}`;

const PAINT = `
in vec3 ray;
#ifdef LAID
in vec3 onFrom;
in vec3 onTo;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float uShare;
#endif
uniform sampler2D uClouds;
uniform sampler2D uCastleDay;
uniform sampler2D uCastleNight;
uniform sampler2D uDragon;
uniform float uDark;
uniform float uStars;

/* degrees covered by one pixel */
float px;
float over(float sd) { return clamp(sd / px + 0.5, 0.0, 1.0); }
/* bearing of the light on clouds and far land; it turns while the forest hides them */
float skyAt;
/* where it turns from and to while the theme changes */
float dayAt;
float nightAt;
float sunAt;
float moonAt;
/* degrees per pixel at the middle of the frame, where discs are measured */
float flatPx;
/* straight lines between random points: angular where noise() is round */
float lin(float x) {
  float i = floor(x);
  return mix(hash(vec2(i, 3.7)), hash(vec2(i + 1.0, 3.7)), x - i);
}
/* signed shortest way round, -180..180 */
float turn(float angle) { return mod(angle + 180.0, 360.0) - 180.0; }
/* how much of the other side of the circle shows through, half of it at the back */
float seam(float b) { return 0.5 * smoothstep(150.0, 180.0, abs(b)); }
/* a shape along the horizon, made to meet itself behind the opening view */
#define CLOSED(f, b) (seam(b) > 0.0 ? mix(f(b), f((b) - sign(b) * 360.0), seam(b)) : f(b))
#define CLOSED_AT(f, b, i) (seam(b) > 0.0 ? mix(f(b, i), f((b) - sign(b) * 360.0, i), seam(b)) : f(b, i))
float segment(vec2 p, vec2 a, vec2 b) {
  vec2 q = p - a, s = b - a;
  return length(q - s * clamp(dot(q, s) / dot(s, s), 0.0, 1.0));
}

${CITADEL}

float toward(float light, float bearing) {
  return sin(radians(light - bearing)) < 0.0 ? -1.0 : 1.0;
}
/* a lit face cannot turn with the light: it fades from its day to its night side */
#define BY_LIGHT(face, at) mix( \
  uDark < 1.0 ? face(toward(dayAt, at)) : vec3(0.0), \
  uDark > 0.0 ? face(toward(nightAt, at)) : vec3(0.0), uDark)
/* degrees from a point of the sky as the screen sees it, so discs stay round */
vec2 onScreen(float bearing, float up) {
  float b = radians(bearing), e = radians(up);
  vec4 q = uViewProj * vec4(sin(b) * cos(e), sin(e), -cos(b) * cos(e), 0.0);
  if (q.w <= 0.0) return vec2(1e3);
  return (gl_FragCoord.xy - (q.xy / q.w * 0.5 + 0.5) * uScreen.xy) * flatPx;
}
float disc(float sd) { return clamp(sd / flatPx + 0.5, 0.0, 1.0); }

/* the cumulus in view. x: bearing, y: base elevation, z: width, w: atlas cell,
   from 8 up mirrored */
uniform vec4 uCumulus[${CUMULUS.length}];
uniform int uHowMany;

vec3 cumulus(vec3 c, float b, float e) {
  vec3 shade = mix(CLOUD_SHADE, SKY_LOW, 0.35 * uDark);
  for (int i = 0; i < uHowMany; i++) {
    vec4 q = uCumulus[i];
    vec2 local = vec2(turn(b - q.x) / q.z + 0.5, (e - q.y) / (q.z * 0.5));
    if (any(greaterThan(abs(local - 0.5), vec2(0.498)))) continue;
    float flip = q.w >= 8.0 ? -1.0 : 1.0;
    float shape = mod(q.w, 8.0);
    local.x = 0.5 + (local.x - 0.5) * flip;
    vec2 cell = vec2(mod(shape, 2.0), floor(shape / 2.0));
    float lod = max(log2(${CELL}.0 * px / q.z) - 1.0, 0.0);
    /* four taps a pixel: the light steps sharply from dab to dab */
    vec2 tap = vec2(flip, 2.0) * px / q.z;
    float side = clamp(sin(radians(skyAt - q.x)) * 2.5, -1.0, 1.0) * flip * 0.66;
    float a = 0.0;
    vec3 sum = vec3(0.0);
    for (int j = 0; j < 4; j++) {
      vec2 o = local + tap * (vec2(j & 1, j >> 1) * 0.5 - 0.25);
      vec4 t = textureLod(uClouds, (cell + o) / vec2(2.0, 3.0), lod);
      float in_ = clamp((t.b - 0.5) * ${SPREAD * 4}.0 * q.z / (${CELL}.0 * px) + 0.5, 0.0, 1.0);
      float l = side * (t.r * 2.0 - 1.0) + t.g * 2.0 - 1.0;
      vec3 tone = mix(shade, CLOUD_MID, smoothstep(0.414, 0.426, l));
      sum += mix(tone, CLOUD_LIT, smoothstep(0.714, 0.726, l)) * in_;
      a += in_;
    }
    if (a <= 0.0) continue;
    vec3 tone = sum / a;
    a *= 0.25;
    c = mix(c, tone, a);
  }
  return c;
}

/* the dusk haze, shared by the bank and the mist on the peaks */
vec3 veil() {
  return mix(mix(SKY_LOW, SKY_EDGE, 0.35), RIDGE_FAR, 0.3);
}
float scallopRaw(float b) {
  return pow(abs(sin(b * 0.7 + 2.5 * noise(vec2(b * 0.2, 9.0)))), 0.8);
}
float scallop(float b) { return CLOSED(scallopRaw, b); }
float swell(float b) { return noise(vec2(b * 0.16, 3.0)); }

/* the flat bank of haze the clouds stand in, scalloped along its top */
vec3 bank(vec3 c, float b, float e) {
  float top = 1.3 + 0.9 * CLOSED(swell, b) + 0.15 * scallop(b);
  return mix(c, veil(), over(top - e));
}

/* coverage of the thin high clouds: level below, humped above, combed ends */
float wisps(float b, float e) {
  /* x: bearing, y: elevation, z: half length, w: thickness */
  const vec4 W[8] = vec4[](
    vec4(-24.0, 12.0, 11.0, 0.62), vec4(19.0, 16.0, 13.0, 0.7),
    vec4(-6.0, 23.0, 9.0, 0.5), vec4(44.0, 12.0, 10.0, 0.55),
    vec4(86.0, 19.0, 12.0, 0.6), vec4(143.0, 13.0, 11.0, 0.62),
    vec4(-158.0, 17.0, 13.0, 0.7), vec4(-88.0, 13.0, 10.0, 0.55));
  /* x: along, as a share of the half length, y: below, z: length */
  const vec3 STRAND[3] = vec3[](
    vec3(0.0, 0.0, 1.0), vec3(0.62, -0.75, 0.66), vec3(-0.5, -1.35, 0.45));
  float a = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 q = W[i];
    float across = turn(b - q.x - uTime * 0.07);
    if (abs(across) > q.z * 1.6 || abs(e - q.y + 0.4) > 1.8) continue;
    for (int j = 0; j < (i < 2 ? 3 : 2); j++) {
      vec3 s = STRAND[j];
      float x = (across - s.x * q.z) / (q.z * s.z);
      if (abs(x) >= 1.0) continue;
      float thick = (1.0 - x * x) * (0.4 + 0.6 * noise(vec2(across * 0.8, float(i * 3 + j))))
        * q.w * (0.4 + 0.6 * s.z);
      float low = e - q.y - s.y;
      a = max(a, over(min(low, thick - low)));
    }
  }
  return a;
}

vec3 stars(vec3 c, float b, float e, float clear) {
  if (uStars <= 0.0 || e < 1.0 || clear <= 0.0) return c;
  vec2 g = vec2(b, e) / 2.3;
  vec2 id = floor(g);
  float h = hash(id + 17.0);
  if (h > 0.55) return c;
  vec2 at = (vec2(hash(id + 3.1), hash(id + 9.7)) * 0.6 + 0.2 - fract(g)) * 2.3;
  float big = step(h, 0.035);
  float twinkle = 0.75 + 0.25 * sin(uTime * (0.6 + h * 3.0) + h * 40.0);
  float r = max(px * 1.1, 0.04 + 0.05 * hash(id + 5.0));
  float sd = r - length(at);
  if (big > 0.0) {
    float s = 0.34 * twinkle;
    /* four points with hollow sides */
    float star = pow(sqrt(abs(at.x) / s) + sqrt(abs(at.y) / s), 2.0);
    sd = max((1.0 - star) * s * 0.3, px * 1.6 - length(at));
    twinkle = 1.0;
  }
  /* at dusk only high up, clear of the orange; by night almost to the horizon */
  float fade = smoothstep(mix(12.0, 1.0, uDark), mix(20.0, 9.0, uDark), e);
  return mix(c, mix(SUN_DISC, SKY_EDGE, hash(id) * 0.5), over(sd) * uStars * twinkle * fade * clear);
}

vec3 sun(vec3 c, vec2 d) {
  float show = smoothstep(3.0, 3.1, uAt) * (1.0 - smoothstep(0.0, 0.5, uDark));
  if (show <= 0.0) return c;
  float dusk = smoothstep(3.0, 4.0, uAt);
  float r = length(d);
  c = mix(c, mix(c, SUN_DISC, 0.13), disc(2.65 - r) * dusk * show);
  c = mix(c, mix(c, SUN_DISC, 0.42), disc(0.07 - abs(r - 3.55)) * dusk * show);
  return mix(c, SUN_DISC, disc(1.9 - r) * show);
}

vec3 moon(vec3 c, vec2 d) {
  if (uDark <= 0.0) return c;
  float r = length(d);
  float up = smoothstep(0.5, 1.0, uDark);
  float face = disc(1.7 - r);
  float lit = face * (1.0 - disc(1.5 - length(d - vec2(-0.85, 0.35))));
  c = mix(c, mix(c, SUN_DISC, 0.07), disc(3.6 - r) * up);
  c = mix(c, mix(c, SUN_DISC, 0.16), face * up);
  float crater = max(disc(0.2 - length(d - vec2(0.95, -0.55))),
                     max(disc(0.13 - length(d - vec2(1.25, 0.3))),
                         disc(0.11 - length(d - vec2(0.45, -1.15)))));
  return mix(c, mix(SUN_DISC, SKY_EDGE, crater * 0.45), lit * up);
}

vec3 shootingStar(vec3 c, float b, float e) {
  float show = smoothstep(3.6, 4.0, uAt) * uDark;
  float t = mod(uTime + 8.0, 13.0) / 0.9;
  if (show <= 0.0 || t > 1.0) return c;
  vec2 from = vec2(13.0, 18.0), along = vec2(-15.0, -6.5);
  vec2 head = from + along * t;
  vec2 tail = from + along * max(t - 0.35, 0.0);
  vec2 p = vec2(b, e), s = head - tail;
  float k = clamp(dot(p - tail, s) / max(dot(s, s), 1e-3), 0.0, 1.0);
  float sd = k * max(px * 1.4, 0.09) * (1.0 - t * t) - segment(p, tail, head);
  return mix(c, SUN_DISC, over(sd) * show);
}

vec3 birds(vec3 c, float b, float e) {
  float day = 1.0 - uDark;
  float lead = mod(-9.0 + uTime * 0.28 + 70.0, 140.0) - 70.0;
  if (day <= 0.0 || abs(b - lead) > 9.0 || abs(e - 10.5) > 4.0) return c;
  const vec3 B[5] = vec3[](
    vec3(0.0, 0.0, 0.62), vec3(-2.1, 0.8, 0.48), vec3(-3.6, -0.2, 0.4),
    vec3(1.9, 1.3, 0.36), vec3(-5.8, 1.1, 0.33));
  for (int i = 0; i < 5; i++) {
    float s = B[i].z;
    float beat = sin(uTime * 2.6 + float(i) * 1.9);
    /* mostly gliding, a few beats now and then */
    beat = 0.45 + beat * 0.5 * smoothstep(0.2, 0.7, sin(uTime * 0.5 + float(i)));
    vec2 p = vec2(b - lead, e - 10.5) - B[i].xy;
    p.x = abs(p.x);
    vec2 elbow = vec2(0.5, 0.34 * beat) * s;
    float d = min(segment(p, vec2(0.0), elbow),
                  segment(p, elbow, vec2(1.0, 0.34 * beat - 0.16) * s));
    float w = max(px * 0.8, s * 0.09) * (1.0 - 0.6 * clamp(p.x / s, 0.0, 1.0));
    c = mix(c, mix(INK, SKY_MID, 0.35), over(w - d) * day);
  }
  return c;
}

/* crosses far off once every minute and a half, the first time after 25 s */
vec3 dragon(vec3 c, float b, float e) {
  float t = mod(uTime - 25.0, 90.0) / 45.0;
  if (uTime < 25.0 || t > 1.0) return c;
  /* it fades in from the distance, and is out of sight while the theme turns it round */
  float show = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.94, 1.0, t))
    * smoothstep(0.0, 0.3, abs(uDark - 0.5));
  /* by night it keeps right of the moon, and flies slower to stay in the frame */
  float along = mix(-46.0 + 92.0 * t, 2.0 + 40.0 * t, step(0.5, uDark));
  vec2 at = vec2(along, 16.0 + sin(t * 9.0) * 0.6);
  /* dragon units, y down, as the outline was drawn: 116 of them to 2.4 degrees */
  float grown = mix(1.0, mix(0.45, 1.0, smoothstep(0.0, 0.25, t)), step(0.5, uDark));
  float unit = 116.0 / (2.4 * grown);
  vec2 p = vec2(-6.0, -6.0) + vec2(b - at.x, at.y - e) * unit;
  if (p.x < -66.0 || p.x > 56.0 || p.y < -52.0 || p.y > 20.0) return c;
  /* mostly glides; three beats, then rest */
  float cycle = fract(uTime / 7.0);
  float beat = cycle < 0.36 ? 0.325 + 0.675 * cos(cycle / 0.12 * 6.2832) : 1.0;
  beat = beat < 0.0 ? min(beat, -0.1) : max(beat, 0.1);
  vec2 box = vec2(${BOX.x}.0, ${BOX.y}.0), size = vec2(${BOX.w}.0, ${BOX.h}.0);
  vec2 wing = vec2(p.x, -4.0 + (p.y + 4.0) / beat);
  float lod = log2(max(px * unit * 512.0 / size.x, 1.0));
  float body = textureLod(uDragon, (p - box) / size, lod).r;
  vec2 wings = textureLod(uDragon, (wing - box) / size, lod).gb;
  if (wing.y < box.y || wing.y > box.y + size.y) wings = vec2(0.0);
  vec3 tone = mix(mix(RIDGE_FAR, INK, 0.55), mix(SKY_MID, INK, 0.65), uDark);
  c = mix(c, mix(tone, SKY_MID, 0.3), smoothstep(0.25, 0.75, wings.y) * show);
  return mix(c, tone, smoothstep(0.25, 0.75, max(body, wings.x)) * show);
}

float mistTop;
/* a cone's face to the light, the one away from it, and a ragged cap of snow */
vec3 coneFace(float b, float e, float at, float high, float id, float toSun) {
  /* always slanted, down and away from the light */
  float spine = at - toSun * (high - e) * (0.2 + 0.4 * hash(vec2(id, 8.0)))
    + (lin(e * 1.9 + id * 7.0) - 0.5) * 1.3;
  float sunward = over((b - spine) * toSun);
  vec3 rock = mix(RIDGE_FAR, SKY_MID, 0.15);
  vec3 tone = mix(rock, mix(rock, CLOUD_LIT, 0.3), sunward);
  float tooth = abs(fract(b * 0.62 + lin(b * 1.3) * 0.5 + id * 0.3) - 0.5) * 2.0;
  /* the cap ends in uneven tongues, the longest running down the spine */
  float line = high * 0.86 - 0.7 - tooth * (0.1 + 1.0 * lin(b * 0.55 + 9.0))
    - max(1.0 - abs(b - spine) / 0.9, 0.0) * 0.7;
  float snow = over(e - line) * step(3.6, high);
  tone = mix(tone, mix(mix(CLOUD_SHADE, rock, 0.45), mix(CLOUD_LIT, RIDGE_FAR, 0.1), sunward), snow);
  return mix(tone, mix(tone, veil(), 0.3), over(mistTop - e));
}
vec3 cone(vec3 c, float b, float e, float at, float high, float slope, float id, float jag) {
  float a = over(high - abs(b - at) * slope + jag - e);
  if (a <= 0.0) return c;
#define CONE(toSun) coneFace(b, e, at, high, id, toSun)
  return mix(c, BY_LIGHT(CONE, at), a);
}

vec3 summit(vec3 c, float b, float e, float id, float jag) {
  float at = (id + 0.2 + 0.6 * hash(vec2(id, 1.0))) * 11.0;
  float high = 3.0 + 5.0 * hash(vec2(id, 2.0)) - 0.5 * hash(vec2(id, 9.0));
  /* a saddle, so the castle stands against the sky */
  high *= 1.0 - 0.42 * exp(-pow((at - castleAt()) / 12.0, 2.0));
  float slope = 0.56 + 0.36 * hash(vec2(id, 5.0));
  /* measured from the summit's own side of the circle */
  b = at + turn(b - at);
  c = cone(c, b, e, at, high, slope, id, jag);
  if (high >= 4.5) return c;
  /* a low summit alone is a bare triangle, so it gets a shoulder */
  float side = hash(vec2(id, 6.0)) < 0.5 ? -1.0 : 1.0;
  return cone(c, b, e, at + side * 2.5, high * 0.82, slope, id + 0.5, jag);
}

float jagged(float b) {
  return (lin(b * 0.9) - 0.5) * 0.55 + (lin(b * 2.7 + 4.0) - 0.5) * 0.22;
}
float mistWave(float b) { return 0.5 * sin(b * 0.21); }
/* the far range: neighbors overlap, painted back to front */
vec3 peaks(vec3 c, float b, float e) {
  if (e > 9.5) return c;
  float jag = CLOSED(jagged, b);
  mistTop = 0.9 + CLOSED(mistWave, b) + 0.15 * scallop(b);
  /* 33 summits close the circle */
  vec3 ids = mod(floor(b / 11.0) + vec3(15.0, 16.0, 17.0), 33.0) - 16.0;
  vec3 near = vec3(hash(vec2(ids.x, 9.0)), hash(vec2(ids.y, 9.0)), hash(vec2(ids.z, 9.0)));
  if (near.x > near.y) { near.xy = near.yx; ids.xy = ids.yx; }
  if (near.y > near.z) { near.yz = near.zy; ids.yz = ids.zy; }
  if (near.x > near.y) { near.xy = near.yx; ids.xy = ids.yx; }
  for (int k = 0; k < 3; k++) c = summit(c, b, e, ids[k], jag);
  return c;
}

float wood(float b, int layer) {
  b += float(layer) * 31.0;
  float patchy = smoothstep(0.5, 0.62, noise(vec2(b * 0.21, 5.0)));
  float x = b * 1.9 + 0.7 * noise(vec2(b * 1.3, 2.0));
  float crown = sqrt(max(1.0 - abs(fract(x) - 0.5) * 2.0, 0.0));
  return (0.35 + crown * (0.3 + 0.6 * hash(vec2(floor(x), 4.0)))) * patchy;
}
float shelf(float b) {
  return 1.0 - smoothstep(9.0, 14.0, abs(b - castleAt()));
}
float slopes(float b, int layer) {
  if (layer == 0) return mix(0.2 + 2.6 * noise(vec2(b * 0.085, 1.0)), 0.3, shelf(b));
  if (layer == 1) return -1.5 + 2.4 * noise(vec2(b * 0.11, 8.0)) - shelf(b) * 0.5;
  if (layer == 2) return -3.6 + 1.6 * noise(vec2(b * 0.09, 15.0));
  return -5.6 + 1.5 * noise(vec2(b * 0.07, 23.0));
}
float hills(float b, int layer) {
  b = turn(b);
  return CLOSED_AT(slopes, b, layer);
}
float footWave(float b, int layer) { return 0.3 * sin(b * 0.33 + float(layer) * 2.0); }

/* the rock the castle stands on: a row of lit and shaded faces */
vec3 cragFace(float db, float e, float toSun) {
  vec3 shade = mix(RIDGE_FAR, RIDGE_NEAR, 0.6);
  /* faces of uneven width, each slanting its own way down the rock */
  float x = (db - toSun * (2.6 - e) * 0.7) * 0.34 + 0.2 * sin(db * 1.3)
    + (lin(e * 2.6 + db * 0.4) - 0.5) * 0.14;
  float id = floor(x);
  float split = 0.3 + 0.5 * hash(vec2(id, 4.0))
    + (2.6 - e) * (hash(vec2(id, 7.0)) - 0.5) * 0.7 + (lin(e * 2.2 + id) - 0.5) * 0.2;
  float sunward = over((fract(x) - split) * toSun * 2.9);
  float cleft = over(0.08 - abs(fract(x) - split + toSun * 0.2) - (e - 1.2) * 0.04);
  vec3 tone = mix(shade, mix(RIDGE_FAR, SKY_EDGE, 0.22), sunward);
  return mix(tone, mix(shade, INK, 0.18), cleft);
}
/* the ridge, and a few trees */
vec3 crag(vec3 c, float b, float e) {
  if (e > 3.6) return c;
  float db = b - castleAt();
  float a = over(cragTop(b) - e);
#define CRAG(toSun) cragFace(db, e, toSun)
  if (a > 0.0) c = mix(c, BY_LIGHT(CRAG, castleAt()), a);
  /* x: offset from the castle, y: crown radius */
  const vec2 TREES[7] = vec2[](
    vec2(-10.6, 0.4), vec2(-9.8, 0.56), vec2(-5.3, 0.3), vec2(-4.6, 0.42),
    vec2(8.4, 0.34), vec2(9.2, 0.55), vec2(10.1, 0.38));
  float grown = mix(0.6, 1.0, smoothstep(0.0, 4.0, uAt));
  float k = castleTall() / 17.2;
  float crowns = -1.0;
  for (int i = 0; i < 7; i++) {
    float r = TREES[i].y * grown;
    vec2 p = vec2(db - TREES[i].x * k, (e - cragTop(castleAt() + TREES[i].x * k) + 0.15 - r * 0.6) * 0.82);
    crowns = max(crowns, r - length(p) + (lin(b * 5.0 + e * 4.0) - 0.5) * 0.1);
  }
  vec3 shade = mix(RIDGE_FAR, RIDGE_NEAR, 0.6);
  return mix(c, mix(shade, RIDGE_NEAR, 0.6), over(crowns));
}

vec3 ridge(vec3 c, float b, float e, int layer) {
  if (e > 5.0) return c;
  float teeth = layer == 0 ? 0.4 * (1.0 - shelf(b)) : layer == 1 ? 0.55 : 0.3;
  float ground = hills(b, layer);
  float top = ground + CLOSED_AT(wood, b, layer) * teeth;
  float a = over(top - e);
  if (a <= 0.0) return c;
  vec3 land = mix(GRASS, HAZE, 0.78);
  vec3 tone = layer == 0 ? mix(RIDGE_FAR, RIDGE_NEAR, 0.45)
            : layer == 1 ? mix(RIDGE_NEAR, HAZE, 0.2)
            : layer == 2 ? mix(RIDGE_NEAR, HAZE, 0.52)
                         : mix(GRASS, HAZE, 0.62);
  float crown = over(e - ground);
  vec3 trees = mix(tone, mix(RIDGE_NEAR, INK, 0.25), 0.22);
  /* bare slopes turned to the light are one flat step brighter; none right under
     or right opposite it, where the lit side changes */
  float slope = over(e - hills(b + toward(skyAt, b) * 1.8, layer))
    * smoothstep(0.0, 0.1, abs(sin(radians(b - skyAt))));
  tone = mix(tone, mix(tone, mix(GRASS_LIT, CLOUD_LIT, 0.35), 0.2), slope);
  tone = mix(tone, trees, crown);
  float foot = ground - 1.4 + CLOSED_AT(footWave, b, layer);
  tone = mix(tone, mix(tone, layer > 1 ? land : HAZE, 0.5), over(foot - e));
  return mix(c, tone, a);
}

vec3 castle(vec3 c, float b, float e) {
  float near = smoothstep(1.0, 4.0, uAt);
  float tall = castleTall();
  vec2 uv = vec2((b - castleAt()) / (tall * CASTLE_ASPECT) + 0.5, 1.0 - (e - castleFoot(tall)) / tall);
  if (any(greaterThan(abs(uv - 0.5), vec2(0.5)))) return c;
  float lod = log2(max(1078.0 * px / tall, 1.0));
  vec4 day = textureLod(uCastleDay, uv, lod);
  /* sampled like the day one, so a theme fade never shows two silhouettes */
  vec4 night = textureLod(uCastleNight, uv, lod);
  vec4 paint = mix(day, night, uDark);
  if (paint.a <= 0.01) return c;
  vec3 tone = paint.rgb / paint.a;
  tone *= mix(TINT_LIT, vec3(1.0), uDark);
  tone = mix(tone, RIDGE_FAR, mix(0.32, 0.1, near));
  /* its foot takes the ridge's color, so it grows out of the rock */
  float seam = cragTop(b) + tall * 0.05 + (lin(b * 1.7) - 0.5) * 0.9;
  tone = mix(tone, mix(RIDGE_FAR, RIDGE_NEAR, 0.45), 0.55 * over(seam - e));
  /* its windows light up as the day ends */
  vec3 lamp = night.rgb / max(night.a, 0.01);
  float window = smoothstep(0.82, 0.9, lamp.r) * (1.0 - smoothstep(0.55, 0.65, lamp.b));
  float evening = max(uDark, smoothstep(2.6, 3.8, uAt));
  tone = mix(tone, LAMP * 1.12, window * evening);
  return mix(c, tone, paint.a);
}

float shore(float b) { return noise(vec2(b * 0.1, 2.0)); }

/* windows of far villages down in the valley */
vec3 hearths(vec3 c, float b, float e) {
  float on = max(uDark, smoothstep(3.4, 4.0, uAt) * 0.8);
  if (on <= 0.0 || e > -1.8 || e < -6.5) return c;
  vec2 g = vec2(b, e) / vec2(0.55, 0.4);
  vec2 id = floor(g);
  float town = step(0.62, noise(vec2(id.x * 0.11, id.y * 0.23)));
  if (hash(id + 2.0) > 0.22 * town) return c;
  vec2 jitter = vec2(hash(id + 5.0), hash(id + 8.0)) * 0.6 + 0.2;
  float sd = max(px, 0.07) - length((fract(g) - jitter) * vec2(0.55, 0.4));
  return mix(c, LAMP, over(sd) * on);
}

#ifdef LAID
/* the sky from its cloths, and over it what flies */
void main() {
  vec3 c = mix(textureProj(uFrom, onFrom), textureProj(uTo, onTo), uShare).rgb;
  vec3 r = normalize(ray);
  float e = degrees(asin(r.y));
  px = max(fwidth(e), 1e-3);
  if (e > 5.0) {
    float b = degrees(atan(r.x, -r.z));
    c = shootingStar(c, b, e);
    c = birds(c, b, e);
    c = dragon(c, b, e);
  }
  if (uPeek > 0.0 && gl_FragCoord.x > uPeek) c = vec3(0.05, 0.08, 0.2);
  outColor = vec4(c, 1.0);
}
#else
void main() {
  vec3 r = normalize(ray);
  float e = degrees(asin(r.y));
  float b = degrees(atan(r.x, -r.z));
  px = max(fwidth(e), 1e-3);
  float f = length(vec3(uViewProj[0][1], uViewProj[1][1], uViewProj[2][1]));
  flatPx = degrees(2.0 / (f * uScreen.y));
  /* a narrow screen pulls the sun and moon into view, and the sun clear of the clouds */
  bool portrait = uPicture.y > uPicture.x;
  sunAt = portrait ? 11.5 : 24.0;
  moonAt = portrait ? -8.0 : -13.0;
  dayAt = mix(-100.0, sunAt, smoothstep(3.1, 3.5, uAt));
  nightAt = moonAt;
  skyAt = mix(dayAt, nightAt, uDark);

  vec3 air = mix(SKY_EDGE, SKY_LOW, smoothstep(0.0, 5.0, e));
  air = mix(air, SKY_MID, smoothstep(4.0, 14.0, e));
  air = mix(air, SKY_TOP, smoothstep(11.0, 36.0, e));
  air += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  vec3 c = air;
  if (e > -2.0) {
    float sunHigh = mix(30.0, portrait ? 14.5 : 9.0, smoothstep(3.0, 4.0, uAt));
    vec2 toDisc = onScreen(sunAt, sunHigh);
    vec2 toMoon = onScreen(moonAt, mix(portrait ? 12.0 : 9.0, 14.0, min(uAt / 4.0, 1.0)));
    /* none round the sun while it is up, nor behind the moon */
    float clear = 1.0;
    if (length(toDisc) < 9.0) clear = smoothstep(0.5, 1.0, uDark);
    if (length(toMoon) < 3.6) clear = 1.0 - smoothstep(0.0, 0.5, uDark);
    c = stars(c, b, e, clear);
    c = sun(c, toDisc);
    c = moon(c, toMoon);
#ifndef CLOTH
    c = shootingStar(c, b, e);
#endif
    /* opaque: mixed from the bare air, so nothing shines through */
    c = mix(c, mix(air, CLOUD_LIT, mix(0.45, 0.55, uDark)), wisps(b, e));
    c = cumulus(c, b, e);
    c = bank(c, b, e);
#ifndef CLOTH
    c = birds(c, b, e);
    c = dragon(c, b, e);
#endif
  }
  c = peaks(c, b, e);
  c = castle(c, b, e);
  c = crag(c, b, e);
  for (int layer = 0; layer < 4; layer++) c = ridge(c, b, e, layer);
  /* meets the terrain where it has faded furthest */
  c = mix(c, mix(GRASS, HAZE, 0.76), over(-7.4 + 0.5 * CLOSED(shore, b) - e));
  c = hearths(c, b, e);
  if (uPeek > 0.0 && gl_FragCoord.x > uPeek) c = vec3(0.05, 0.08, 0.2);
  outColor = vec4(c, 1.0);
}
#endif`;

/* what a cloth is painted from; it takes several frames, so these hold still */
const HELD = [
  'uTime',
  'uAt',
  'uEye',
  'uViewProj',
  'uScreen',
  'uSun',
  'uNight',
  'uCol',
  'uDark',
  'uStars',
  'uCumulus',
  'uHowMany',
];

export const sky: MakeLayer = async (renderer, scene) => {
  const [atlas, day, night] = await Promise.all(
    [clouds, castleDay, castleNight].map(picture),
  );
  const dark = { value: 0 };
  const stars = { value: 0 };
  const cumulus = { value: CUMULUS.map(() => new Vector4()) };
  const howMany = { value: 0 };
  const uniforms = {
    uClouds: { value: atlas },
    uCastleDay: { value: day },
    uCastleNight: { value: night },
    uDragon: { value: dragonTexture() },
    uDark: dark,
    uStars: stars,
    uCumulus: cumulus,
    uHowMany: howMany,
  };
  const laid = {
    uFrom: { value: null as Texture | null },
    uTo: { value: null as Texture | null },
    uFromView: { value: new Matrix4() },
    uToView: { value: new Matrix4() },
    uShare: { value: 0 },
  };
  const brush = (
    define?: string,
    more?: Record<string, IUniform>,
  ): ShaderMaterial =>
    celMaterial({
      depthWrite: false,
      uniforms: { ...uniforms, ...more },
      defines: define ? { [define]: '' } : {},
      vertexShader: VERTEX,
      fragmentShader: PAINT,
    });
  const whole = brush();
  const fromCloth = brush('LAID', laid);
  const triangle = new BufferGeometry().setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
  );
  const full = new Mesh(triangle, whole);
  const quick = new Mesh(triangle, fromCloth);
  full.frustumCulled = quick.frustumCulled = quick.visible = false;
  const still = Object.fromEntries(
    HELD.map((name) => [name, { value: null as unknown }]),
  );
  const cloth = backcloth(
    renderer,
    triangle,
    brush('CLOTH', still),
    whole.uniforms,
    HELD,
  );
  const object = new Group().add(full);
  /* only tiers that paint ahead pay for compiling the cloth and its laying;
     until both are ready the sky is painted in full */
  let laidReady = false;
  let preparing: Promise<void> | undefined;
  const prepare = (camera: PerspectiveCamera) =>
    (preparing ??= Promise.all([
      cloth.compile(),
      renderer.compileAsync(quick, camera, scene),
    ]).then(() => {
      object.add(quick);
      laidReady = true;
    }));

  const ahead = new Vector3();
  /* only the clouds that can be in view, or every pixel would try them all */
  const drift = ({ camera, time }: Frame) => {
    camera.getWorldDirection(ahead);
    const bearing = Math.atan2(ahead.x, -ahead.z) * MathUtils.RAD2DEG;
    /* half the view's width, and more for its corners and shifted middle */
    const reach =
      Math.atan(1 / camera.projectionMatrix.elements[0]) * MathUtils.RAD2DEG +
      16;
    howMany.value = 0;
    for (const [from, low, wide, cell] of CUMULUS) {
      const at = turn(from + time * (low > 5 ? 0.11 : 0.035));
      if (Math.abs(turn(at - bearing)) < reach + wide / 2)
        cumulus.value[howMany.value++].set(at, low, wide, cell);
    }
  };

  return {
    object,
    prepare,
    update: (f) => {
      /* a leap, as from the warm-up's day to a visitor's night */
      if (Math.abs(f.dark - dark.value) > 0.5) cloth.drop();
      dark.value = f.dark;
      stars.value = f.light.stars;
      drift(f);
      const paintsAhead = f.skyStrips > 0 && !f.still;
      if (paintsAhead) void prepare(f.camera);
      const cloths =
        paintsAhead && laidReady && !f.turning
          ? cloth.step(f, f.skyStrips)
          : null;
      if (!paintsAhead || f.turning) cloth.drop();
      quick.visible = cloths !== null;
      /* painted tiles stand in, until the cloths are there to take over */
      full.visible = !cloths && !f.tiles;
      if (f.tiles) f.tiles.visible = !cloths;
      if (!cloths) return;
      laid.uFrom.value = cloths.from.target.texture;
      laid.uTo.value = cloths.to.target.texture;
      laid.uFromView.value = cloths.from.view;
      laid.uToView.value = cloths.to.view;
      laid.uShare.value = cloths.share;
    },
    dispose: () => {
      cloth.dispose();
      /* not in the object unless it was needed */
      fromCloth.dispose();
    },
  };
};
