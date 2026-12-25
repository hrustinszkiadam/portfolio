import {
  Color,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearSRGBColorSpace,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Vector3,
  type PerspectiveCamera,
  type ShaderMaterialParameters,
} from 'three';
import { celMaterial } from './cel';
import type { Frame } from './layer';
import { SLOTS, type Slot } from './palette';

/*
 * Small things in the air: one instanced quad each, whose fragment shader paints
 * a shape by kind. All output is premultiplied, and depth is only read.
 */

export const Kind = {
  glow: 0,
  petal: 1,
  seed: 2,
  puff: 3,
  flame: 4,
  spark: 5,
  shaft: 6,
  halo: 7,
  pool: 8,
} as const;
type Kind = (typeof Kind)[keyof typeof Kind];

/** A colour that reaches the screen as written. */
export const flat = (hex: number) =>
  new Color().setHex(hex, LinearSRGBColorSpace);
export const colourOf = (f: Frame, slot: Slot) =>
  new Color().fromArray(f.light.colours, SLOTS.indexOf(slot) * 4);

/** A paint for what floats: blended over the picture, hiding nothing. */
export const airMaterial = (parameters: ShaderMaterialParameters) =>
  celMaterial({
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    side: DoubleSide,
    forceSinglePass: true,
    ...parameters,
  });

const VERTEX = `
in vec3 centre;
in vec3 ax;
in vec3 ay;
in vec4 colour;
in vec4 params; // kind and three numbers of its own
out vec2 vUv;
out vec3 wp;
out vec4 col;
out vec4 prm;
void main() {
  vUv = position.xy;
  col = colour;
  prm = params;
  wp = centre + ax * position.x + ay * position.y;
  gl_Position = project(wp);
}`;

const FRAGMENT = `
in vec2 vUv;
in vec3 wp;
in vec4 col;
in vec4 prm;
float inside(float d) { return 1.0 - cut(0.0, d); }

/* a tongue of flame: h 0 at the base, 1 at the tip */
float tongue(vec2 p, float wide, float tall, float phase) {
  float h = (p.y + 1.0) * 0.5 / tall;
  float sway = (sin(h * 6.5 - phase * 2.1) * 0.22 + sin(h * 12.0 - phase * 3.7) * 0.09) * h * min(wide * 2.2, 1.0);
  float body = wide * pow(max(1.0 - h, 0.0), 0.75) * sqrt(clamp(h * 3.5, 0.0, 1.0));
  return max(abs(p.x - sway) - body, max(h - 1.0, -h));
}
float puffShape(vec2 p, float v) {
  float d = length(p - vec2(0.0, -0.05)) - 0.62;
  d = min(d, length(p - vec2(-0.45, -0.18 + v * 0.1)) - 0.42);
  d = min(d, length(p - vec2(0.44, -0.12 - v * 0.1)) - 0.45);
  return min(d, length(p - vec2(0.08 + v * 0.2, 0.34)) - 0.45);
}

void main() {
  vec2 uv = vUv;
  int kind = int(prm.x + 0.5);
  bool peeled = uPeek > 0.0 && gl_FragCoord.x > uPeek;
  float r = length(uv);
  vec3 c = col.rgb;
  float a = 0.0;
  if (kind == ${Kind.glow}) {
    if (peeled) discard;
    float core = inside(r - prm.y);
    float near = inside(r - prm.z), far = inside(r - 1.0);
    float ring = prm.w * (near * 0.55 + far * 0.45);
    vec3 hot = mix(col.rgb, vec3(1.0, 0.98, 0.9), 0.75);
    outColor = vec4(mix(col.rgb * ring, hot, core), mix(ring * 0.45, 1.0, core)) * col.a;
    return;
  }
  if (kind == ${Kind.halo}) {
    /* two flat rings round a lamp, the outer one warmer */
    if (peeled) discard;
    float near = inside(r - prm.y) * 0.55, far = inside(r - 1.0) * 0.45;
    vec3 warm = mix(col.rgb, vec3(1.0, 0.6, 0.235), prm.w);
    outColor = vec4(col.rgb * near + warm * far, (near + far) * 0.45) * prm.z * col.a;
    return;
  }
  if (kind == ${Kind.shaft}) {
    if (peeled) discard;
    float wide = mix(1.0, 0.55, uv.y * 0.5 + 0.5);
    /* the foot closes in a half round, as the pool it stands in does */
    float low = max(-0.76 - uv.y, 0.0) / 0.24;
    float edge = inside(length(vec2(uv.x / wide, low)) - 1.0);
    float inner = inside(length(vec2((uv.x - wide * 0.2) / (wide * 0.4), low)) - 1.0);
    a = col.a * edge * (0.65 + 0.35 * inner) * (1.0 - smoothstep(0.5, 1.0, uv.y));
    outColor = vec4(c * a, a * 0.55);
    return;
  }
  if (kind == ${Kind.pool}) {
    if (peeled) discard;
    a = col.a * (0.6 * inside(r - 1.0) + 0.4 * inside(r - 0.62));
    outColor = vec4(c * a, a * 0.55);
    return;
  }
  if (kind == ${Kind.petal}) {
    vec2 p = vec2(uv.x * (1.35 - 0.45 * uv.y), uv.y);
    float d = max(length(p) - 1.0, 0.34 - length(uv - vec2(0.0, 1.12)));
    a = inside(d);
    c *= mix(1.0, 0.84, cut(uv.y * 0.18, uv.x));
  } else if (kind == ${Kind.seed} && prm.y > 0.5) {
    a = inside(r - 0.67);
  } else if (kind == ${Kind.seed}) {
    /* a dandelion seed: a crown of fine hairs over a stalk and the seed */
    vec2 p = uv - vec2(0.0, 0.2);
    float len = length(p);
    float fan = atan(p.x, p.y);
    float hair = abs(sin(fan * 4.0)) * len / 4.0 - 0.028;
    hair = max(hair, max(len - 0.76, abs(fan) - 1.62));
    float tip = abs(fan) < 1.62 ? length(vec2(abs(sin(fan * 4.0)) * len / 4.0, len - 0.72)) - 0.075 : 1.0;
    float stalk = max(abs(p.x) - 0.03, abs(p.y + 0.42) - 0.42);
    float grain = length((uv - vec2(0.0, -0.7)) * vec2(2.2, 1.0)) - 0.2;
    a = max(max(inside(hair), inside(tip)), max(inside(stalk), inside(grain)));
    c = mix(c, c * vec3(0.62, 0.48, 0.36), inside(grain));
  } else if (kind == ${Kind.puff}) {
    float d = puffShape(uv, prm.y);
    /* an old puff is eaten from inside and below before it goes */
    d = max(d, prm.z * 0.9 - length(uv - vec2(0.3 * prm.y, -0.55)));
    a = inside(d);
    c *= mix(vec3(0.8, 0.8, 0.93), vec3(1.0), inside(puffShape(uv - vec2(-0.14, 0.24), prm.y)));
  } else if (kind == ${Kind.flame}) {
    float outer = min(tongue(uv, 0.72, 0.86, prm.y),
                      tongue(uv - vec2(-0.47, 0.3), 0.26, 0.6, prm.y + 2.0));
    outer = min(outer, tongue(uv - vec2(0.5, 0.24), 0.2, 0.46, prm.y + 4.1));
    /* the embers' bed joins the lifted tongues to the middle one */
    outer = min(outer, (length((uv - vec2(0.0, -0.68)) / vec2(0.6, 0.3)) - 1.0) * 0.3);
    /* now and then a lick comes away above the tip */
    if (prm.z > 0.0) {
      /* a plain drop: swayed like the tongues it turns into a zigzag */
      vec2 q = uv - vec2(0.06 + (uv.y - prm.z) * 0.35, prm.z);
      float h = q.y / 0.24;
      float body = 0.13 * pow(max(1.0 - h, 0.0), 0.75) * sqrt(clamp(h * 3.5, 0.0, 1.0));
      outer = min(outer, max(abs(q.x) - body, max(h - 1.0, -h)));
    }
    float mid = tongue(uv - vec2(0.02, 0.04), 0.5, 0.6, prm.y + 0.9);
    float heart = tongue(uv - vec2(0.0, 0.08), 0.28, 0.36, prm.y + 1.7);
    a = inside(outer);
    c = mix(vec3(0.95, 0.42, 0.16), vec3(1.0, 0.74, 0.24), inside(mid));
    c = mix(c, vec3(1.0, 0.95, 0.77), inside(heart));
  } else {
    a = inside(abs(uv.x) + abs(uv.y) - 1.0);
  }
  a *= col.a;
  if (a < 0.004) discard;
  bool glowing = kind == ${Kind.flame} || kind == ${Kind.spark};
  outColor = (glowing && !peeled ? vec4(c, 1.0) : finish(c, wp)) * a;
}`;

/* what the back of a petal is dimmed by */
const BACK = new Color(0.82, 0.78, 0.9);
const SIZES = { centre: 3, ax: 3, ay: 3, colour: 4, params: 4 };
const STRIDE = 17;

export const spriteMaterial = () =>
  airMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT });

/**
 * A batch of up to `capacity` sprites, filled anew each frame between clear()
 * and commit(), and drawn in the order they were pushed.
 */
export function createSprites(
  capacity: number,
  material: ReturnType<typeof spriteMaterial>,
) {
  const data = new Float32Array(capacity * STRIDE);
  const buffer = new InstancedInterleavedBuffer(data, STRIDE);
  buffer.setUsage(DynamicDrawUsage);
  const quad = new PlaneGeometry(2, 2);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.getAttribute('position'));
  let offset = 0;
  for (const [name, size] of Object.entries(SIZES)) {
    geometry.setAttribute(
      name,
      new InterleavedBufferAttribute(buffer, size, offset),
    );
    offset += size;
  }
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;

  /* the camera's own axes, for sprites that face it */
  const right = new Vector3();
  const up = new Vector3();
  const eye = new Vector3();
  const ax = new Vector3();
  const ay = new Vector3();
  const facing = new Vector3();
  const toEye = new Vector3();
  const shade = new Color();
  let count = 0;

  const push = (
    centre: Vector3,
    x: Vector3,
    y: Vector3,
    colour: Color,
    alpha: number,
    kind: Kind,
    a = 0,
    b = 0,
    c = 0,
  ) => {
    if (count >= capacity || alpha <= 0.01) return;
    const o = count++ * STRIDE;
    centre.toArray(data, o);
    x.toArray(data, o + 3);
    y.toArray(data, o + 6);
    colour.toArray(data, o + 9);
    data[o + 12] = alpha;
    data[o + 13] = kind;
    data[o + 14] = a;
    data[o + 15] = b;
    data[o + 16] = c;
  };

  return {
    mesh,
    push,
    clear(camera: PerspectiveCamera) {
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      eye.copy(camera.position);
      count = 0;
    },
    /** A sprite that faces the camera, `tilt` radians from upright. */
    face(
      centre: Vector3,
      wide: number,
      tall: number,
      colour: Color,
      alpha: number,
      kind: Kind,
      a = 0,
      b = 0,
      c = 0,
      tilt = 0,
    ) {
      const sin = Math.sin(tilt);
      const cos = Math.cos(tilt);
      ax.copy(right).multiplyScalar(cos).addScaledVector(up, -sin);
      ay.copy(up).multiplyScalar(cos).addScaledVector(right, sin);
      ax.multiplyScalar(wide);
      ay.multiplyScalar(tall);
      push(centre, ax, ay, colour, alpha, kind, a, b, c);
    },
    /** A petal tumbling: its plane turns about two axes, and its back is darker. */
    petal(
      at: Vector3,
      size: number,
      colour: Color,
      alpha: number,
      yaw: number,
      roll: number,
    ) {
      ax.set(Math.cos(yaw), Math.sin(roll) * 0.6, Math.sin(yaw));
      ay.set(
        -Math.sin(yaw) * Math.cos(roll),
        Math.sin(roll),
        Math.cos(yaw) * Math.cos(roll),
      ).normalize();
      facing.crossVectors(ax, ay);
      shade.copy(colour);
      if (facing.dot(toEye.copy(eye).sub(at)) <= 0) shade.multiply(BACK);
      ax.normalize().multiplyScalar(size * 0.72);
      ay.multiplyScalar(size);
      push(at, ax, ay, shade, alpha, Kind.petal);
    },
    commit() {
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, count * STRIDE);
      buffer.needsUpdate = true;
    },
  };
}

export type Sprites = ReturnType<typeof createSprites>;
