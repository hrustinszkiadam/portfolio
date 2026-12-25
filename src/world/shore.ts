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
import castleDay from '../assets/props/castle-day.webp?url';
import castleNight from '../assets/props/castle-night.webp?url';
import { picture } from './assets';
import { celMaterial } from './cel';
import type { MakeLayer } from './layer';
import { PLACES, STONES } from './layout';
import { rng } from './math';
import meta from './models.json';
import { headingAt, spot, WATER } from './route';

/*
 * The Lantern Shore: the lake, what stands mirrored in it, the lights and the
 * band of stars they climb to. The mirror is painted, not rendered: the water
 * works out sky, far shore and castle from the reflected ray, and each stone,
 * post and light lays its own flat shape on the surface.
 */

/* the camera sees 700 m: the water runs on past that */
const SIGHT = 700;
const RISING = 110;
const ADRIFT = 46;

const float = (n: number) => n.toFixed(2);

/* the band of stars, shared by the sky and its reflection; degrees */
const BAND = `
float bandAt(float b) { return 12.5 - 0.22 * b + 1.2 * sin(b * 0.09 + 1.0); }
/* 0, a faint wash, or the brighter heart of it, with ragged flat edges */
vec2 band(float b, float e) {
  float v = e - bandAt(b);
  float rag = (noise(vec2(b * 0.22, e * 0.5)) - 0.5) * 2.6 + (noise(vec2(b * 0.9, e * 1.4)) - 0.5);
  float wide = 2.6 + 2.0 * noise(vec2(b * 0.07, 3.0));
  float wash = 1.0 - cut(wide, abs(v) + rag);
  /* a dark lane splits the heart */
  float lane = 1.0 - cut(0.45 + 0.5 * noise(vec2(b * 0.12, 9.0)), abs(v + rag * 0.5 - 0.3));
  float heart = (1.0 - cut(wide * 0.55, abs(v) + rag * 1.3)) * (1.0 - lane);
  return vec2(wash, heart);
}
float shown() { return smoothstep(3.3, 4.7, uAt) * mix(0.5, 1.0, smoothstep(0.55, 1.0, uNight)); }
`;

const WATER_VERT = `
out vec3 wp;
void main() {
  wp = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = project(wp);
}`;

const WATER_FRAG = `
in vec3 wp;
uniform sampler2D uCastleDay;
uniform sampler2D uCastleNight;
uniform float uClock;
uniform float uDark;
${BAND}
float turn(float angle) { return mod(angle + 180.0, 360.0) - 180.0; }

void main() {
  vec3 ray = wp - uEye;
  vec3 r = normalize(vec3(ray.x, -ray.y, ray.z));
  float e = degrees(asin(r.y));
  float b = degrees(atan(r.x, -r.z));
  float far = length(ray.xz);
  /* how far below the horizon the far edge of the water lies */
  float edge = degrees(atan((uEye.y - ${float(WATER)}) / ${float(SIGHT)}));
  bool portrait = uScreen.y > uScreen.x;

  /* long slow swells bend what is mirrored, more near the shore of the eye */
  float swell = noise(vec2(wp.x * 0.11 + uClock * 0.05, wp.z * 0.42 + uClock * 0.11));
  float fine = noise(vec2(wp.x * 0.5 - uClock * 0.08, wp.z * 1.9 + uClock * 0.35));
  float wob = (smoothstep(0.35, 0.65, swell) - 0.5) * min(e * 0.12, 1.3)
    + (smoothstep(0.4, 0.6, fine) - 0.5) * min(e * 0.05, 0.5);
  float v = max(e + wob, 0.0);

  vec3 c = mix(SKY_EDGE, SKY_LOW, smoothstep(0.0, 5.0, v));
  c = mix(c, SKY_MID, smoothstep(4.0, 14.0, v));
  c = mix(c, SKY_TOP, smoothstep(11.0, 30.0, v));

  vec2 milk = band(b, v);
  c = mix(c, mix(SKY_EDGE, SUN_DISC, 0.35), (milk.x * 0.11 + milk.y * 0.11) * shown());

  /* clouds standing on the far shore, as two flat tones */
  float above = v - edge;
  float cloud = smoothstep(0.45, 0.75, noise(vec2(b * 0.07, 5.0))) * 7.0
    + noise(vec2(b * 0.4, 1.0)) * 1.4;
  c = mix(c, mix(CLOUD_MID, c, 0.35), 1.0 - cut(cloud, above + edge + wob));

  /* the far shore, upside down about its own water line */
  float high = 0.4 + 2.6 * noise(vec2(b * 0.085, 1.0));
  c = mix(c, mix(RIDGE_FAR, SKY_MID, 0.25), 1.0 - cut((high + edge) * 1.25, above + wob * 0.6));
  float low = -1.0 + 2.2 * noise(vec2(b * 0.11, 8.0));
  c = mix(c, mix(RIDGE_NEAR, RIDGE_FAR, 0.45), 1.0 - cut(max(low + edge, 0.25), above + wob * 0.8));

  /* the castle, sampled as the sky draws it, mirrored about the water line */
  float tall = mix(4.8, 10.6, smoothstep(0.0, 4.0, uAt));
  float wide = tall * 391.0 / 606.0;
  float seen = e + wob * 0.7 - 2.0 * edge;
  /* the rock the castle stands on hides its foot, as in the sky */
  float side = max(abs(b - 2.0) - 3.4, 0.0);
  float rock = 2.35 - side * 0.8 + (noise(vec2(b * 1.3, 4.0)) - 0.5) * 0.3;
  c = mix(c, mix(RIDGE_FAR, RIDGE_NEAR, 0.45), (1.0 - cut(rock, seen)) * cut(0.3, rock));
  /* rows slide over one another, as the ripples pass */
  float row = sin(e * 11.0 + uClock * 1.3 + noise(vec2(e * 3.0, 2.0)) * 6.0);
  vec2 uv = vec2((b - 2.0 + row * 0.22) / wide + 0.5,
                 1.0 - (seen - (2.3 - tall * 0.27)) / tall);
  if (seen > rock && all(lessThan(abs(uv - 0.5), vec2(0.5)))) {
    vec2 flip = vec2(uAt > 3.3 ? 1.0 - uv.x : uv.x, uv.y);
    float lod = log2(max(606.0 * fwidth(e) / tall, 1.0));
    vec4 paint = mix(textureLod(uCastleDay, flip, lod), textureLod(uCastleNight, flip, lod), uDark);
    vec3 tone = mix(paint.rgb / max(paint.a, 0.01), RIDGE_FAR, 0.45);
    vec3 lamp = textureLod(uCastleNight, flip, lod).rgb;
    float window = smoothstep(0.75, 0.9, lamp.r) * (1.0 - smoothstep(0.55, 0.65, lamp.b));
    tone = mix(tone, LAMP, window);
    c = mix(c, tone, paint.a * (row < -0.55 ? 0.2 : 0.7));
  }

  /* the water's own depth of colour */
  c = mix(c, mix(SKY_TOP, INK, 0.35), 0.14 + 0.16 * smoothstep(6.0, 24.0, e));

  /* a broken path of light under the sun or the moon */
  float dusk = 1.0 - smoothstep(0.0, 0.5, uDark);
  float at = uDark < 0.5 ? (portrait ? 9.0 : 24.0) : (portrait ? -3.0 : -12.0);
  float spread = 0.5 + min(e, 16.0) * 0.09;
  float dash = noise(vec2(b * 1.6, e * 4.5 - uClock * 0.7));
  float path = 1.0 - smoothstep(0.3, 1.0, abs(turn(b - at)) / spread);
  float glint = cut(0.84 - 0.34 * path, dash) * step(0.02, path) * step(0.25, e - edge);
  c = mix(c, mix(SUN_DISC, SKY_EDGE, 0.35), glint * mix(0.55, 0.9, dusk));

  /* still water: a few long pale strokes, drifting */
  float stroke = noise(vec2(wp.x * 0.07 + uClock * 0.03, wp.z * 0.8));
  float broad = noise(vec2(wp.x * 0.02 + 9.0, wp.z * 0.09));
  float line = cut(0.75, stroke) * cut(0.52, broad) * (1.0 - smoothstep(120.0, 220.0, far));
  c = mix(c, mix(SKY_EDGE, c, 0.45), line * 0.55);

  /* by the shore the bed shows through, and a pale line marks the edge */
  float depth = ${float(WATER)} - field(wp.xz).x;
  float shallow = 1.0 - smoothstep(336.0, 350.0, -wp.z + 9.0 * (noise(wp.xz * 0.18) - 0.5));
  shallow *= 1.0 - cut(0.9, depth);
  c = mix(c, mix(GRASS_SHADE, ROAD_SHADE, 0.55), shallow * 0.3);
  float lap = 0.06 + 0.035 * sin(uClock * 0.9 + wp.x * 0.7) + 0.05 * (noise(wp.xz * 1.7) - 0.5);
  float rim = (1.0 - cut(lap, depth)) * (1.0 - step(368.0, -wp.z));
  c = mix(c, mix(SKY_EDGE, CLOUD_LIT, 0.5), rim * 0.75);

  c = mix(c, HAZE, 0.08 * cut(128.0, far) + 0.07 * cut(200.0, far));
  outColor = vec4(c, 1.0);
}`;

/* what stands in the water, mirrored and pressed flat onto it */
const MIRROR_VERT = `
in vec4 at;    // x, z, width, height
in float kind; // 0 stone, 1 boat, 2 post, 3 light
in float drop; // metres from the water to the top of the shape
uniform float uClock;
out vec2 q;
out vec3 wp;
flat out float what;
void main() {
  vec3 base = vec3(at.x, ${float(WATER)}, at.y);
  vec2 to = normalize(uEye.xz - base.xz);
  vec3 right = vec3(to.y, 0.0, -to.x);
  float below = drop + position.y * at.w;
  vec3 p = base + right * position.x * at.z * 1.25 - vec3(0.0, below, 0.0);
  /* slid along the sight line up to the surface: the same place on screen */
  p = uEye + (p - uEye) * ((uEye.y - base.y) / (uEye.y - p.y));
  p.y += 0.004;
  q = vec2(position.x * 1.25, position.y);
  wp = p;
  what = kind;
  gl_Position = project(p);
}`;

const MIRROR_FRAG = `
in vec2 q;
in vec3 wp;
flat in float what;
uniform float uClock;
void main() {
  float ripple = sin(wp.z * 7.0 + wp.x * 0.6 - uClock * 1.6);
  float u = abs(q.x + 0.07 * ripple * smoothstep(0.1, 0.8, q.y)) * 2.0;
  /* the lower it reaches, the more the ripples cut it into strips */
  float strip = sin(wp.z * 11.0 + noise(wp.xz * 0.7) * 5.0 + uClock * 0.9);
  if (strip < q.y * 1.7 - 1.0) discard;
  vec3 c;
  if (what > 2.5) {
    if (u > 1.0 - q.y * 0.5 || strip < -0.35) discard;
    float night = smoothstep(0.55, 1.0, uNight);
    vec3 soul = vec3(0.8, 0.93, 1.0);
    c = mix(mix(soul, SKY_MID, 0.35), soul, night);
  } else {
    float inside = what > 1.5 ? step(u, 0.7)
      : what > 0.5 ? step(pow(u, 4.0) + pow(q.y, 2.0), 1.0)
      : step(pow(u, 3.0) + pow(q.y, 3.5), 1.0);
    if (inside < 0.5) discard;
    c = mix(mix(INK, SKY_MID, 0.42), RIDGE_NEAR, 0.25);
  }
  outColor = vec4(c, 1.0);
}`;

/* a light: a white heart in two flat rings */
const LIGHT_VERT = `
in vec3 from;
in vec4 seed; // phase, chance, sort: 0 resting, 1 rising, 2 adrift; size
uniform float uClock;
out vec2 q;
out float alpha;
void main() {
  float night = smoothstep(0.55, 1.0, uNight);
  vec3 p = from;
  float size = seed.w;
  alpha = 1.0;
  if (seed.z > 1.5) {
    p.x += sin(uClock * 0.11 + seed.x * 40.0) * 2.0;
    p.y += sin(uClock * 0.4 + seed.x * 17.0) * 0.4;
    alpha = mix(0.6, 1.0, night);
  } else if (seed.z > 0.5) {
    /* by day only the first of them have set out */
    float early = mix(step(seed.y, 0.45), 1.0, night);
    float t = fract(uClock / (30.0 + 14.0 * seed.y) + seed.x);
    /* lifting off slowly, out over the water, then up into the stars */
    p.x += sin(t * 7.0 + seed.y * 30.0) * 1.6 * t + (seed.y - 0.35) * 46.0 * t * t;
    p.y += 3.0 * smoothstep(0.0, 0.3, t) + 36.0 * t * t * t + 40.0 * t * t;
    p.z -= 40.0 * t + 130.0 * t * t;
    size *= 1.0 - 0.45 * t;
    alpha = early * smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.86, 1.0, t));
  } else {
    size *= 1.0 + 0.06 * sin(uClock * 1.3 + seed.x * 30.0);
  }
  vec4 clip = project(p);
  float px = size * projectionMatrix[1][1] * uScreen.y * 0.5 / max(clip.w, 0.1);
  /* never so small that it flickers, nor large as it passes the lens */
  px = clamp(px, 3.0 * uRatio, 44.0 * uRatio);
  clip.xy += position.xy * px * 2.0 / uScreen * clip.w;
  q = position.xy;
  gl_Position = alpha > 0.0 ? clip : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const LIGHT_FRAG = `
in vec2 q;
in float alpha;
void main() {
  float night = smoothstep(0.55, 1.0, uNight);
  float r = length(q);
  float core = 1.0 - cut(0.24, r);
  float ring = 1.0 - cut(0.52, r);
  float halo = 1.0 - cut(1.0, r);
  vec3 blue = vec3(0.62, 0.82, 1.0);
  vec3 white = vec3(0.95, 0.99, 1.0);
  float a = max(core, ring * mix(0.26, 0.34, night) + halo * mix(0.07, 0.13, night));
  vec3 c = mix(blue, white, core);
  a *= alpha;
  /* more light added than paint laid over, so it glows on dark water */
  outColor = vec4(c * a, a * mix(0.85, 0.7, night));
}`;

const BAND_VERT = `
out vec3 ray;
void main() {
  /* just inside the far plane, so the sky lies behind it and all else before */
  gl_Position = vec4(position.xy, 0.999999, 1.0);
  vec4 a = inverse(uViewProj) * vec4(position.xy, 0.0, 1.0);
  ray = a.xyz / a.w - uEye;
}`;

const BAND_FRAG = `
in vec3 ray;
uniform float uClock;
${BAND}
void main() {
  vec3 r = normalize(ray);
  float e = degrees(asin(r.y));
  float b = degrees(atan(r.x, -r.z));
  float show = shown() * smoothstep(3.5, 8.0, e);
  if (show <= 0.0 || abs(e - bandAt(b)) > 8.0) discard;
  /* clear of the sun by day and the moon by night */
  bool portrait = uScreen.y > uScreen.x;
  float dark = smoothstep(0.55, 1.0, uNight);
  vec2 disc = dark < 0.5
    ? vec2(portrait ? 9.0 : 24.0, portrait ? 14.0 : 9.0)
    : vec2(portrait ? -3.0 : -12.0, mix(9.0, 14.0, uAt / 4.0));
  show *= smoothstep(3.8, 5.6, length(vec2(b - disc.x, e - disc.y)));

  vec2 milk = band(b, e);
  float a = (milk.x * 0.13 + milk.y * 0.15) * show;
  vec3 tone = mix(mix(SKY_EDGE, SUN_DISC, 0.3), vec3(0.72, 0.82, 1.0), dark * 0.55);

  float px = fwidth(e);
  vec2 g = vec2(b, e) / 0.6;
  vec2 id = floor(g);
  float h = hash(id + 41.0);
  float thick = 0.06 + 0.24 * milk.x + 0.32 * milk.y;
  float far = 1.0 - smoothstep(0.0, 4.0, abs(e - bandAt(b)) - 3.0);
  if (h < thick * far) {
    vec2 at = (vec2(hash(id + 2.3), hash(id + 7.9)) * 0.6 + 0.2 - fract(g)) * 0.6;
    float big = step(h, 0.02);
    float size = max(px * mix(0.8, 1.7, big), 0.03 + 0.05 * hash(id));
    float twinkle = 0.8 + 0.2 * sin(uClock * (0.7 + h * 3.0) + h * 90.0);
    float star = clamp((size - length(at)) / px + 0.5, 0.0, 1.0) * show * twinkle;
    tone = mix(tone, mix(vec3(0.9, 0.96, 1.0), SUN_DISC, hash(id + 5.0)), star);
    a = max(a, star * 0.95);
  }
  outColor = vec4(tone * a, a);
}`;

const UP = new Vector3(0, 1, 0);

/** Where the light in the hollow of each stone is. */
function lanterns() {
  return STONES.map(({ model, d, side, turn = 0, scale = 1 }) => {
    const anchors = meta.models[model as keyof typeof meta.models].anchors;
    const [at] = (anchors as { light: number[][] }).light;
    return new Vector3()
      .fromArray(at)
      .applyAxisAngle(UP, -(headingAt(d) + (turn * Math.PI) / 180))
      .multiplyScalar(scale)
      .add(new Vector3(...spot(d, side)));
  });
}

function quad(corners: number[]) {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(corners), 3),
  );
  return geometry;
}

function lake() {
  const geometry = new BufferGeometry();
  const near = -312;
  const far = near - 2 * SIGHT;
  const points = [-450, near, 450, near, -450, far, 450, far];
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array(
        [0, 2, 4, 6].flatMap((i) => [points[i], WATER, points[i + 1]]),
      ),
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  return geometry;
}

/* x, z, width, height, kind, metres from the water to its top */
function mirrored(lights: Vector3[]) {
  const out: number[][] = [];
  STONES.forEach(({ d, side, scale = 1 }, i) => {
    const [x, y, z] = spot(d, side);
    /* the few on dry land throw none */
    if (y > WATER) return;
    const top = lights[i].y - WATER;
    out.push([x, z + 0.2, 0.62 * scale, top, 0, 0]);
    out.push([x, z + 0.2, 0.22, 0.75, 3, top + 0.04]);
  });
  for (const { model, d, side } of PLACES) {
    if (model === 'rowboat') {
      const [x, , z] = spot(d, side);
      out.push([x - 0.1, z + 0.3, 1.9, 0.5, 1, 0]);
    }
    if (model === 'jetty')
      for (const along of [-0.6, 0.7, 1.85])
        for (const hand of [-0.57, 0.57]) {
          const [x, , z] = spot(d + along, side + hand);
          out.push([x, z, 0.16, along > 1.5 ? 0.6 : 0.34, 2, 0]);
        }
  }
  return out;
}

function reflections(lights: Vector3[]) {
  const geometry = quad([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]);
  const items = mirrored(lights);
  const attribute = (from: number, size: number) =>
    new InstancedBufferAttribute(
      new Float32Array(items.flatMap((item) => item.slice(from, from + size))),
      size,
    );
  geometry.setAttribute('at', attribute(0, 4));
  geometry.setAttribute('kind', attribute(4, 1));
  geometry.setAttribute('drop', attribute(5, 1));
  geometry.instanceCount = items.length;
  return geometry;
}

/** The lights resting on their stones, then those that have left them. */
function glows(lights: Vector3[]) {
  const geometry = quad([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]);
  const random = rng(83);
  const from: number[] = [];
  const seed: number[] = [];
  const add = (at: Vector3, sort: number, size: number, phase = random()) => {
    from.push(at.x, at.y, at.z);
    seed.push(phase, random(), sort, size);
  };
  for (const at of lights) add(at, 0, 0.42);
  /* spread evenly over their climb, so there is never a clump nor a gap */
  for (let i = 0; i < RISING; i++)
    add(
      lights[Math.floor(random() * lights.length)],
      1,
      0.3 + random() * 0.22,
      (i * 0.618) % 1,
    );
  for (let i = 0; i < ADRIFT; i++) {
    const d = 372 + random() * random() * 130;
    const x = (random() - 0.5) * (30 + (d - 360) * 0.9);
    add(
      new Vector3(x, WATER + 0.25 + random() * random() * 3, -d),
      2,
      0.45 + random() * 0.45,
    );
  }
  geometry.setAttribute(
    'from',
    new InstancedBufferAttribute(new Float32Array(from), 3),
  );
  geometry.setAttribute(
    'seed',
    new InstancedBufferAttribute(new Float32Array(seed), 4),
  );
  return { geometry, resting: lights.length };
}

export const shore: MakeLayer = async () => {
  const [day, night] = await Promise.all([castleDay, castleNight].map(picture));
  const clock = { value: 0 };
  const dark = { value: 0 };
  const uniforms = { uClock: clock, uDark: dark };
  const lights = lanterns();

  const water = new Mesh(
    lake(),
    celMaterial({
      uniforms: {
        ...uniforms,
        uCastleDay: { value: day },
        uCastleNight: { value: night },
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      side: DoubleSide,
    }),
  );
  const mirror = new Mesh(
    reflections(lights),
    celMaterial({
      uniforms,
      vertexShader: MIRROR_VERT,
      fragmentShader: MIRROR_FRAG,
      side: DoubleSide,
      depthWrite: false,
    }),
  );
  const overlay = {
    uniforms,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  };
  const stars = new Mesh(
    new BufferGeometry().setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    ),
    celMaterial({
      ...overlay,
      vertexShader: BAND_VERT,
      fragmentShader: BAND_FRAG,
    }),
  );
  const { geometry, resting } = glows(lights);
  const shining = new Mesh(
    geometry,
    celMaterial({
      ...overlay,
      vertexShader: LIGHT_VERT,
      fragmentShader: LIGHT_FRAG,
      side: DoubleSide,
    }),
  );

  const meshes = [water, mirror, stars, shining];
  meshes.forEach((mesh, i) => {
    mesh.renderOrder = i;
    mesh.frustumCulled = false;
  });
  const object = new Group().add(...meshes);

  return {
    object,
    update: (f) => {
      /* nothing of it can be seen from before the last climb */
      object.visible = f.d > 240;
      /* a still picture catches the lights part of the way up */
      clock.value = f.still ? 11 : f.time;
      dark.value = f.dark;
      geometry.instanceCount =
        resting + Math.round((RISING + ADRIFT) * f.quality);
    },
  };
};
