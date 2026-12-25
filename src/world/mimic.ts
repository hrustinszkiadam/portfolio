import {
  Float32BufferAttribute,
  MathUtils,
  Object3D,
  Vector3,
  type Group,
  type Matrix4,
  type Mesh,
} from 'three';
import type { Frame } from './layer';
import { clamp, lerp, smooth } from './math';

/*
 * The chest, and what it turns out to be. Its pieces hang from one another as
 * Object3Ds; a single clock poses them, from whatever pose the last click found.
 */

type Pose = {
  /** Radians the lid stands open. */
  lid: number;
  /** 0 eyes shut .. 1 wide. */
  eyes: number;
  /** 0 peering through the crack .. 1 up in the open mouth. */
  rise: number;
  /** 0 rolled up .. 1 lolling on the ground. */
  tongue: number;
  /* the rest are jolts, which die away by themselves */
  tilt: number;
  hop: number;
  squash: number;
  wag: number;
};

const SHUT: Pose = {
  lid: 0,
  eyes: 0,
  rise: 0,
  tongue: 0,
  tilt: 0,
  hop: 0,
  squash: 0,
  wag: 0,
};
const OPEN: Pose = {
  ...SHUT,
  lid: (56 * Math.PI) / 180,
  eyes: 1,
  rise: 1,
  tongue: 1,
};
const CRACK = (14 * Math.PI) / 180;
/* seconds: the rattle before the lid moves, and when all has settled */
const RATTLE = 0.25;
const OPENED = 1.5;
const SHUTTING = 0.45;

/** 0..1 over the seconds from `from` to `to`. */
const ramp = (t: number, from: number, to: number) =>
  clamp((t - from) / (to - from), 0, 1);
/* past the mark by a tenth, and back */
const overshoot = (x: number) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
const arch = (x: number) => Math.sin(Math.PI * clamp(x, 0, 1));

function opening(t: number, from: Pose): Pose {
  /* a lid already off its seat does not rattle first */
  const shut = from.lid < 0.05;
  const at = shut ? t : t + RATTLE;
  const fade = 1 - smooth(0, 0.1, t);
  const cracked = Math.max(
    from.lid,
    lerp(from.lid, CRACK, overshoot(ramp(at, RATTLE, 0.33))),
  );
  const rattling = shut && at < RATTLE ? 1 : 0;
  const late = Math.max(at - 1.05, 0);
  return {
    lid: lerp(cracked, OPEN.lid, overshoot(ramp(at, 0.55, 0.82))),
    eyes: lerp(from.eyes, 1, smooth(0.3, 0.38, at)),
    rise: lerp(from.rise, 1, smooth(0.55, 0.78, at)),
    tongue: lerp(from.tongue, 1, smooth(0.72, 1.07, at)),
    tilt:
      from.tilt * fade +
      rattling * Math.sin((at / RATTLE) * Math.PI * 4) * 0.09,
    hop:
      from.hop * fade +
      rattling * Math.abs(Math.sin((at / RATTLE) * Math.PI * 2)) * 0.07,
    squash: from.squash * fade,
    wag:
      from.wag * fade +
      Math.sin(late * 20) * Math.exp(-late * 8) * (at > 1.05 ? 0.7 : 0),
  };
}

function shutting(t: number, from: Pose): Pose {
  const fade = 1 - smooth(0, 0.1, t);
  const down = 1 - ramp(t, 0.14, 0.28) ** 3;
  return {
    lid: from.lid * down,
    eyes: from.eyes * (1 - smooth(0.16, 0.27, t)),
    rise: from.rise * (1 - smooth(0.14, 0.27, t)),
    tongue: from.tongue * (1 - smooth(0, 0.19, t)),
    tilt: from.tilt * fade,
    hop: from.hop * fade,
    squash:
      from.squash * fade +
      arch(ramp(t, 0.27, SHUTTING)) * (from.lid > 0.1 ? 0.14 : 0),
    wag: from.wag * fade,
  };
}

/** The heading of a path's point, between the steps either side of it. */
const meanAt = (angles: number[], i: number) =>
  (angles[Math.max(i - 1, 0)] + angles[Math.min(i, angles.length - 1)]) / 2;

/** Rolls the tongue up from its tip: `path` is x, y, z along its middle. */
function roller(tongue: Mesh, path: number[], pivot: Vector3) {
  const points = Array.from({ length: path.length / 3 }, (_, i) =>
    new Vector3().fromArray(path, i * 3).sub(pivot),
  );
  const steps = points.slice(1).map((p, i) => {
    const dz = p.z - points[i].z;
    const dy = p.y - points[i].y;
    return { length: Math.hypot(dz, dy), angle: Math.atan2(dy, dz) };
  });
  const long = steps.reduce((sum, step) => sum + step.length, 0);
  const rest = points.map((_, i) =>
    meanAt(
      steps.map((s) => s.angle),
      i,
    ),
  );

  const names = ['position', 'normal', '_hull'] as const;
  const [position, normal, hull] = names.map(
    (name) => tongue.geometry.getAttribute(name) as Float32BufferAttribute,
  );
  const flat = [position, normal, hull].map((a) => Float32Array.from(a.array));
  /* each vertex by the nearest point of the path: across, along and off it */
  const bound = Array.from({ length: position.count }, (_, v) => {
    const [x, y, z] = flat[0].subarray(v * 3, v * 3 + 3);
    let i = 0;
    let best = Infinity;
    points.forEach((p, k) => {
      const far = Math.hypot(z - p.z, y - p.y);
      if (far < best) [i, best] = [k, far];
    });
    const dz = z - points[i].z;
    const dy = y - points[i].y;
    const c = Math.cos(rest[i]);
    const s = Math.sin(rest[i]);
    return {
      i,
      across: x - points[i].x,
      along: dz * c + dy * s,
      off: dy * c - dz * s,
    };
  });

  return (out: number, wag: number) => {
    /* the root lies flat from the start, so the roll sits at the lip */
    const reach = lerp(0.22, 1, out) * long;
    let walked = 0;
    let lip = steps[0].angle;
    const angles = steps.map(({ length, angle }) => {
      const flatShare = clamp((reach - walked) / length, 0, 1);
      if (flatShare > 0) lip = angle;
      const past = Math.max(walked + length / 2 - reach, 0);
      const curled = lip + past * 11 + past * past * 7;
      walked += length;
      const tip = smooth(0.5, 1, walked / long);
      return lerp(curled, angle, flatShare) + wag * tip;
    });
    const now = [points[0].clone()];
    steps.forEach(({ length }, i) => {
      const last = now[i];
      now.push(
        new Vector3(
          points[i + 1].x * Math.min(1, out * 1.5),
          last.y + Math.sin(angles[i]) * length,
          last.z + Math.cos(angles[i]) * length,
        ),
      );
    });
    const turned = points.map((_, i) => meanAt(angles, i));
    const wide = 0.7 + 0.3 * out;
    bound.forEach(({ i, across, along, off }, v) => {
      const c = Math.cos(turned[i]);
      const s = Math.sin(turned[i]);
      position.setXYZ(
        v,
        now[i].x + across * wide,
        now[i].y + along * s + off * c,
        now[i].z + along * c - off * s,
      );
      const dc = Math.cos(turned[i] - rest[i]);
      const ds = Math.sin(turned[i] - rest[i]);
      for (const [attribute, source] of [
        [normal, flat[1]],
        [hull, flat[2]],
      ] as const) {
        const [x, y, z] = source.subarray(v * 3, v * 3 + 3);
        attribute.setXYZ(v, x, z * ds + y * dc, z * dc - y * ds);
      }
    });
    position.needsUpdate = normal.needsUpdate = hull.needsUpdate = true;
  };
}

/* where the eyes peer out of the crack, both to the right of the lock */
const PEER = { l: 0.16, r: 0.4 };

/* dust at the chest's corners: where, and which way it drifts */
const DUST = [
  [-0.68, 0.42],
  [0.68, 0.42],
  [-0.74, -0.2],
  [0.74, -0.2],
];

export function createChest({
  place,
  pivots,
  path,
  tongue,
  add,
  move,
  show,
}: {
  place: Group;
  /** Where each piece turns, in the chest's own metres. */
  pivots: Map<string, Vector3>;
  path: number[];
  tongue: Mesh;
  add: (name: string) => number;
  move: (id: number, matrix: Matrix4) => void;
  show: (id: number, visible: boolean) => void;
}) {
  const at = (name: string) => pivots.get(name)!;
  const body = new Object3D();
  place.add(body);
  const pieces: { id: number; node: Object3D; inside: boolean }[] = [];
  const nodes = new Map<string, Object3D>([['chest', body]]);
  const hang = (
    name: string,
    parent: string,
    inside: boolean,
    node = new Object3D(),
  ) => {
    node.position.copy(at(name)).sub(at(parent));
    nodes.get(parent)!.add(node);
    nodes.set(name, node);
    if (node !== tongue) pieces.push({ id: add(name), node, inside });
    return node;
  };
  pieces.push({ id: add('chest'), node: body, inside: false });
  hang('chest-maw', 'chest', true);
  const lid = hang('chest-lid', 'chest', false);
  const upper = hang('chest-fangs-upper', 'chest-lid', true);
  hang('chest-lock', 'chest-lid', false);
  const lower = hang('chest-fangs-lower', 'chest', true);
  const eyes = (['l', 'r'] as const).map((k) => {
    const eye = hang(`chest-eye-${k}`, 'chest', true);
    const pupil = hang(`chest-pupil-${k}`, `chest-eye-${k}`, true);
    return {
      eye,
      pupil,
      up: eye.position.clone(),
      seat: pupil.position.x,
      peer: PEER[k],
    };
  });
  hang('chest-tongue', 'chest', true, tongue);
  const coins = hang('chest-coins', 'chest', true);
  const eyeish = new Set(eyes.flatMap(({ eye, pupil }) => [eye, pupil]));

  /* the lid's hinge tells the chest's size */
  const rim = at('chest-lid').y;
  const half = -at('chest-lid').z;
  const dust = DUST.map(([x, z]) => {
    const node = new Object3D();
    node.rotation.y = -place.rotation.y;
    place.add(node);
    return { id: add('puff'), node, x, z };
  });
  const bend = roller(tongue, path, at('chest-tongue'));

  let open = false;
  let from = SHUT;
  let pose = SHUT;
  let clock = Infinity;
  /* seconds since dust was last raised, negative until it is */
  let raised = Infinity;
  let bent = '';
  /* 0..1, how much the breath, blinks and glances of an open chest show */
  let life = 0;
  let since = 0;
  let settled = false;
  const seen = new Vector3();

  const update = (f: Frame, wanted: boolean) => {
    if (wanted === open && settled) return;
    if (wanted !== open) {
      open = wanted;
      from = pose;
      clock = 0;
      raised = open ? -(from.lid < 0.05 ? 0.57 : 0.32) : -0.27;
    } else {
      clock += f.dt;
      raised += f.dt;
    }
    if (f.still) {
      clock = raised = Infinity;
      pose = open ? OPEN : SHUT;
    } else if (open) pose = opening(Math.min(clock, OPENED), from);
    else pose = shutting(Math.min(clock, SHUTTING), from);

    /* it stays alive while open, except where the picture comes to rest; a click
       may come mid-breath, so that fades rather than stops */
    const alive = open && clock > OPENED && !f.still && !f.rests;
    life = f.still ? 0 : MathUtils.damp(life, alive ? 1 : 0, 25, f.dt);
    if (alive) since = clock - OPENED;
    const blink = since % 3.7 > 3.55 ? 1 - 0.9 * life : 1;
    const breath = Math.sin(since * 1.9) * 0.022 * life;
    const glance = life * arch(ramp(since % 5.3, 1.2, 3.4) * 1.5 - 0.25) ** 0.3;
    settled = !alive && life < 1e-3 && clock > OPENED && raised > 0.4;

    const stirs = pose.lid > 0.002;
    body.position.y = pose.hop;
    body.rotation.z = pose.tilt;
    body.scale.set(
      1 + pose.squash * 0.5,
      1 - pose.squash,
      1 + pose.squash * 0.5,
    );
    lid.rotation.x = -(pose.lid + breath);
    const grown = lerp(0.25, 1, smooth(CRACK, OPEN.lid, pose.lid));
    upper.scale.y = lower.scale.y = grown;
    coins.scale.setScalar(Math.max(smooth(0.3, 0.9, pose.tongue), 1e-3));

    seen.copy(f.mage);
    place.worldToLocal(seen);
    const toward = clamp(seen.x / 3, -1, 1) * 0.045;
    for (const { eye, pupil, up, seat, peer } of eyes) {
      eye.position.set(
        lerp(peer, up.x, pose.rise),
        lerp(rim + 0.075, up.y, pose.rise),
        lerp(half - 0.2, up.z, pose.rise),
      );
      const size = lerp(0.68, 1, pose.rise);
      eye.scale.set(size, size * Math.max(pose.eyes * blink, 0.06), size);
      pupil.position.x = lerp(seat, toward, glance);
    }
    for (const { id, node, inside } of pieces)
      if (inside) show(id, stirs && (pose.eyes > 0.01 || !eyeish.has(node)));
    tongue.visible = stirs && pose.tongue > 0.01;
    const shape = `${pose.tongue.toFixed(4)} ${pose.wag.toFixed(4)}`;
    if (tongue.visible && shape !== bent) {
      bend(pose.tongue, pose.wag);
      bent = shape;
    }

    for (const [i, { id, node, x, z }] of dust.entries()) {
      const age = raised / 0.4;
      const up = age > 0 && age < 1;
      show(id, up);
      if (!up) continue;
      const spread = 1 + age * 0.35;
      node.position.set(x * spread, 0.05 + age * 0.1, z * spread);
      node.scale.setScalar(arch(age) ** 0.6 * (i < 2 ? 0.28 : 0.22));
    }

    place.updateMatrixWorld(true);
    for (const { id, node } of pieces) move(id, node.matrixWorld);
    for (const { id, node } of dust) move(id, node.matrixWorld);
  };

  return { object: place, update };
}
