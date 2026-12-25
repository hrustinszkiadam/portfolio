// Bakes the sky's cumulus into src/assets/clouds.webp. Run: node scripts/clouds.mjs (needs cwebp).
// Red: the normal's x; green: the light that does not depend on the sun's side; blue: distance
// inside the outline. src/world/sky.ts cuts these into tones.
import { execFileSync } from 'node:child_process';
import { rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from '../src/world/math.ts';

const CELL = { w: 896, h: 448 };
const SPREAD = 8;
const OVER = 2;

/* each cloud: [x, y, radius, depth] of its masses in a box 2 wide and 1 high, y up */
const SHAPES = [
  // one tall tower
  [
    [0.98, 0.24, 0.29, 0],
    [1.06, 0.5, 0.22, 0.03],
    [1.0, 0.73, 0.17, 0.05],
    [0.58, 0.24, 0.2, 0.08],
    [0.3, 0.16, 0.12, 0.12],
    [1.46, 0.22, 0.19, 0.07],
    [1.74, 0.14, 0.11, 0.1],
  ],
  // two heads of different height
  [
    [0.55, 0.3, 0.27, 0.02],
    [0.5, 0.55, 0.19, 0.05],
    [1.36, 0.34, 0.29, 0],
    [1.45, 0.64, 0.23, 0.04],
    [0.95, 0.2, 0.2, 0.1],
    [0.2, 0.15, 0.12, 0.12],
    [1.78, 0.17, 0.14, 0.08],
  ],
  // a long low bank with one head far to the side
  [
    [0.33, 0.2, 0.17, 0.08],
    [0.66, 0.24, 0.22, 0.04],
    [1.05, 0.2, 0.2, 0.1],
    [1.42, 0.3, 0.27, 0],
    [1.5, 0.52, 0.17, 0.05],
    [1.79, 0.16, 0.13, 0.12],
    [0.11, 0.12, 0.08, 0.14],
  ],
  // a tower that overhangs to one side
  [
    [1.25, 0.22, 0.27, 0],
    [1.08, 0.46, 0.2, 0.04],
    [0.82, 0.66, 0.24, 0.05],
    [0.52, 0.72, 0.13, 0.03],
    [1.6, 0.2, 0.17, 0.08],
    [0.82, 0.16, 0.16, 0.12],
  ],
  // steps climbing to the right
  [
    [0.24, 0.15, 0.12, 0.14],
    [0.54, 0.22, 0.19, 0.1],
    [0.9, 0.33, 0.24, 0.06],
    [1.28, 0.46, 0.27, 0.02],
    [1.6, 0.62, 0.22, 0],
    [1.5, 0.22, 0.24, 0.09],
    [1.83, 0.3, 0.13, 0.04],
  ],
  // a single round heap
  [
    [1.0, 0.36, 0.4, 0],
    [0.55, 0.2, 0.18, 0.1],
    [1.48, 0.22, 0.2, 0.08],
    [1.2, 0.64, 0.14, 0.02],
    [0.3, 0.13, 0.09, 0.14],
    [1.73, 0.13, 0.1, 0.12],
  ],
];

/* dabs: overlapping flat discs that each hold one normal, so every tone edge is an arc */
function dabs(masses, seed) {
  const rand = rng(seed);
  const between = (a, b) => a + rand() * (b - a);
  const balls = [];
  for (const [x, y, r, z] of masses) {
    const add = (angle, far, size) => {
      const bx = x + Math.cos(angle) * far * r;
      const by = y + Math.sin(angle) * far * r;
      const bz = z + Math.sqrt(Math.max(1 - far * far, 0)) * r * 0.8;
      const gx = (bx - x) / r;
      const gy = (by - y) / r;
      const gz = Math.sqrt(Math.max(1 - gx * gx - gy * gy, 0));
      /* stacked by the height of its crown, not intersected like a ball */
      const dab = {
        x: bx,
        y: by,
        z: bz + size * r,
        r: size * r,
        gx,
        gy,
        gz,
        round: 0.1,
      };
      balls.push({ ...dab, high: by });
      return dab;
    };
    /* one large quiet shape: three uneven lobes of one tone, rimmed by arcs of mixed size */
    const calm = (angle, far, size) => {
      const big = add(angle, far, size);
      balls.at(-1).round = 0;
      big.round = 0;
      const lean = between(-0.5, 0.5);
      const lobes = [
        [0, 0, 1],
        [Math.cos(lean) * 0.7, Math.sin(lean) * 0.7, between(0.6, 0.78)],
        [-Math.cos(lean) * 0.75, between(-0.35, 0.1), between(0.5, 0.66)],
      ];
      for (const [lx, ly, lr] of lobes) {
        const cx = big.x + lx * big.r;
        const cy = big.y + ly * big.r;
        const radius = big.r * lr;
        balls.push({ ...big, x: cx, y: cy, r: radius, high: big.y });
        for (let turn = 0; turn < Math.PI * 2;) {
          const arc = 0.1 + 0.3 * rand() ** 1.6;
          turn += arc * 1.1;
          balls.push({
            ...big,
            x: cx + Math.cos(turn) * radius * (1 - arc * 0.45),
            y: cy + Math.sin(turn) * radius * (1 - arc * 0.45),
            z: big.z - 1e-3,
            r: radius * arc,
            high: big.y,
          });
          turn += arc * 1.1;
        }
      }
    };
    balls.push({ x, y, z, r, gx: 0, gy: 0, gz: 1, high: y, round: 0 });
    const n = Math.round(150 * Math.sqrt(r / 0.2));
    for (let i = 0; i < n; i++) {
      const far = Math.sqrt((i + 0.5) / n) * 1.02;
      add(
        i * 2.39996 + between(-0.2, 0.2),
        far,
        between(0.13, 0.24) * (1.25 - 0.55 * far),
      );
    }
    /* large calm shapes among the scallops: one up, one down, one between */
    calm(between(1.0, 2.1), between(0.35, 0.55), between(0.4, 0.48));
    calm(between(-1.7, -0.9), between(0.35, 0.5), between(0.44, 0.54));
    if (r > 0.18)
      calm(between(-0.3, 0.5), between(0.4, 0.6), between(0.3, 0.36));
  }
  return balls;
}

const RADIUS = 5;
const BINS = 512;

/* median over a disc of the covered texels, by a histogram that slides along each row */
function median(values, depth, w, h) {
  const bin = Uint16Array.from(values, (v) =>
    Math.max(0, Math.min(BINS - 1, Math.round((v / 4 + 0.5) * (BINS - 1)))),
  );
  const span = [];
  for (let y = -RADIUS; y <= RADIUS; y++)
    span.push([y, Math.floor(Math.sqrt((RADIUS + 0.5) ** 2 - y * y))]);
  const out = Float32Array.from(values);
  const count = new Int32Array(BINS);
  let total = 0;
  const put = (x, y, by) => {
    if (x < 0 || y < 0 || x >= w || y >= h || depth[y * w + x] < 0) return;
    count[bin[y * w + x]] += by;
    total += by;
  };
  for (let j = 0; j < h; j++) {
    count.fill(0);
    total = 0;
    for (const [y, half] of span)
      for (let x = 0; x <= half; x++) put(x, j + y, 1);
    for (let i = 0; i < w; i++) {
      if (depth[j * w + i] >= 0) {
        let seen = 0;
        let at = -1;
        while (seen * 2 < total) seen += count[++at];
        out[j * w + i] = (at / (BINS - 1) - 0.5) * 4;
      }
      for (const [y, half] of span) {
        put(i - half, j + y, -1);
        put(i + half + 1, j + y, 1);
      }
    }
  }
  return out;
}

const ISLAND = 900;
/* the light's two sides and the two tone cuts, as src/world/sky.ts has them */
const SIDES = [-0.66, 0.66];
const CUTS = [0.42, 0.72];

/* a baked value as the shader reads it back */
const stored = (v) => Math.round((v * 0.5 + 0.5) * 32) / 16 - 1;

/* gives scraps of tone, which read as eyes and crumbs, the light of what surrounds them */
function absorb(out) {
  for (const side of [...SIDES, ...SIDES]) {
    const tone = Int8Array.from(out.r, (x, o) => {
      if (out.b[o] <= 0) return -1;
      const l = side * stored(x) + stored(out.g[o]);
      return CUTS.filter((cut) => l > cut).length;
    });
    const seen = new Uint8Array(tone.length);
    const scrap = new Uint8Array(tone.length);
    const around = (o) => [o - 1, o + 1, o - CELL.w, o + CELL.w];
    for (let start = 0; start < tone.length; start++) {
      if (tone[start] < 0 || seen[start]) continue;
      seen[start] = 1;
      const part = [start];
      for (const o of part)
        for (const p of around(o))
          if (!seen[p] && tone[p] === tone[start]) {
            seen[p] = 1;
            part.push(p);
          }
      if (part.length < ISLAND) for (const o of part) scrap[o] = 1;
    }
    /* filled from the rim inward */
    for (let found = [null]; found.length;) {
      found = [];
      for (let o = 0; o < tone.length; o++) {
        if (!scrap[o]) continue;
        const from = around(o).find((p) => tone[p] >= 0 && !scrap[p]);
        if (from !== undefined) found.push([o, from]);
      }
      for (const [o, from] of found) {
        out.r[o] = out.r[from];
        out.g[o] = out.g[from];
        scrap[o] = 0;
      }
    }
  }
}

function bake(masses, seed) {
  const w = CELL.w * OVER;
  const h = CELL.h * OVER;
  const unit = h;
  const reach = SPREAD * OVER;
  const depth = new Float32Array(w * h).fill(-1);
  const edge = new Float32Array(w * h).fill(-reach);
  const nx = new Float32Array(w * h);
  const lit = new Float32Array(w * h);
  for (const b of dabs(masses, seed)) {
    const cx = b.x * unit;
    const cy = b.y * unit;
    const r = b.r * unit;
    const x1 = Math.min(w, cx + r + reach);
    const y1 = Math.min(h, cy + r + reach);
    for (let j = Math.max(0, Math.floor(cy - r - reach)); j < y1; j++)
      for (let i = Math.max(0, Math.floor(cx - r - reach)); i < x1; i++) {
        const dx = i + 0.5 - cx;
        const dy = j + 0.5 - cy;
        const d = Math.hypot(dx, dy);
        const o = j * w + i;
        if (r - d > edge[o]) edge[o] = r - d;
        if (d > r) continue;
        const z = b.z * unit;
        if (z <= depth[o]) continue;
        depth[o] = z;
        const x = b.gx * 0.92 + (dx / r) * b.round;
        const y = b.gy * 0.92 + (dy / r) * b.round;
        const v = b.gz * 0.92 + b.round;
        const l = Math.hypot(x, y, v);
        nx[o] = x / l;
        lit[o] = (0.6 * y + 0.46 * v) / l + (b.high - 0.42) * 0.65;
      }
  }

  /* wipes the crumbs and stray fringes where many small dabs meet */
  const smoothX = median(nx, depth, w, h);
  const smoothLit = median(lit, depth, w, h);

  const n = CELL.w * CELL.h;
  const out = {
    r: new Float32Array(n),
    g: new Float32Array(n),
    b: new Float32Array(n),
  };
  const known = new Uint8Array(n);
  for (let j = 0; j < CELL.h; j++)
    for (let i = 0; i < CELL.w; i++) {
      const o = j * CELL.w + i;
      let sd = 0;
      let count = 0;
      for (let v = 0; v < OVER; v++)
        for (let u = 0; u < OVER; u++) {
          const s = (j * OVER + v) * w + i * OVER + u;
          /* a flat, slightly wavy base */
          const x = i + (u + 0.5) / OVER;
          const floor =
            CELL.h * 0.085 +
            Math.sin(x * 0.031 + seed) * 5 +
            Math.sin(x * 0.083) * 2.5;
          sd += Math.min(edge[s] / OVER, j + (v + 0.5) / OVER - floor);
          if (depth[s] < 0) continue;
          out.r[o] += smoothX[s];
          out.g[o] += smoothLit[s];
          count++;
        }
      out.b[o] = sd / OVER ** 2;
      if (!count) continue;
      out.r[o] /= count;
      out.g[o] /= count;
      known[o] = 1;
    }
  absorb(out);
  /* carry the edge's light outward, so filtering never mixes in nothing */
  for (let pass = 0; pass < 20; pass++) {
    const found = [];
    for (let j = 1; j < CELL.h - 1; j++)
      for (let i = 1; i < CELL.w - 1; i++) {
        const o = j * CELL.w + i;
        if (known[o]) continue;
        const from = [o - 1, o + 1, o - CELL.w, o + CELL.w].find(
          (p) => known[p],
        );
        if (from !== undefined) found.push([o, from]);
      }
    for (const [o, from] of found) {
      out.r[o] = out.r[from];
      out.g[o] = out.g[from];
      known[o] = 1;
    }
  }
  return out;
}

const width = CELL.w * 2;
const height = CELL.h * Math.ceil(SHAPES.length / 2);
const pixels = Buffer.alloc(width * height * 3);
const byte = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
/* coarse enough to compress, far finer than the tones it is cut into */
const step = (v) => byte((Math.round((v * 0.5 + 0.5) * 32) || 0) / 32);
SHAPES.forEach((masses, cell) => {
  const { r, g, b } = bake(masses, 3 + cell * 13);
  const left = (cell % 2) * CELL.w;
  const top = Math.floor(cell / 2) * CELL.h;
  for (let j = 0; j < CELL.h; j++)
    for (let i = 0; i < CELL.w; i++) {
      const o = j * CELL.w + i;
      const at = ((top + j) * width + left + i) * 3;
      pixels[at] = step(r[o]);
      pixels[at + 1] = step(g[o]);
      pixels[at + 2] = Math.min(
        255,
        Math.round(byte(0.5 + b[o] / (2 * SPREAD)) / 8) * 8,
      );
    }
});

const raw = join(tmpdir(), `clouds-${process.pid}.ppm`);
const out = fileURLToPath(
  new URL('../src/assets/clouds.webp', import.meta.url),
);
writeFileSync(
  raw,
  Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), pixels]),
);
execFileSync('cwebp', ['-quiet', '-lossless', '-z', '9', raw, '-o', out]);
rmSync(raw);
console.log(out, `${Math.round(statSync(out).size / 1024)} KB`);
