import { FIELD } from './route';
import { SLOTS } from './palette';

/*
 * What every shader starts with: the shared uniforms (their values live in cel.ts)
 * and the few functions that make the paint consistent. Tones are cut with
 * `cut()`, never blended softly. three puts its own matrices in front of this.
 */

const slots = SLOTS.map((name, i) => `#define ${name} uCol[${i}].rgb`).join(
  '\n',
);

export const LAMPS = 8;

/** Cells of noise() along a side of the picture that holds them; a power of two. */
export const NOISE = 256;

const HASH = `float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}`;

/** Paints that picture: noise() is called some forty times a pixel, and working
    out its four corners each time was most of what the land cost. */
export const NOISE_FRAG = `out vec4 corners;
${HASH}
void main() {
  vec2 i = floor(gl_FragCoord.xy) - ${NOISE / 2}.0;
  corners = vec4(hash(i), hash(i + vec2(1, 0)), hash(i + vec2(0, 1)), hash(i + vec2(1, 1)));
}`;

export const HEAD = `
uniform float uTime;      // seconds
uniform float uAt;        // stops walked, 0..4
uniform vec3 uEye;        // the painter's eye, also while shadows are drawn
uniform mat4 uViewProj;   // and what it sees; vertices are placed with project()
uniform vec3 uSun;        // toward the light
uniform float uNight;     // 0 by day .. 1 by night
uniform vec3 uWind;       // xy: direction on xz, z: strength
uniform vec3 uMage;       // his feet
uniform float uPace;      // how fast he walks, 0..1
uniform vec2 uScreen;     // width and height in pixels
uniform float uRatio;     // pixels to a CSS pixel
uniform vec2 uPicture;    // the whole picture's size: not one painted piece's
uniform vec2 uAhead;      // the way the camera looks, on the ground
uniform float uRim;       // how much the grass frames the picture's edges
uniform float uFlight;    // seconds for what flies over a held picture
uniform float uPeek;      // right of this pixel the paint is peeled off, 0: nowhere
uniform float uQuality;   // 1: every detail
uniform vec4 uCol[${SLOTS.length}];
uniform vec4 uLamp[${LAMPS}];    // xyz, w: reach in meters, 0 when out
uniform sampler2D uField;
uniform sampler2D uNoise;
uniform mat4 uShadowMatrix;
uniform sampler2DShadow uShadowMap;

${slots}

#ifdef FRAGMENT
/* a hard edge, antialiased over one pixel */
float cut(float edge, float x) {
  float w = max(fwidth(x), 1e-5);
  return smoothstep(edge - w, edge + w, x);
}
#else
float cut(float edge, float x) { return step(edge, x); }
/* from the world to whatever is being drawn: the picture or the shadow map */
vec4 project(vec3 p) {
  return projectionMatrix * (viewMatrix * vec4(p, 1.0));
}
#endif

${HASH}
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  /* a cell's four corners in one read; it repeats after ${NOISE} cells */
  vec4 q = texelFetch(uNoise, (ivec2(i) + ${NOISE / 2}) & ${NOISE - 1}, 0);
  vec2 v = mix(q.xz, q.yw, f.x);
  return mix(v.x, v.y, f.y);
}
float fbm(vec2 p) {
  return noise(p) * 0.55 + noise(p * 2.03 + 7.1) * 0.29 + noise(p * 4.1 + 3.7) * 0.16;
}

/* x: ground height, y: meters right of the road's middle */
vec2 field(vec2 xz) {
  return texture(uField, (xz - vec2(${FIELD.x}.0, ${FIELD.z}.0)) / vec2(${FIELD.w}.0, ${FIELD.h}.0)).xy;
}

/* gusts roll over the land in long bands: 0 calm .. 1 full gust */
float gust(vec2 xz) {
  vec2 p = xz - uWind.xy * uTime * 5.0;
  float along = dot(p, uWind.xy), across = dot(p, vec2(-uWind.y, uWind.x));
  return smoothstep(0.45, 0.8, noise(vec2(along * 0.09, across * 0.03))) * uWind.z;
}

/* 1 in sunlight, 0 in a cast shadow; textureLod() on a shadow sampler does not
   compile to Direct3D, and the map has no mipmaps anyway */
float sunlit(vec3 p) {
  vec3 s = (uShadowMatrix * vec4(p, 1.0)).xyz;
  if (any(greaterThan(abs(s - 0.5), vec3(0.5)))) return 1.0;
  s.z -= 0.0012;
  vec2 px = 1.0 / vec2(textureSize(uShadowMap, 0));
  float corners = 0.0;
  for (int i = 0; i < 4; i++)
    corners += texture(uShadowMap, vec3(s.xy + (vec2(i & 1, i >> 1) * 3.9 - 1.95) * px, s.z));
  float lit = corners / 4.0;
  /* only along an edge do the corners disagree and is it worth a closer look */
  if (lit > 0.0 && lit < 1.0) {
    lit = 0.0;
    for (int i = 0; i < 16; i++)
      lit += texture(uShadowMap, vec3(s.xy + (vec2(i & 3, i >> 2) * 1.3 - 1.95) * px, s.z)) / 16.0;
  }
  return cut(0.5, lit);
}
#ifdef FRAGMENT
/* flat cloud shadows drifting over the land */
float cloudless(vec2 xz) {
  return 1.0 - cut(0.62, fbm(xz * 0.018 - uWind.xy * uTime * 0.012)) * (1.0 - uNight);
}
/* rings of warm light round the lamps and the fire: 0, 0.5 or 1 */
float lamplight(vec3 p) {
  float l = 0.0;
  for (int i = 0; i < ${LAMPS}; i++) {
    float r = uLamp[i].w;
    if (r <= 0.0) continue;
    float d = distance(p, uLamp[i].xyz) / r;
    l = max(l, 0.5 * (1.0 - cut(1.0, d)) + 0.5 * (1.0 - cut(0.55, d)));
  }
  return l;
}
/* distance pales in flat steps, as if each were its own sheet of paper */
vec3 haze(vec3 c, vec3 p) {
  float d = distance(p.xz, uEye.xz);
  float k = 0.0;
  k = mix(k, 0.16, cut(38.0, d));
  k = mix(k, 0.34, cut(62.0, d));
  k = mix(k, 0.54, cut(92.0, d));
  k = mix(k, 0.74, cut(128.0, d));
  return mix(c, HAZE, k);
}
/* the last step of every solid surface: haze, or its bare facets where peeled */
vec4 finish(vec3 c, vec3 p) {
  if (uPeek > 0.0 && gl_FragCoord.x > uPeek) {
    vec3 n = normalize(cross(dFdx(p), dFdy(p)));
    float fade = exp(-distance(p, uEye) * 0.012);
    return vec4(mix(vec3(0.05, 0.08, 0.2), n * 0.5 + 0.5, 0.25 + 0.75 * fade), 1.0);
  }
  return vec4(haze(c, p), 1.0);
}
#endif
`;
