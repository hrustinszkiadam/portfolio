import { Color, Mesh, PlaneGeometry, Vector3 } from 'three';
import { FIRE } from './glows';
import type { Frame } from './layer';
import { clamp, lerp, seeded, smooth } from './math';
import { headingAt, heightAt, spot } from './route';
import { airMaterial, colourOf, flat, Kind, type Sprites } from './sprites';

/*
 * Magic circles: the one she raises, which breaks into petals, and the one that
 * wakes under the arch.
 */

let casts = 0;
/** Raises a magic circle in front of the traveller, which breaks into petals. */
export function castSpell() {
  casts++;
}

const DRAWN = 0.75;
const BREAKS = 2.5;
const BROKEN = 0.35;
const GONE = 6.5;
const RADIUS = 1.15;
const CAMP_RADIUS = 2.3;

const SHARDS = seeded(53, 96, (r) => ({
  angle: r() * Math.PI * 2,
  radius: 0.25 + r() * 0.75,
  push: 0.8 + r() * 2.2,
  lift: r() * 1.4,
  phase: r() * Math.PI * 2,
  delay: r() * 0.25,
  tone: r(),
}));

const VERTEX = `
uniform vec3 uCentre, uX, uY;
uniform float uGround;
out vec2 vUv;
void main() {
  /* room for the pieces to fly out when it breaks */
  vUv = position.xy * 1.3;
  vec3 p = uCentre + uX * vUv.x + uY * vUv.y;
  if (uGround > 0.5) p.y = field(p.xz).x + 0.07;
  gl_Position = project(p);
}`;

const FRAGMENT = `
in vec2 vUv;
uniform float uDraw, uAlpha, uSpin, uBreak, uGround, uBoost;
const float TAU = 6.2831853;

/* how much of a piece is left, and how soft an edge may get, at this pixel */
float life, most;
/* x: the gold core, y: the coloured line round it */
vec2 inked = vec2(0.0);

mat2 turn(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }

/* lays down a line 'far' away; 'across' is a smooth field whose slope is one pixel */
void stroke(float far, float across, vec2 width) {
  float aa = clamp(fwidth(across) * 0.6, 1e-4, most);
  float least = uGround > 0.5 ? 1.2 : 0.5;
  vec2 w = max(width, aa * least * vec2(1.0, 2.0));
  /* seen edge on, a line of so many pixels would swell to a band across the ground */
  if (uGround > 0.5) w = min(w, width * (1.7 + 0.5 * uBoost));
  w *= life;
  inked = max(inked, (1.0 - smoothstep(-aa, aa, far - w)) * smoothstep(0.0, 0.25, life));
}
/* a ring that sweeps round as it is drawn */
void ring(vec2 p, float radius, float upto, vec2 width) {
  float off = length(p) - radius;
  float far = fract(atan(p.x, p.y) / TAU) <= upto ? abs(off) : 9.0;
  stroke(far, off, width);
}
void segment(vec2 p, vec2 a, vec2 b, float upto, vec2 width) {
  if (upto <= 0.0) return;
  vec2 e = b - a;
  float h = clamp(dot(p - a, e) / dot(e, e), 0.0, upto);
  vec2 n = normalize(vec2(-e.y, e.x));
  stroke(length(p - a - e * h), dot(p - a, n), width);
}
float line(vec2 p, vec2 a, vec2 b) {
  vec2 e = b - a;
  return length(p - a - e * clamp(dot(p - a, e) / dot(e, e), 0.0, 1.0));
}
/* invented letters: a stem and two or three strokes chosen by the cell */
float runes(vec2 p, float upto) {
  float cells = 34.0;
  float a = fract(atan(p.x, p.y) / TAU) * cells;
  float i = floor(a);
  if (i / cells > upto) return 9.0;
  vec2 q = vec2((fract(a) - 0.5) * TAU * 0.91 / cells, length(p) - 0.91);
  vec3 h = vec3(hash(vec2(i, 1.0)), hash(vec2(i, 2.0)), hash(vec2(i, 3.0)));
  float x = (h.x - 0.5) * 0.05;
  float d = line(q, vec2(x, -0.034), vec2(x, 0.034));
  d = min(d, line(q, vec2(x, (h.y - 0.5) * 0.06), vec2(-x + 0.03 * sign(h.z - 0.5), (h.z - 0.5) * 0.068)));
  if (h.y > 0.45) d = min(d, line(q, vec2(-0.028, 0.034 * sign(h.x - 0.5)), vec2(0.026, 0.012)));
  if (h.z > 0.7) d = min(d, abs(length(q - vec2(-x, -0.014)) - 0.012));
  return d;
}

void main() {
  if (uPeek > 0.0 && gl_FragCoord.x > uPeek) discard;
  vec2 uv = vUv;
  most = max(length(fwidth(uv)), 1e-4);
  /* breaking: cut into cells that fly outward, thinning to nothing, each in its own time */
  float len = length(uv);
  float cells = fract(atan(uv.x, uv.y) / TAU) * 40.0;
  float band = floor(len * 4.0);
  float h = fract(sin(floor(cells) * 12.9898 + band * 78.233) * 43758.5453);
  life = 1.0 - smoothstep(h * 0.5, h * 0.5 + 0.5, uBreak);
  if (abs(fract(cells) - 0.5) > 0.5 * life + 0.001) discard;
  /* the heart stays put: near the middle a shifted sample smears into rings */
  float move = uBreak * 0.15 * (0.4 + 1.2 * h) * smoothstep(0.15, 0.45, len);
  vec2 q = uv * max(len - move, 0.0) / max(len, 1e-4);

  float sweep = clamp(uDraw * 1.7, 0.0, 1.0);
  vec2 outer = turn(uSpin) * q;
  vec2 inner = turn(-uSpin * 1.6) * q;
  /* flat on the ground they are foreshortened, so drawn heavier */
  float weight = 1.0 + 0.35 * uGround + 0.3 * uBoost;
  vec2 heavy = vec2(0.014, 0.036) * weight, mid = vec2(0.009, 0.024) * weight;
  vec2 fine = vec2(0.0055, 0.017);

  ring(outer, 0.985, sweep, heavy);
  ring(inner, 0.6, clamp(uDraw * 1.7 - 0.3, 0.0, 1.0), mid);
  for (int k = 0; k < 7; k++) {
    float a = float(k) * TAU / 7.0, b = float(k + 3) * TAU / 7.0;
    vec2 p = vec2(sin(a), cos(a)) * 0.83, r = vec2(sin(b), cos(b)) * 0.83;
    float on = clamp(uDraw * 11.0 - 2.0 - float(k), 0.0, 1.0);
    segment(inner, p, r, on, mid);
    if (uGround < 0.5 && on >= 1.0) ring(inner - p * 0.86, 0.075, 1.0, fine);
  }
  /* seen flat on the ground, anything finer turns to scribble */
  if (uGround < 0.5) {
    ring(outer, 0.845, sweep, fine);
    float letters = runes(outer, clamp(uDraw * 1.5 - 0.25, 0.0, 1.0));
    stroke(letters, len, fine);
    /* the heart sits well inside the heptagram's middle, or the two merge */
    float heart = clamp(uDraw * 2.4 - 1.3, 0.0, 1.0);
    ring(q, 0.115, heart, fine);
    stroke(len - 0.04 * heart, len, vec2(0.0, 0.014));
  }

  float fill = cut(len, 0.985) * sweep * (1.0 - uBreak);
  vec3 king = vec3(0.184, 0.357, 1.0);
  vec3 gold = mix(MAGIC, vec3(1.0), 0.45);
  vec3 rim = king;
  if (uGround > 0.5) {
    /* pale blue vanishes on a cream road: gold by day, edged in amber */
    gold = mix(MAGIC, vec3(1.0, 0.86, 0.36), 0.4);
    rim = mix(vec3(0.86, 0.52, 0.1), king, uNight);
  }
  /* the dark floor of the wood at night needs a paler blue than king */
  rim = mix(rim, vec3(0.36, 0.55, 1.0), uBoost);
  gold = mix(gold, vec3(1.0, 0.95, 0.7), uBoost);
  vec4 paint = vec4(rim, 1.0) * fill * (0.12 + 0.14 * uBoost);
  paint = mix(paint, vec4(rim, 1.0) * 0.92, inked.y);
  paint = mix(paint, vec4(gold, 1.0), inked.x);
  outColor = paint * uAlpha;
}`;

/** A grid rather than a quad, so that one lying on the ground can follow it. */
function createCircle(grid: PlaneGeometry) {
  const uniforms = {
    uCentre: { value: new Vector3() },
    uX: { value: new Vector3() },
    uY: { value: new Vector3() },
    uGround: { value: 0 },
    uDraw: { value: 0 },
    uAlpha: { value: 0 },
    uSpin: { value: 0 },
    uBreak: { value: 0 },
    uBoost: { value: 0 },
  };
  const mesh = new Mesh(
    grid,
    airMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT }),
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, uniforms };
}

type Spell = {
  start: number;
  d: number;
  camp: boolean;
  centre: Vector3;
  x: Vector3;
  y: Vector3;
  ahead: Vector3;
};

/* her circle's place and plane: tilted back, ahead of her and round the raised staff */
function stand(feet: Vector3, angle: number) {
  const ahead = new Vector3(Math.sin(angle), 0, -Math.cos(angle));
  const x = new Vector3(Math.cos(angle), 0, Math.sin(angle));
  const y = new Vector3(0, 1, 0).addScaledVector(ahead, 0.42).normalize();
  const centre = feet
    .clone()
    .addScaledVector(ahead, 1.05)
    .addScaledVector(x, 0.28)
    .add(new Vector3(0, 2.15, 0));
  return { centre, x, y, ahead };
}

export function createSpell(sprites: Sprites) {
  const grid = new PlaneGeometry(2, 2, 12, 12);
  const arch = createCircle(grid);
  const own = createCircle(grid);
  arch.uniforms.uCentre.value.set(...spot(217));
  arch.uniforms.uX.value.set(1.75, 0, 0);
  arch.uniforms.uY.value.set(0, 0, -1.75);
  arch.uniforms.uGround.value = 1;

  const tones = [flat(0xf4f7ff), flat(0xb9ccff), flat(0x5f83ff)];
  const flashTone = flat(0x8fa8ff);
  const white = new Color(1, 1, 1);

  let seen = casts;
  let lastD: number | null = null;
  let spell: Spell | null = null;
  let age = 0;

  const advance = (f: Frame) => {
    if (casts !== seen) {
      seen = casts;
      /* asked for somewhere she has since left: let it go */
      if (lastD === null || Math.abs(f.d - lastD) <= 0.5) {
        /* at the camp she sits, so it opens on the ground round the fire */
        const camp = f.at > 3.5;
        spell = {
          start: f.time,
          d: f.d,
          camp,
          ...(camp
            ? {
                centre: FIRE,
                x: new Vector3(1, 0, 0),
                y: new Vector3(0, 0, -1),
                ahead: new Vector3(0, 0, -1),
              }
            : stand(f.mage, headingAt(f.d))),
        };
      }
    }
    lastD = f.d;
    if (!spell) return;
    /* a still picture holds the finished circle until she moves on */
    age = f.still ? 1.6 : f.time - spell.start;
    if (age > GONE || (f.still && Math.abs(f.d - spell.d) > 0.5)) spell = null;
  };

  const circle = () => {
    own.mesh.visible = !!spell && age < BREAKS + BROKEN;
    if (!spell || !own.mesh.visible) return;
    const { centre, x, y, camp } = spell;
    const size =
      (camp ? CAMP_RADIUS : RADIUS) * (1 + 0.12 * Math.exp(-age * 7));
    const u = own.uniforms;
    u.uCentre.value.copy(centre);
    u.uX.value.copy(x).multiplyScalar(size);
    u.uY.value.copy(y).multiplyScalar(size);
    u.uGround.value = camp ? 1 : 0;
    u.uDraw.value = clamp(age / DRAWN);
    u.uAlpha.value = smooth(0, 0.08, age);
    u.uSpin.value = age * 0.55;
    u.uBreak.value = clamp((age - BREAKS) / BROKEN);
  };

  const sparks = (f: Frame) => {
    if (!spell) return;
    const { centre, x, y, ahead, camp } = spell;
    const eye = f.camera.position;
    /* a flash at the heart as the last line closes */
    const flash = Math.exp(-Math.abs(age - DRAWN) * 9);
    const heart = camp
      ? eye
          .clone()
          .sub(centre)
          .setLength(2.6)
          .add(centre)
          .add(new Vector3(0, 0.6, 0))
      : centre;
    sprites.face(
      heart,
      1.45,
      1.45,
      flashTone,
      flash * 0.55,
      Kind.glow,
      0,
      0.55,
      0.55,
    );
    if (age < BREAKS) return;
    const radius = camp ? CAMP_RADIUS : RADIUS;
    const gold = colourOf(f, 'MAGIC').lerp(white, 0.2);
    SHARDS.forEach((s, i) => {
      const since = age - BREAKS - s.delay;
      if (since < 0) return;
      const from = centre
        .clone()
        .addScaledVector(x, Math.cos(s.angle) * s.radius * radius)
        .addScaledVector(y, Math.sin(s.angle) * s.radius * radius);
      if (camp) from.y = heightAt(from.x, from.z) + 0.1;
      const out = x
        .clone()
        .multiplyScalar(Math.cos(s.angle))
        .addScaledVector(y, Math.sin(s.angle));
      const drag = (1 - Math.exp(-since * 2.4)) / 2.4;
      if (i % 3 === 0) {
        /* sparks fly straight out from the ring, or up from the ground */
        if (camp) out.add(new Vector3(0, 2.2, 0)).normalize();
        const at = from.addScaledVector(out, s.push * drag * 1.3);
        const fade = 1 - since / 0.8;
        if (fade <= 0) return;
        const across = new Vector3()
          .crossVectors(out, eye.clone().sub(at))
          .setLength(0.022 * fade);
        sprites.push(
          at,
          across,
          out.multiplyScalar(0.19 * fade),
          gold,
          1,
          Kind.spark,
        );
        return;
      }
      const at = from.addScaledVector(out, s.push * drag * (camp ? 0.4 : 1));
      if (!camp) {
        at.x += ahead.x * (s.lift - 0.7) * drag;
        at.z += ahead.z * (s.lift - 0.7) * drag;
      }
      const ground = heightAt(at.x, at.z) + 0.05;
      at.y += camp ? (2 + s.lift * 1.6 + s.push) * drag : s.lift * drag;
      at.y -= (since - drag) * (0.95 + s.tone * 0.5);
      const settled = at.y <= ground;
      const aloft = settled ? 0 : smooth(0, 0.5, at.y - ground);
      at.x +=
        Math.sin(since * 3.1 + s.phase) * 0.18 * aloft * smooth(0, 1, since);
      at.y = Math.max(at.y, ground);
      sprites.petal(
        at,
        0.095,
        tones[Math.floor(s.tone * 3)],
        1 - smooth(GONE - 1.4, GONE, age),
        s.phase + (settled ? 0 : since * 3),
        settled ? 0.12 : s.phase + since * 6 * (0.3 + aloft),
      );
    });
  };

  const archCircle = (f: Frame, t: number) => {
    const near = smooth(2.72, 2.98, f.at) * (1 - smooth(214, 224, f.d));
    arch.mesh.visible = near > 0;
    const u = arch.uniforms;
    u.uDraw.value = near;
    u.uAlpha.value = near * lerp(0.92, 1, f.light.night);
    u.uBoost.value = f.light.night;
    u.uSpin.value = t * 0.12;
  };

  return {
    /* what lies on the ground goes down first, under flames and light */
    ground: arch.mesh,
    circle: own.mesh,
    /** True while her circle lies on the ground. */
    update(f: Frame, t: number) {
      advance(f);
      archCircle(f, t);
      circle();
      sparks(f);
      return !!spell?.camp;
    },
  };
}
