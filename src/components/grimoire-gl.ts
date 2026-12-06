import modelUrl from '../assets/grimoire.glb?url';

/*
 * The grimoire, drawn live with WebGL2 from the model built in
 * blender/grimoire.py: the CSS book it replaces, made solid. Every part is
 * the plane it was, hinged at the spine at the same angle, painted with a
 * texture drawn just as its CSS painted it (worn leather with a gold
 * double frame and brass corners, ruled gilt page edges, foxed vellum with
 * code on it), and seen through the same tilt, sway and perspective. The
 * page turns on the same keyframes.
 *
 * Small on purpose (no three.js): one program, nine quads. It draws only
 * while it is on screen and the tab is visible.
 */

/* ---------- the book, in units of --s (see blender/grimoire.py) ---------- */

const W = 1.7;
const H = 1.05;
const PAGE = W / 2;
const RIM = 0.0135; /* the ink outline round a page */
const COVER_RIM = 0.016;
const LEAF_HALF = PAGE / 2;
/* the canvas reaches past the book's box (.float), see .book-gl: left
   -45% width 190%, top -110% height 255% */
const CANVAS_W = 1.9 * W;
const CANVAS_H = 2.55 * H;
const CENTRE_Y = 1.6 / 2.55;
/* .float's perspective */
const PERSPECTIVE = 5;
/* texture pixels per --s */
const TEX = 360;

/* the code on the pages, as [indent, width %, token] lines */
type Tok = 'k' | 's' | 'p';
type Ln = [number, number, Tok];
const LEFT: Ln[] = [
  [0, 46, 'k'],
  [1, 70, 'p'],
  [1, 54, 's'],
  [2, 62, 'p'],
  [2, 40, 'k'],
  [1, 30, 'p'],
  [0, 18, 'k'],
  [0, 0, 'p'],
  [0, 58, 'k'],
  [1, 44, 's'],
];
const RIGHT: Ln[] = [
  [0, 52, 'k'],
  [1, 38, 'p'],
  [1, 64, 's'],
  [2, 48, 'p'],
  [2, 56, 'k'],
  [1, 24, 'p'],
  [0, 0, 'p'],
  [0, 66, 'k'],
  [1, 42, 'p'],
  [0, 20, 'k'],
];

/* ---------- time: the CSS keyframes ---------- */

const cubic = (t: number, a: number, b: number) =>
  3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;

/* cubic-bezier easing, as CSS has it */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  return (x: number) => {
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 20; k++) {
      const mid = (lo + hi) / 2;
      if (cubic(mid, x1, x2) < x) lo = mid;
      else hi = mid;
    }
    return cubic((lo + hi) / 2, y1, y2);
  };
}
const ease = bezier(0.25, 0.1, 0.25, 1);
const easeInOut = bezier(0.42, 0, 0.58, 1);

type Ease = (x: number) => number;
/* a keyframed value: [offset, value, easing out of this key] */
function keyed(keys: [number, number, Ease?][], at: number) {
  for (let i = 1; i < keys.length; i++) {
    const [o1, v1] = keys[i];
    const [o0, v0, e = ease] = keys[i - 1];
    if (at <= o1)
      return v0 + (v1 - v0) * e(o1 > o0 ? (at - o0) / (o1 - o0) : 1);
  }
  return keys[keys.length - 1][1];
}

/* the page turn loops every 7 s, in step with the CSS sparkles that pop
   where it lands (.twinkle-*, whose clock it reads) */
const LOOP = 7000;
const DEG = Math.PI / 180;
const swing = bezier(0.6, 0, 0.25, 1);
/* @keyframes leaf: one continuous swing, a slow peel and a soft landing */
const leafAngle = (p: number) =>
  keyed(
    [
      [0, 16.5],
      [0.55, 16.5, swing],
      [0.75, 163.5],
      [1, 163.5],
    ],
    p,
  ) * DEG;
/* @keyframes bend: the outer half leads as the corner peels, trails
   through the air, and settles as the page lands */
const bendAngle = (p: number) =>
  keyed(
    [
      [0, 0],
      [0.55, 0, easeInOut],
      [0.59, -20, easeInOut],
      [0.65, 18, bezier(0.3, 0, 0.3, 1)],
      [0.75, 0],
      [1, 0],
    ],
    p,
  ) * DEG;
/* @keyframes shade-back: the back of the page in shade until it lands */
const backShade = (p: number) =>
  keyed(
    [
      [0, 0.6],
      [0.62, 0.6],
      [0.75, 0],
      [1, 0],
    ],
    p,
  );
/* @keyframes hover-book (9 s, ease-in-out) as [rotateX, rotateZ] */
function hover(t: number): [number, number] {
  const p = (t % 9000) / 9000;
  const q = easeInOut(p < 0.5 ? p * 2 : (p - 0.5) * 2);
  return p < 0.5 ? [50 - 5 * q, -8 + 6 * q] : [45 + 5 * q, -2 - 6 * q];
}
/* reduced motion: @keyframes ink, the lines fading out one by one and
   writing themselves back (line i starts i * 0.14 s late) */
function inkAt(t: number, i: number) {
  const local = t - i * 140;
  if (local < 0) return 1;
  return keyed(
    [
      [0, 1],
      [0.45, 1, easeInOut],
      [0.55, 0],
      [0.68, 0, easeInOut],
      [0.8, 1],
      [1, 1],
    ],
    (local % LOOP) / LOOP,
  );
}

/* ---------- the model ---------- */

type Part = {
  name: string;
  pos: Float32Array;
  uv: Float32Array;
  index: Uint16Array | Uint32Array;
};

async function loadModel(signal: AbortSignal): Promise<Part[]> {
  const buf = await (await fetch(modelUrl, { signal })).arrayBuffer();
  const view = new DataView(buf);
  const jsonLength = view.getUint32(12, true);
  const gltf = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buf, 20, jsonLength)),
  );
  const bin = 20 + jsonLength + 8;
  const read = (i: number) => {
    const a = gltf.accessors[i];
    const v = gltf.bufferViews[a.bufferView];
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type as 'VEC3'];
    const at = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const n = a.count * size;
    return a.componentType === 5126
      ? new Float32Array(buf.slice(at, at + n * 4))
      : a.componentType === 5125
        ? new Uint32Array(buf.slice(at, at + n * 4))
        : new Uint16Array(buf.slice(at, at + n * 2));
  };
  const parts: Part[] = [];
  for (const mesh of gltf.meshes)
    for (const p of mesh.primitives)
      parts.push({
        name: gltf.materials[p.material].name,
        pos: read(p.attributes.POSITION) as Float32Array,
        uv: read(p.attributes.TEXCOORD_0) as Float32Array,
        index: read(p.indices) as Uint16Array | Uint32Array,
      });
  return parts;
}

/* ---------- the textures, painted as the CSS painted each part ---------- */

const VARS = [
  'cover',
  'cover-hi',
  'cover-trim',
  'brass',
  'brass-hi',
  'gilt',
  'paper',
  'paper-shade',
  'age',
  'foxing',
  'tok-k',
  'tok-s',
  'tok-p',
  'outline',
  'ribbon',
] as const;
type Theme = Record<(typeof VARS)[number], string>;

type Rgba = [number, number, number, number];
function parseColour(s: string): Rgba {
  const n = s.match(/-?[\d.]+(e-?\d+)?/g)?.map((x) => parseFloat(x)) ?? [];
  if (s.trim().startsWith('#')) {
    const h = s.trim().slice(1);
    const v = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
    return [v(0), v(2), v(4), h.length > 6 ? v(6) : 1];
  }
  /* color(srgb r g b / a) is 0-1, rgb() is 0-255 */
  const scale = s.includes('color(') ? 1 : 255;
  return [
    (n[0] ?? 0) / scale,
    (n[1] ?? 0) / scale,
    (n[2] ?? 0) / scale,
    n[3] ?? 1,
  ];
}
/* a colour with its alpha set to 0, for gradients that fade to nothing
   (fading to 'transparent' would darken on the way) */
const clear = (c: string) => {
  const [r, g, b] = parseColour(c);
  return `rgb(${r * 255} ${g * 255} ${b * 255} / 0)`;
};

type Corner = [number, number];
/* a box with per-corner elliptical radii: top-left, top-right,
   bottom-right, bottom-left */
function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  [tl, tr, br, bl]: Corner[],
) {
  g.moveTo(x + tl[0], y);
  g.lineTo(x + w - tr[0], y);
  if (tr[0] > 0)
    g.ellipse(x + w - tr[0], y + tr[1], tr[0], tr[1], 0, -Math.PI / 2, 0);
  g.lineTo(x + w, y + h - br[1]);
  if (br[0] > 0)
    g.ellipse(x + w - br[0], y + h - br[1], br[0], br[1], 0, 0, Math.PI / 2);
  g.lineTo(x + bl[0], y + h);
  if (bl[0] > 0)
    g.ellipse(x + bl[0], y + h - bl[1], bl[0], bl[1], 0, Math.PI / 2, Math.PI);
  g.lineTo(x, y + tl[1]);
  if (tl[0] > 0)
    g.ellipse(x + tl[0], y + tl[1], tl[0], tl[1], 0, Math.PI, Math.PI * 1.5);
  g.closePath();
}
const grow = (r: Corner[], by: number): Corner[] =>
  r.map(([a, b]) =>
    a > 0 ? [Math.max(a + by, 0), Math.max(b + by, 0)] : [0, 0],
  );

/* the element's box on its canvas, the rim round it holding its outline */
type Box = { g: CanvasRenderingContext2D; w: number; h: number; r: Corner[] };
function canvasFor(w: number, h: number, rim: number, k = TEX) {
  const c = document.createElement('canvas');
  c.width = Math.round((w + 2 * rim) * k);
  c.height = Math.round((h + 2 * rim) * k);
  return c;
}
function begin(
  c: HTMLCanvasElement,
  w: number,
  h: number,
  rim: number,
  r: Corner[],
  outline: string,
): Box {
  const g = c.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  g.translate(rim * TEX, rim * TEX);
  const box: Box = {
    g,
    w: w * TEX,
    h: h * TEX,
    r: r.map(([a, b]): Corner => [a * TEX, b * TEX]),
  };
  /* box-shadow: 0 0 0 <rim> var(--outline) */
  g.fillStyle = outline;
  g.beginPath();
  roundRect(
    g,
    -rim * TEX,
    -rim * TEX,
    box.w + 2 * rim * TEX,
    box.h + 2 * rim * TEX,
    grow(box.r, rim * TEX),
  );
  g.fill();
  g.beginPath();
  roundRect(g, 0, 0, box.w, box.h, box.r);
  g.clip();
  return box;
}
/* radial-gradient(<rx> <ry> at <x> <y>, colour, transparent), all as
   fractions of the box */
function spot(b: Box, x: number, y: number, rx: number, ry: number, c: string) {
  const { g } = b;
  g.save();
  g.translate(x * b.w, y * b.h);
  g.scale(rx * b.w, ry * b.h);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  grad.addColorStop(0, c);
  grad.addColorStop(1, clear(c));
  g.fillStyle = grad;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}
/* box-shadow: inset 0 0 <blur> colour */
function innerShadow(b: Box, blur: number, c: string, r: Corner[]) {
  const { g } = b;
  const far = 20000;
  g.save();
  g.shadowColor = c;
  g.shadowBlur = blur;
  g.shadowOffsetX = far;
  g.translate(-far, 0);
  g.beginPath();
  g.rect(-b.w, -b.h, b.w * 3, b.h * 3);
  roundRect(g, 0, 0, b.w, b.h, r);
  g.fillStyle = '#000';
  g.fill('evenodd');
  g.restore();
}
/* box-shadow: inset 0 0 0 <width> colour: a band inside the border */
function band(b: Box, width: number, c: string) {
  const { g } = b;
  g.beginPath();
  roundRect(g, 0, 0, b.w, b.h, b.r);
  roundRect(
    g,
    width,
    width,
    b.w - 2 * width,
    b.h - 2 * width,
    grow(b.r, -width),
  );
  g.fillStyle = c;
  g.fill('evenodd');
}
/* linear-gradient(<angle>, stops) over the box */
function linear(b: Box, deg: number, stops: [number, string][]) {
  const a = deg * DEG;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const len = Math.abs(b.w * dx) + Math.abs(b.h * dy);
  const x0 = b.w / 2 - (dx * len) / 2;
  const y0 = b.h / 2 - (dy * len) / 2;
  const grad = b.g.createLinearGradient(x0, y0, x0 + dx * len, y0 + dy * len);
  for (const [o, c] of stops) grad.addColorStop(o, c);
  b.g.fillStyle = grad;
  b.g.fillRect(0, 0, b.w, b.h);
}
/* rounded on the outer corners only: the left side's are its left ones */
function outer(side: 'l' | 'r', w: number, h: number): Corner[] {
  const o: Corner = [0.07 * w, 0.05 * h];
  const z: Corner = [0, 0];
  return side === 'l' ? [o, z, z, o] : [z, o, o, z];
}

/* .cover: worn leather, scuffed lighter where hands have held it for
   centuries, a gold-tooled double frame, and brass guards on the outer
   corners */
function paintCover(c: HTMLCanvasElement, side: 'l' | 'r', t: Theme) {
  const w = 0.54 * W;
  const h = 1.16 * H;
  const b = begin(c, w, h, COVER_RIM, outer(side, w, h), t.outline);
  const { g } = b;
  g.fillStyle = t.cover;
  g.fillRect(0, 0, b.w, b.h);
  spot(b, 0.7, 0.8, 0.5, 0.3, t['cover-hi']);
  spot(b, 0.3, 0.3, 0.6, 0.4, t['cover-hi']);
  innerShadow(b, 0.12 * TEX, 'rgb(0 0 0 / 0.45)', b.r);
  band(b, 0.062 * TEX, t['cover-trim']);
  band(b, 0.055 * TEX, t.cover);
  band(b, 0.04 * TEX, t['cover-trim']);
  band(b, 0.03 * TEX, t.cover);
  const stops: [number, string][] = [
    [0, t.brass],
    [0.07, t.brass],
    [0.07, t['brass-hi']],
    [0.085, t['brass-hi']],
    [0.085, t.outline],
    [0.095, t.outline],
    [0.095, clear(t.outline)],
    [1, clear(t.outline)],
  ];
  for (const deg of side === 'l' ? [135, 45] : [225, 315])
    linear(b, deg, stops);
}

/* .stack: the page block's edges are gilt, ruled leaf by leaf (a line
   every 3 CSS pixels; `s` is --s in CSS pixels) */
function paintStack(
  c: HTMLCanvasElement,
  side: 'l' | 'r',
  t: Theme,
  s: number,
) {
  const w = 0.505 * W;
  const h = 1.01 * H;
  const b = begin(c, w, h, RIM, outer(side, w, h), t.outline);
  const { g } = b;
  g.fillStyle = t.gilt;
  g.fillRect(0, 0, b.w, b.h);
  const px = TEX / s;
  g.fillStyle = 'rgb(120 70 10 / 0.35)';
  for (let y = 2 * px; y < b.h; y += 3 * px) g.fillRect(0, y, b.w, px);
}

/* .page and its .sheet: old vellum, foxed with spots and browned toward
   its edges, a hard shadow band at the spine, and the code */
function paintPage(
  c: HTMLCanvasElement,
  side: 'l' | 'r',
  t: Theme,
  inked: (i: number) => number,
) {
  const w = PAGE;
  const h = H;
  const b = begin(c, w, h, RIM, outer(side, w, h), t.outline);
  const { g } = b;
  g.fillStyle = t.paper;
  g.fillRect(0, 0, b.w, b.h);
  g.fillStyle = t['paper-shade'];
  g.fillRect(side === 'l' ? b.w * 0.88 : 0, 0, b.w * 0.12, b.h);
  spot(b, 0.88, 0.92, 0.18, 0.12, t.foxing);
  spot(b, 0.84, 0.64, 0.03, 0.02, t.foxing);
  spot(b, 0.3, 0.82, 0.06, 0.04, t.foxing);
  spot(b, 0.72, 0.18, 0.04, 0.03, t.foxing);
  innerShadow(b, 0.14 * TEX, t.age, [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ]);

  /* the content: padding 10% 9% (of the page's width) */
  const k = TEX;
  const cw = w * 0.82 * k;
  const x0 = w * 0.09 * k;
  let y = w * 0.1 * k;
  if (side === 'l') {
    const sz = 0.12 * k;
    const sx = x0 + (cw - sz) / 2;
    const star = [
      [50, 0],
      [60, 40],
      [100, 50],
      [60, 60],
      [50, 100],
      [40, 60],
      [0, 50],
      [40, 40],
    ];
    g.save();
    g.globalAlpha = inked(0);
    g.fillStyle = t.gilt;
    g.beginPath();
    for (const [px, py] of star)
      g.lineTo(sx + (px / 100) * sz, y + (py / 100) * sz);
    g.fill();
    g.restore();
    y += sz + 0.05 * k;
  }
  const lines = side === 'l' ? LEFT : RIGHT;
  lines.forEach(([indent, width, token], i) => {
    const lw = (width / 100) * cw;
    const lh = 0.026 * k;
    if (lw > 0) {
      g.save();
      g.globalAlpha = 0.88 * inked(i + (side === 'r' ? LEFT.length + 1 : 1));
      g.fillStyle = t[`tok-${token}`];
      g.beginPath();
      roundRect(g, x0 + indent * 0.1 * cw, y, lw, lh, [
        [0.4 * lw, 0.4 * lh],
        [0.6 * lw, 0.6 * lh],
        [0.5 * lw, 0.5 * lh],
        [0.5 * lw, 0.5 * lh],
      ]);
      g.fill();
      g.restore();
    }
    y += lh + 0.038 * k;
  });
}

/* .ribbon: silk, a little darker on its far side, cut to a swallowtail */
function paintRibbon(c: HTMLCanvasElement, t: Theme) {
  const g = c.getContext('2d')!;
  const w = c.width;
  const h = c.height;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  const [r, gr, bl] = parseColour(t.ribbon);
  const grad = g.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, t.ribbon);
  grad.addColorStop(1, `rgb(${r * 153} ${gr * 153} ${bl * 153})`);
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  g.lineTo(w, h);
  g.lineTo(w / 2, h * 0.94);
  g.lineTo(0, h);
  g.fill();
}

/* ---------- shaders ---------- */

const f = (n: number) => n.toFixed(5);

const VERT = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
uniform int uKind;
uniform vec2 uBook, uLeaf;
out vec2 vUv, vLeaf;

/* CSS rotations: y runs down and z toward the viewer */
vec3 rotY(vec3 p, float a) {
  return vec3(p.x * cos(a) + p.z * sin(a), p.y, -p.x * sin(a) + p.z * cos(a));
}
vec3 rotX(vec3 p, float a) {
  return vec3(p.x, p.y * cos(a) - p.z * sin(a), p.y * sin(a) + p.z * cos(a));
}
vec3 rotZ(vec3 p, float a) {
  return vec3(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a), p.z);
}

void main() {
  /* the model's (x, y, z) is the book's (x, -y, z) */
  vec3 p = vec3(aPos.x, -aPos.y, aPos.z);
  vUv = aUv;
  vLeaf = p.xy;
  if (uKind > 0) {
    /* the leaf: .leaf-out bends at the middle, then the whole leaf swings
       about the spine */
    vec3 mid = vec3(${f(LEAF_HALF)}, 0.0, 0.0);
    if (uKind == 2) p = rotY(p - mid, uLeaf.y) + mid;
    p = rotY(p, -uLeaf.x);
  }
  /* .book: rotateX() rotateZ() about its centre, then .float's perspective
     about its centre, then the canvas round it */
  p = rotX(rotZ(p, uBook.y), uBook.x);
  float w = 1.0 - p.z / ${f(PERSPECTIVE)};
  vec2 ndc = vec2(p.x / ${f(CANVAS_W / 2)}, ${f(1 - 2 * CENTRE_Y)} * w - p.y * ${f(2 / CANVAS_H)});
  gl_Position = vec4(ndc, -p.z * 0.3, w);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv, vLeaf;
uniform int uKind;
uniform sampler2D uTex, uBack;
uniform float uShade;
uniform vec3 uPaperShade;
out vec4 color;

void main() {
  vec4 c;
  if (uKind > 0) {
    /* the leaf: its front is the right page and its back the left one,
       as the page beneath it at either end of the turn */
    float u = (vLeaf.x + ${f(RIM)}) / ${f(PAGE + 2 * RIM)};
    float v = (vLeaf.y + ${f(H / 2 + RIM)}) / ${f(H + 2 * RIM)};
    /* (the book space mirrors y, so its front is the side GL calls back) */
    if (!gl_FrontFacing) {
      c = texture(uTex, vec2(u, v));
    } else {
      c = texture(uBack, vec2(1.0 - u, v));
      /* the back turns away from the light: one hard cel shade over the
         page itself (inside its round outer corners), not its outline */
      vec2 q = vec2(vLeaf.x, abs(vLeaf.y));
      vec2 r = vec2(${f(0.07 * PAGE)}, ${f(0.05 * H)});
      vec2 k = max(q - vec2(${f(PAGE)}, ${f(H / 2)}) + r, 0.0) / r;
      float inside = step(q.x, ${f(PAGE)}) * step(q.y, ${f(H / 2)}) * step(dot(k, k), 1.0);
      c.rgb = mix(c.rgb, uPaperShade * c.a, uShade * inside);
    }
  } else {
    c = texture(uTex, vUv);
  }
  if (c.a < 0.004) discard;
  color = c;
}`;

/* ---------- GPU ---------- */

type Mesh = {
  name: string;
  vao: WebGLVertexArrayObject;
  count: number;
  type: number;
  kind: number;
};
type Gpu = {
  u: Record<string, WebGLUniformLocation | null>;
  meshes: Mesh[];
  tex: Record<string, WebGLTexture>;
};

/* back to front, roughly: the parts drawn later win where they meet at
   the spine */
const ORDER = [
  'cover-l',
  'cover-r',
  'stack-l',
  'stack-r',
  'page-l',
  'page-r',
  'ribbon',
  'leaf-in',
  'leaf-out',
];
const PAINTED = [
  'cover-l',
  'cover-r',
  'stack-l',
  'stack-r',
  'page-l',
  'page-r',
  'ribbon',
] as const;

function upload(gl: WebGL2RenderingContext, parts: Part[]): Gpu {
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
    return sh;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
  gl.useProgram(prog);
  const u = new Proxy({} as Record<string, WebGLUniformLocation | null>, {
    get: (cache, k: string) =>
      k in cache ? cache[k] : (cache[k] = gl.getUniformLocation(prog, k)),
  });
  gl.uniform1i(u.uTex, 0);
  gl.uniform1i(u.uBack, 1);

  const meshes = parts
    .map((part): Mesh => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      const attr = (loc: number, data: Float32Array, size: number) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      };
      attr(0, part.pos, 3);
      attr(1, part.uv, 2);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, part.index, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return {
        name: part.name,
        vao,
        count: part.index.length,
        type:
          part.index instanceof Uint32Array
            ? gl.UNSIGNED_INT
            : gl.UNSIGNED_SHORT,
        kind: part.name === 'leaf-in' ? 1 : part.name === 'leaf-out' ? 2 : 0,
      };
    })
    .toSorted((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name));

  const tex = {} as Record<string, WebGLTexture>;
  for (const name of PAINTED) tex[name] = gl.createTexture()!;

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  return { u, meshes, tex };
}

function setTexture(
  gl: WebGL2RenderingContext,
  t: WebGLTexture,
  c: HTMLCanvasElement,
) {
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/* ---------- mount ---------- */

/**
 * Draws the book into `canvas` (inside `host`, whose CSS holds its
 * colours). Calls onReady after the first frame, or onFail if the model
 * can't be drawn; returns the cleanup, or null without WebGL2.
 */
export function mountGrimoire(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  onReady: () => void,
  onFail: () => void,
): (() => void) | null {
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
  });
  if (!context || context.isContextLost()) return null;
  const gl: WebGL2RenderingContext = context;

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const abort = new AbortController();
  let raf = 0;
  let onScreen = true;
  let stopped = false;
  let ready = false;
  let parts: Part[] | null = null;
  let gpu: Gpu | null = null;

  /* ---------- the textures ---------- */
  const canvases: Record<(typeof PAINTED)[number], HTMLCanvasElement> = {
    'cover-l': canvasFor(0.54 * W, 1.16 * H, COVER_RIM),
    'cover-r': canvasFor(0.54 * W, 1.16 * H, COVER_RIM),
    'stack-l': canvasFor(0.505 * W, 1.01 * H, RIM),
    'stack-r': canvasFor(0.505 * W, 1.01 * H, RIM),
    'page-l': canvasFor(PAGE, H, RIM),
    'page-r': canvasFor(PAGE, H, RIM),
    ribbon: canvasFor(0.026 * W, 0.28 * H, 0, TEX * 2),
  };
  let theme = {} as Theme;
  let paperShade: Rgba = [0, 0, 0, 1];
  /* --s in CSS pixels, for the gilt's rules */
  let s = 90;
  let painted = '';
  let inked = '';
  const readTheme = () => {
    const css = getComputedStyle(host);
    const next = {} as Theme;
    for (const v of VARS) next[v] = css.getPropertyValue(`--${v}`).trim();
    theme = next;
    paperShade = parseColour(next['paper-shade']);
  };
  /* repaint what changed: everything on a new theme or size, the pages
     alone as their ink fades (reduced motion) */
  const paint = (g: Gpu, t: number) => {
    const key = `${JSON.stringify(theme)}${s.toFixed(1)}`;
    const ink = still
      ? (i: number) => Math.round(inkAt(t, i) * 40) / 40
      : () => 1;
    const inkKey = still
      ? Array.from({ length: 21 }, (_, i) => ink(i)).join()
      : '';
    const all = key !== painted;
    if (all) {
      paintCover(canvases['cover-l'], 'l', theme);
      paintCover(canvases['cover-r'], 'r', theme);
      paintStack(canvases['stack-l'], 'l', theme, s);
      paintStack(canvases['stack-r'], 'r', theme, s);
      paintRibbon(canvases.ribbon, theme);
      for (const name of [
        'cover-l',
        'cover-r',
        'stack-l',
        'stack-r',
        'ribbon',
      ] as const)
        setTexture(gl, g.tex[name], canvases[name]);
      painted = key;
    }
    if (all || inkKey !== inked) {
      paintPage(canvases['page-l'], 'l', theme, ink);
      paintPage(canvases['page-r'], 'r', theme, ink);
      setTexture(gl, g.tex['page-l'], canvases['page-l']);
      setTexture(gl, g.tex['page-r'], canvases['page-r']);
      inked = inkKey;
    }
  };
  readTheme();
  /* the colours are registered CSS properties that ease over 0.8 s on a
     theme switch: read them every frame until they settle */
  let readUntil = 0;
  const themeWatch = new MutationObserver(() => {
    readUntil = performance.now() + 1000;
    wake();
  });
  themeWatch.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  /* ---------- size, visibility and the context ---------- */
  /* the canvas size comes from the observer, never from reading layout in
     a frame: the parallax restyles the page on every pointer move, and a
     layout read would force that whole page to recalculate each frame */
  const resize = (entry: ResizeObserverEntry) => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const box = entry.contentBoxSize[0];
    s = box.inlineSize / CANVAS_W;
    const w = Math.round(box.inlineSize * dpr);
    const h = Math.round(box.blockSize * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  };
  const sizeWatch = new ResizeObserver(([entry]) => {
    resize(entry);
    wake();
  });
  sizeWatch.observe(canvas);
  const seen = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    wake();
  });
  seen.observe(canvas);
  const onVisibility = () => wake();
  document.addEventListener('visibilitychange', onVisibility);

  const build = () => {
    if (!parts || stopped || gl.isContextLost()) return;
    try {
      gpu = upload(gl, parts);
      painted = '';
      inked = '';
      wake();
    } catch (e) {
      console.error(e);
      onFail();
    }
  };
  const lost = (e: Event) => {
    e.preventDefault();
    gpu = null;
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', build);

  function wake() {
    if (!raf && !stopped && gpu && onScreen && !document.hidden)
      raf = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    raf = 0;
    if (!gpu || stopped) return;
    draw(gpu, now);
    if (!ready) {
      ready = true;
      onReady();
    }
    wake();
  }

  /* the book keeps time with the CSS animations around it, which all start
     with the page. Their start is read once: asking a CSS animation for its
     time makes the browser restyle the page there and then, which the
     parallax makes expensive, so every frame then counts from the frame's
     own timestamp (on the same timeline) */
  let start: number | null = null;
  const clock = (now: number) => {
    if (start === null) {
      const a = host.querySelector('.twinkle-a')?.getAnimations()[0];
      start = typeof a?.startTime === 'number' ? a.startTime : now;
    }
    return now - start;
  };

  /* ---------- a frame ---------- */
  function draw(g: Gpu, now: number) {
    if (now < readUntil) readTheme();
    const w = canvas.width;
    const h = canvas.height;
    if (!w || !h) return;
    const t = clock(now);
    paint(g, t);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const [rx, rz] = still ? [50, -6] : hover(t);
    const phase = (t % LOOP) / LOOP;
    gl.uniform2f(g.u.uBook, rx * DEG, rz * DEG);
    gl.uniform2f(g.u.uLeaf, leafAngle(phase), bendAngle(phase));
    gl.uniform1f(g.u.uShade, backShade(phase));
    gl.uniform3f(g.u.uPaperShade, paperShade[0], paperShade[1], paperShade[2]);

    for (const m of g.meshes) {
      /* reduced motion: no page turn */
      if (m.kind && still) continue;
      gl.uniform1i(g.u.uKind, m.kind);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, g.tex[m.kind ? 'page-r' : m.name]);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, g.tex['page-l']);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.count, m.type, 0);
    }
    gl.bindVertexArray(null);
  }

  loadModel(abort.signal)
    .then((p) => {
      parts = p;
      build();
    })
    .catch((e) => {
      if (abort.signal.aborted) return;
      console.error(e);
      onFail();
    });

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    abort.abort();
    themeWatch.disconnect();
    sizeWatch.disconnect();
    seen.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', build);
  };
}
