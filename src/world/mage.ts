import {
  BackSide,
  Bone,
  DoubleSide,
  Matrix4,
  Quaternion,
  SkinnedMesh,
  Vector3,
  type Object3D,
  type ShaderMaterial,
} from 'three';
import url from '../assets/road/mage.glb?url';
import { model } from './assets';
import { casterMaterial, celMaterial } from './cel';
import { LAMPS } from './glsl';
import type { Frame, MakeLayer } from './layer';
import { PLACES } from './layout';
import { clamp, fract, lerp, smooth, type V3 } from './math';
import { headingAt, heightAt, spot, wayAt } from './route';

/*
 * The traveller: a skinned mesh on an armature, both from blender/mage.py. Her
 * bones are posed here every frame: the walk follows the metres she actually
 * covers, so her feet stay planted, and what hangs from her trails behind on damped
 * springs. In his own space y is up, -z is ahead and +x is his right.
 */

let casting = false;
/** She raises her staff for a moment. */
export const castSpell = () => {
  casting = true;
};

/* ---- the rig ---- */

const JOINTS = [
  'hips',
  'chest',
  'head',
  'cape',
  'thighL',
  'shinL',
  'footL',
  'thighR',
  'shinR',
  'footR',
  'upperL',
  'foreL',
  'wristL',
  'upperR',
  'foreR',
  'wristR',
  'staff',
  'lamp',
  'spark',
] as const;
type Joint = (typeof JOINTS)[number];

/** A bone as it rests, and as posed: how far turned from rest, and where. */
type Posed = {
  bone: Bone | null;
  parent: Posed | null;
  rest: Vector3;
  restTurn: Quaternion;
  turn: Quaternion;
  at: Vector3;
};

/*
 * Poses are given in her space, as a turn away from the rest pose, so they do not
 * depend on how the bones happen to lie in Blender. Pose parents before their
 * children.
 */
function rigOf(root: Object3D) {
  root.updateMatrixWorld(true);
  const space: Posed = {
    bone: null,
    parent: null,
    rest: new Vector3(),
    restTurn: new Quaternion(),
    turn: new Quaternion(),
    at: new Vector3(),
  };
  const bones = new Map<Object3D, Posed>();
  const joints = {} as Record<Joint, Posed>;
  const scale = new Vector3();
  for (const name of JOINTS) {
    const bone = root.getObjectByName(name);
    if (!(bone instanceof Bone))
      throw new Error(`mage.glb: no bone named ${name}`);
    const rest = new Vector3();
    const restTurn = new Quaternion();
    bone.matrixWorld.decompose(rest, restTurn, scale);
    const posed: Posed = {
      bone,
      parent: bones.get(bone.parent!) ?? space,
      rest,
      restTurn,
      turn: new Quaternion(),
      at: rest.clone(),
    };
    bones.set(bone, posed);
    joints[name] = posed;
  }

  /** Where a point of a bone at rest is now. */
  const point = (name: Joint, x: number, y: number, z: number) => {
    const j = joints[name];
    return vec(x, y, z).sub(j.rest).applyQuaternion(j.turn).add(j.at);
  };
  /** Where `name` ends up if only its parent moves it. */
  const carried = (name: Joint) => {
    const { rest, parent } = joints[name];
    return rest
      .clone()
      .sub(parent!.rest)
      .applyQuaternion(parent!.turn)
      .add(parent!.at);
  };
  const inverse = new Quaternion();
  const pose = (name: Joint, turn: Quaternion, at = carried(name)) => {
    const j = joints[name];
    const parent = j.parent!;
    j.turn.copy(turn);
    j.at.copy(at);
    inverse.copy(parent.turn).multiply(parent.restTurn).invert();
    j.bone!.position.copy(at).sub(parent.at).applyQuaternion(inverse);
    j.bone!.quaternion.copy(inverse).multiply(turn).multiply(j.restTurn);
  };
  const rest = (name: Joint) => joints[name].rest;

  /** Poses a two-bone limb so that the third joint lands on `goal`, or nears it. */
  const limb = (
    [upper, lower, tip]: [Joint, Joint, Joint],
    goal: Vector3,
    pole: Vector3,
    restPole: Vector3,
  ) => {
    const along = rest(lower).clone().sub(rest(upper));
    const onward = rest(tip).clone().sub(rest(lower));
    const socket = carried(upper);
    const { mid, end } = reach(
      socket,
      goal,
      along.length(),
      onward.length(),
      pole,
    );
    pose(upper, aim(along, restPole, mid.clone().sub(socket), pole));
    pose(lower, aim(onward, restPole, end.clone().sub(mid), pole));
    return end;
  };
  return { joints, rest, point, pose, limb };
}
type Rig = ReturnType<typeof rigOf>;

/* ---- turns and limbs ---- */

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const rx = (t: number) => new Quaternion().setFromAxisAngle(X, t);
const ry = (t: number) => new Quaternion().setFromAxisAngle(Y, t);
const rz = (t: number) => new Quaternion().setFromAxisAngle(Z, t);
/** The turns one after another, the last applied first. */
const turns = (first: Quaternion, ...rest: Quaternion[]) =>
  rest.reduce((all, q) => all.multiply(q), first.clone());

const vec = (x: number, y: number, z: number) => new Vector3(x, y, z);
const mix = (a: Vector3, b: Vector3, t: number) => a.clone().lerp(b, t);

/** A bone's axes when it lies along `way` and bends toward `toward`. */
function basis(way: Vector3, toward: Vector3) {
  const y = way.clone().normalize();
  const z = toward.clone().addScaledVector(y, -toward.dot(y)).normalize();
  return new Matrix4().makeBasis(y.clone().cross(z), y, z);
}

/** The turn that carries a bone lying `from`, bending to `pole`, to lie `to`. */
function aim(from: Vector3, pole: Vector3, to: Vector3, posedPole: Vector3) {
  const back = basis(from, pole).transpose();
  return new Quaternion().setFromRotationMatrix(
    basis(to, posedPole).multiply(back),
  );
}

/** The middle joint and end of a two-bone limb reaching from `root` to `goal`. */
function reach(
  root: Vector3,
  goal: Vector3,
  l1: number,
  l2: number,
  pole: Vector3,
) {
  const dir = goal.clone().sub(root);
  const d = clamp(dir.length(), 0.05, (l1 + l2) * 0.999);
  dir.normalize();
  const out = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const cos = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const mid = root
    .clone()
    .addScaledVector(dir, l1 * cos)
    .addScaledVector(out, l1 * Math.sqrt(1 - cos * cos));
  return { mid, end: root.clone().addScaledVector(dir, d) };
}

/* how far something carried round her swings out in front on its way */
const clear = (k: number) => Math.sin(k * Math.PI);

/* ---- the ground, the wind ---- */

const TAU = Math.PI * 2;
const WIND: V3 = [0.86, 0, 0.5];
const hash = (x: number, y: number) => {
  let a = fract(x * 123.34);
  let b = fract(y * 456.21);
  const d = a * (a + 45.32) + b * (b + 45.32);
  a += d;
  b += d;
  return fract(a * b);
};
const vnoise = (x: number, y: number) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smooth(0, 1, x - i);
  const v = smooth(0, 1, y - j);
  return lerp(
    lerp(hash(i, j), hash(i + 1, j), u),
    lerp(hash(i, j + 1), hash(i + 1, j + 1), u),
    v,
  );
};
/* the same bands that roll through the grass (glsl.ts) */
const gustAt = (x: number, z: number, time: number) => {
  const px = x - WIND[0] * time * 5;
  const pz = z - WIND[2] * time * 5;
  const along = px * WIND[0] + pz * WIND[2];
  const across = pz * WIND[0] - px * WIND[2];
  return smooth(0.45, 0.8, vnoise(along * 0.09, across * 0.03));
};

type Spring = [x: number, v: number];

/* where she sits at the last stop */
const LOG = PLACES.find((p) => p.model === 'log')!;
const SEAT = spot(LOG.d, LOG.side);
const SEAT_YAW = headingAt(LOG.d) + ((LOG.turn ?? 0) * Math.PI) / 180;

/* head and chest turns while she stands about: [second, head, chest] */
const LOOKS: [number, number, number][] = [
  [0, 0, 0],
  [2.5, 0, 0],
  [3.6, -0.75, -0.12],
  [6, -0.75, -0.12],
  [7.2, 0, 0],
  [8.6, 0, 0],
  [9.8, 1.45, 0.42],
  [12.2, 1.45, 0.42],
  [13.6, 0, 0],
  [15, 0, 0],
];
function look(time: number) {
  const t = (time + 3) % 15;
  const i = LOOKS.findIndex(([at]) => at > t) - 1;
  const [t0, h0, c0] = LOOKS[i];
  const [t1, h1, c1] = LOOKS[i + 1];
  const k = smooth(t0, t1, t);
  return [lerp(h0, h1, k), lerp(c0, c1, k)];
}

/** How she moves this frame: shares run 0..1, turns are in radians. */
type Gait = {
  /** Seconds, 0 in a still picture. */
  time: number;
  dt: number;
  still: boolean;
  here: V3;
  yaw: number;
  /** How high the ground lies at a place in her space, against her feet. */
  ground: (x: number, z: number) => number;
  walking: number;
  run: number;
  /** Too fast for any stride: she leaves the ground and flies. */
  glide: number;
  sit: number;
  idle: number;
  cast: number;
  /** Seconds since she raised her staff. */
  since: number;
  /** Strides walked, one of them taking `stride` metres. */
  phase: number;
  stride: number;
  /** -1..1, the right arm forward and back with each stride. */
  swing: number;
  /** 1 as a foot lands, -1 between, 0 at rest. */
  bounce: number;
  gust: number;
  /** The wind from her left, and into her face. */
  windSide: number;
  windBack: number;
  lean: number;
  breath: number;
  chestYaw: number;
  headYaw: number;
};

/** Follows her along the road and to her seat on the log. */
function createGait() {
  let phase: number | null = null;
  let last: V3 = [0, 0, 0];
  let walking = 0;
  let speed = 0;
  let back = false;
  let turned = 0;
  let rested = 0;
  let castAt = -10;
  let glide = 0;

  return (f: Frame): Gait => {
    const { dt, still } = f;
    const time = still ? 0 : f.time;
    const ease = (from: number, to: number, rate: number) =>
      still ? to : lerp(to, from, Math.exp(-dt * rate));

    /* on the road, leaving it for the log, or up again toward the lake */
    const go = smooth(3.8, 3.93, f.at) * (1 - smooth(4.08, 4.13, f.at));
    const sit = smooth(3.89, 3.975, f.at) * (1 - smooth(4.01, 4.1, f.at));
    /* she stops in front of the log, then settles back onto it */
    const off = 0.5 * (1 - sit);
    const x = lerp(f.mage.x, SEAT[0] + Math.sin(SEAT_YAW) * off, go);
    const z = lerp(f.mage.z, SEAT[2] - Math.cos(SEAT_YAW) * off, go);
    const here: V3 = [x, heightAt(x, z), z];

    const moved =
      phase === null || still ? 0 : Math.hypot(x - last[0], z - last[2]);
    const pace = moved / Math.max(dt, 1e-3);
    last = here;
    phase ??= f.d / 0.9;
    speed = ease(speed, Math.min(pace, 5), 6);
    glide = ease(glide, smooth(4, 9, pace) * (1 - sit), 7);
    walking = ease(walking, smooth(0.08, 0.7, speed), 9);
    const run = smooth(1.6, 3.6, speed);
    const stride = 0.9 + 0.32 * run;
    phase += Math.min(moved / stride, 2.6 * dt) * (1 - glide);

    rested = Math.abs(f.pace) < 0.08 ? rested + dt : 0;
    if (f.pace < -0.15) back = true;
    if (f.pace > 0.15 || rested > 1.2 || go > 0.5 || still) back = false;
    turned = ease(turned, back ? 1 : 0, 7);
    let yaw = wayAt(f.d) + Math.PI * turned;
    yaw +=
      (Math.atan2(SEAT[0] - f.mage.x, f.mage.z - SEAT[2]) - yaw) *
      Math.sin(go * Math.PI) *
      (f.at > 4 ? 0 : 0.8);
    yaw = lerp(yaw, SEAT_YAW, sit);

    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const ground = (px: number, pz: number) =>
      clamp(
        heightAt(x + cos * px - sin * pz, z + sin * px + cos * pz) - here[1],
        -0.25,
        0.25,
      );
    const gust = still ? 0 : gustAt(x, z, f.time);
    const windSide = cos * WIND[0] + sin * WIND[2];
    const windBack = cos * WIND[2] - sin * WIND[0];

    if (casting) {
      casting = false;
      if (!still) castAt = f.time;
    }
    const since = time - castAt;
    const cast = still
      ? 0
      : smooth(0, 0.3, since) * (1 - smooth(2.3, 2.8, since));

    const slope = (ground(0, -0.6) - ground(0, 0.6)) / 1.2;
    const lean = lerp(
      clamp(slope * 0.4, -0.12, 0.16) +
        0.05 * walking +
        0.09 * run +
        0.025 * gust * -windBack,
      0.35,
      glide,
    );
    const idle = (1 - walking) * (1 - sit);
    const [glance, twist] = still ? [0.5, 0.05] : look(time);
    const striding = walking * (1 - glide);
    const step = phase * TAU;
    return {
      time,
      dt,
      still,
      here,
      yaw,
      ground,
      walking,
      run,
      glide,
      sit,
      idle,
      cast,
      since,
      phase,
      stride,
      swing: Math.sin(step) * striding,
      bounce: Math.cos(step * 2) * striding,
      gust,
      windSide,
      windBack,
      lean,
      breath: still ? 0 : Math.sin(time * 1.7),
      chestYaw: twist * idle,
      headYaw: (glance * idle + sit * (0.95 + glance * 0.3)) * (1 - cast),
    };
  };
}

/** Where a foot goes: planted while the body passes over it, then swung forward. */
function footAt(g: Gait, d: 1 | -1) {
  const { walking, run, glide, sit } = g;
  const duty = 0.56;
  const sweep = g.stride * duty;
  const u = fract(g.phase + (d > 0 ? 0.5 : 0));
  const s = clamp((u - duty) / (1 - duty));
  const planted = u < duty;
  /* lands on the heel, leaves from the toe: the ankle rises to keep the sole down */
  const push = smooth(duty * 0.7, duty, u);
  const tip = planted
    ? 0.26 * (1 - smooth(0, 0.11, u)) - 0.5 * push
    : lerp(-0.5, 0.26, smooth(0, 0.8, s));
  const heel = planted ? 0.05 * push : 0.05 * (1 - smooth(0, 0.6, s));
  const walk = vec(
    d * 0.062,
    heel + (planted ? 0 : Math.sin(s * Math.PI) * (0.075 + 0.08 * run)),
    planted
      ? -sweep / 2 + sweep * (u / duty)
      : sweep / 2 - sweep * smooth(0, 1, s),
  );
  const stand = vec(d * 0.088, 0, d < 0 ? -0.075 : 0.025);
  const down = mix(mix(stand, walk, walking), vec(d * 0.09, 0.08, -0.38), sit);
  down.y += 0.09 + g.ground(down.x, down.z);
  const trailing = vec(d * 0.055, 0.36 + d * 0.015, 0.25 + d * 0.03);
  const toe = tip * walking * (1 - sit);
  return {
    at: mix(down, trailing, glide),
    planted: glide < 0.05 && (planted || walking < 0.5),
    toe: lerp(toe, -0.8, glide),
  };
}

/** Hips, chest, head and legs; gives the turns of the first two. */
function poseBody({ pose, point, rest, limb }: Rig, g: Gait) {
  const { walking, run, glide, sit, idle, cast, swing, breath, lean } = g;
  const feet = { L: footAt(g, -1), R: footAt(g, 1) };
  const long = (a: Joint, b: Joint) => rest(a).distanceTo(rest(b));
  const leg = long('thighL', 'shinL') + long('shinL', 'footL');
  let hipY = 0.697 - walking * (0.012 + 0.02 * run) - idle * 0.006;
  for (const foot of [feet.L, feet.R])
    if (foot.planted)
      hipY = Math.min(
        hipY,
        foot.at.y +
          Math.sqrt(Math.max(leg * leg * 0.995 - foot.at.z ** 2, 0.09)),
      );
  hipY = lerp(Math.max(hipY, 0.57), 0.5, sit) + glide * 0.25;

  const hips = turns(
    ry(swing * 0.09),
    rz(idle * -0.045 - swing * 0.045),
    rx(-lean * 0.4 - sit * 0.1),
  );
  pose(
    'hips',
    hips,
    vec(
      idle * 0.024 - swing * 0.018,
      hipY + rest('hips').y - rest('thighL').y,
      sit * -0.045,
    ),
  );
  const chest = turns(
    hips,
    ry(-g.chestYaw - swing * 0.16),
    rz(idle * 0.06 + swing * 0.04),
    rx(-lean * 0.6 - sit * 0.12 + cast * 0.12),
  );
  const { x, y, z } = rest('chest');
  pose('chest', chest, point('hips', x, y + breath * 0.004, z));
  const nod =
    lean * 0.55 + sit * 0.14 + g.bounce * 0.025 + cast * 0.22 + breath * 0.008;
  pose('head', turns(chest, ry(-g.headYaw), rx(nod), rz(g.headYaw * -0.05)));

  for (const side of ['L', 'R'] as const) {
    const d = side === 'L' ? -1 : 1;
    const { at, toe } = feet[side];
    const end = limb(
      [`thigh${side}`, `shin${side}`, `foot${side}`],
      at,
      vec(d * 0.12, sit, -1),
      vec(0, 0, -1),
    );
    pose(`foot${side}`, turns(ry(-d * 0.14 * idle), rx(toe)), end);
  }
  return chest;
}

/* the middle of each fist, from its wrist, as in blender/mage.py */
const GRIP = { L: vec(-0.007, -0.032, 0), R: vec(0, -0.012, -0.03) };
/* along the staff from his grip: its foot and the middle of the gem */
const STAFF_FOOT = 0.7;
const STAFF_GEM = 0.86;

/** Arms and staff: the right hand carries it, the left swings free. */
function poseArms({ pose, point, rest, limb, joints }: Rig, g: Gait) {
  const { walking, glide, sit, idle, cast, swing } = g;
  const arm = (side: 'L' | 'R', goal: Vector3) => {
    const d = side === 'L' ? -1 : 1;
    return limb(
      [`upper${side}`, `fore${side}`, `wrist${side}`],
      goal,
      vec(d * 0.7, -0.2, 1),
      vec(0, 0, 1),
    );
  };
  /** Turns the hand and says where the middle of its fist is now. */
  const fist = (side: 'L' | 'R', turn: Quaternion) => {
    const wrist = `wrist${side}` as const;
    pose(wrist, turn);
    const at = rest(wrist).clone().add(GRIP[side]);
    return point(wrist, at.x, at.y, at.z);
  };
  const onChest = (x: number, y: number, z: number) => point('chest', x, y, z);

  const carrying = onChest(
    0.262,
    0.72 - Math.abs(swing) * 0.008,
    -0.1 + swing * 0.045,
  );
  const leaning = onChest(0.27, 0.735, -0.06);
  const inLap = vec(0.11, 0.645, -0.24);
  let right = mix(mix(leaning, carrying, walking), inLap, sit);
  right = mix(right, onChest(0.24, 0.8, -0.24), glide);
  right = mix(right, onChest(0.2, 1.13, -0.27), cast);
  const reached = arm('R', right).add(GRIP.R);

  let left = mix(
    onChest(
      -0.228 - idle * 0.012,
      0.668,
      -swing * 0.13 - walking * 0.01 - idle * 0.01,
    ),
    vec(-0.08, 0.645, -0.24),
    sit,
  );
  left = mix(left, onChest(-0.29, 0.73, 0.1), glide);
  arm('L', mix(left, onChest(-0.3, 0.8, -0.1), cast * (1 - sit)));
  const hand = fist('L', joints.foreL.turn);
  /* the lantern hangs from his hand, and stands by the log while he sits */
  const standing = vec(-0.68, 0.195 + g.ground(-0.68, -0.44), -0.44);
  pose(
    'lamp',
    turns(ry((sit * Math.PI) / 2), rx(swing * 0.12 * (1 - sit) + glide * 0.5)),
    mix(hand, standing, sit),
  );

  const planted = reached
    .clone()
    .sub(vec(0.315, g.ground(0.315, -0.13), -0.13))
    .normalize();
  let along = mix(
    planted,
    vec(0.03, 1, -0.11 - swing * 0.05).normalize(),
    walking,
  );
  along = mix(along, vec(0.05, 0.45, -1), glide).normalize();
  along = mix(along, vec(0.06, 1, -0.3), cast).normalize();
  const propped = sit * (1 - cast);
  /* the fist closes round the staff for as long as he holds it */
  const upright = aim(Y, Z, along, Z);
  const grip = fist('R', upright.slerp(joints.foreR.turn, propped));
  let held = grip;
  if (propped > 0) {
    /* leant on the log at her far side; she takes it up again to cast */
    const foot = vec(-0.46, g.ground(-0.46, -0.36), -0.36);
    const slant = vec(-0.4, 1.32, 0.1).sub(foot).normalize();
    held = mix(grip, foot.addScaledVector(slant, STAFF_FOOT), propped);
    held.z -= clear(propped) * 0.3;
    along = mix(along, slant, propped).normalize();
  }
  pose('staff', aim(Y, Z, along, Z), held);
}

/**
 * What hangs from her: it trails behind, lifts in gusts and bounces with each
 * step.
 */
function createTrail({ pose }: Rig) {
  const springs = new Map<string, Spring>();

  return (g: Gait, chest: Quaternion) => {
    const { walking, run, glide, sit, cast, bounce, gust, swing } = g;
    const spring = (key: string, goal: number, k: number, damp: number) => {
      let s = springs.get(key);
      if (!s || g.still) springs.set(key, (s = [goal, 0]));
      const steps = Math.ceil(g.dt / 0.012);
      for (let i = 0; i < steps; i++) {
        s[1] += (k * (goal - s[0]) - damp * s[1]) * (g.dt / steps);
        s[0] += s[1] * (g.dt / steps);
      }
      return s[0];
    };
    const flutter = (i: number) =>
      g.still ? 0 : Math.sin(g.time * 3.1 - i * 1.3) * (0.015 + gust * 0.06);

    const billow = spring(
      'cape',
      0.02 +
        walking * (0.12 + 0.16 * run) +
        glide * 0.3 +
        bounce * 0.035 +
        gust * (0.1 + g.windBack * 0.08) +
        flutter(2) +
        cast * 0.3 +
        sit * 0.5,
      45,
      6,
    );
    /* swung by the hips, a beat behind them */
    const sway = spring(
      'sway',
      swing * -0.09 + gust * g.windSide * 0.05,
      38,
      5,
    );
    pose('cape', turns(chest, rz(sway), rx(-clamp(billow, -0.02, 0.52))));
  };
}

function animate(rig: Rig) {
  const gait = createGait();
  const trail = createTrail(rig);

  /** Poses her for this frame and says where she stands and which way. */
  return (f: Frame) => {
    const g = gait(f);
    const chest = poseBody(rig, g);
    poseArms(rig, g);
    trail(g, chest);

    /* the glints circle the gem */
    const { x, y, z } = rig.rest('staff');
    rig.pose(
      'spark',
      rz(g.since * 2.4),
      rig.point('staff', x, y + STAFF_GEM, z),
    );
    rig.joints.spark.bone!.scale.setScalar(
      g.cast * (0.85 + 0.15 * Math.sin(g.since * 14)),
    );
    return g;
  };
}

/* ---- paint: lit and shade by day, lit and shade by night ---- */

/* in the order of MATERIALS in blender/mage.py */
const TONES = {
  cloak: 'faf7f1 bcc0d8 aab7dc 606d9d',
  lining: 'c3cade 98a3c2 8493bd 4f5d8c',
  accent: '3d66cc 2a489a 30509f 20326e',
  hair: 'ffffff c0cae4 c3cfee 7483b2',
  skin: 'ffe8d4 f3c2ac d8c2cc a88ca8',
  eye: '1f49c4 183a9c 2248b0 183278',
  shirt: '3f69d2 2b4a9e 33529f 213470',
  trousers: '474f75 303654 2c3458 1c2142',
  boot: '39353f 26232e 282a40 191b2c',
  silver: 'dde4f2 9ba8c4 97a5cb 5f6c96',
  iron: '474e68 2f3449 2e3654 1d233c',
  glow: 'd6eeff d6eeff cfeaff cfeaff',
  gem: '6b96ff 2f55c0 cfe2ff 7ea6ff',
  spark: 'ffffff ffffff ffffff ffffff',
};
const NAMED = Object.keys(TONES)
  .map((name, i) => `const int M_${name.toUpperCase()} = ${i};`)
  .join('\n');
const TONE_DATA = new Float32Array(
  Object.values(TONES).flatMap((row) =>
    row
      .split(' ')
      .flatMap((hex) =>
        [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
      ),
  ),
);

/* ---- shaders ---- */

const SKINNED = `
#include <skinning_pars_vertex>
${NAMED}
in float _tone;
in float _ink;
in float _under;
in vec3 _hull;
uniform vec3 uTone[${Object.keys(TONES).length * 4}];
`;

const FILL_VERT = `${SKINNED}
out vec3 wp; out vec3 nn; out float under;
flat out int vMat;
void main() {
  #include <skinbase_vertex>
  vec3 objectNormal = normal;
  #include <skinnormal_vertex>
  vec3 transformed = position;
  #include <skinning_vertex>
  wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
  nn = mat3(modelMatrix) * objectNormal;
  under = _under;
  vMat = int(_tone * 255.0 + 0.5);
  gl_Position = project(wp);
}`;

const FILL_FRAG = `
in vec3 wp; in vec3 nn; in float under;
flat in int vMat;
${NAMED}
uniform vec3 uTone[${Object.keys(TONES).length * 4}];
uniform float uCast;

void main() {
  int m = vMat;
  if (m == M_SPARK) { outColor = finish(mix(MAGIC, vec3(1), 0.35), wp); return; }
  if (m == M_GLOW) { outColor = finish(uTone[m * 4], wp); return; }
  vec3 n = normalize(nn);
  if (m == M_GEM) {
    /* lit from within: two flat tones by facet, whiter while he casts */
    float facet = cut(0.0, n.y * 0.8 - n.x * 0.5);
    vec3 stone = mix(
      mix(uTone[m * 4 + 1], uTone[m * 4], facet),
      mix(uTone[m * 4 + 3], uTone[m * 4 + 2], facet), uNight);
    outColor = finish(mix(stone, vec3(1), uCast * 0.55), wp);
    return;
  }
  /* the inside of the cloak is darker */
  if (!gl_FrontFacing) { n = -n; if (m == M_CLOAK) m = M_LINING; }
  bool bare = m == M_SKIN || m == M_EYE;
  /* what overlaps casts its shape on what is under it, painted into the mesh */
  float open = 1.0 - cut(0.5, under);
  /* looked up half a metre sunward: the land shades her, her own hood does not */
  float l = cut(bare ? -0.6 : 0.08, dot(n, uSun)) * sunlit(wp + uSun * 0.5) * open;
  vec3 lit = mix(uTone[m * 4], uTone[m * 4 + 2], uNight);
  vec3 shade = mix(uTone[m * 4 + 1], uTone[m * 4 + 3], uNight);
  /* between the themes it is dusk, where the night tones and the tint would darken her twice */
  float tint = bare ? 0.15 : 0.5 - 0.9 * uNight * (1.0 - uNight);
  vec3 c = mix(shade * mix(vec3(1), TINT_SHADE, tint), lit * TINT_LIT, l);

  /* a thin edge of sky light keeps her apart from the land */
  vec3 view = normalize(uEye - wp);
  float rim = cut(0.7, 1.0 - abs(dot(n, view))) * cut(0.0, dot(n, uSun) + n.y * 0.6);
  if (!bare) c = mix(c, mix(lit * TINT_LIT, SKY_EDGE, 0.35) * 1.08, rim * (1.0 - l) * open * 0.75);

  float fire = 0.0, glow = 0.0;
  float edge = cut(0.48, 1.0 - abs(dot(n, view)));
  for (int i = 0; i < ${LAMPS}; i++) {
    float r = uLamp[i].w;
    if (r <= 0.0) continue;
    vec3 to = uLamp[i].xyz - wp;
    float d = length(to) / r;
    float ring = 1.0 - 0.5 * cut(0.55, d) - 0.5 * cut(1.0, d);
    float facing = dot(n, normalize(to));
    fire = max(fire, ring * cut(-0.3, facing));
    /* the far side of a flame still draws her edge in its colour */
    glow = max(glow, ring * edge * cut(-0.35, facing));
  }
  /* paled a little, so that she still reads by the fire */
  c = mix(c, uTone[m * 4] * mix(LAMP, vec3(1), 0.25), fire * (0.22 + 0.36 * uNight));
  c = mix(c, LAMP, glow * (0.45 + 0.25 * uNight));

  if (m == M_SILVER) c = mix(c, MAGIC, uCast * 0.12);
  outColor = finish(c, wp);
}`;

const INK_VERT = `${SKINNED}
uniform float uWidth;
uniform float uBack;
uniform float uFoot;
out vec3 wp;
flat out int vMat;
void main() {
  #include <skinbase_vertex>
  vec3 objectNormal = _hull;
  #include <skinnormal_vertex>
  vec3 transformed = position;
  #include <skinning_vertex>
  wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vMat = int(_tone * 255.0 + 0.5);
  if (_ink < 0.5) { gl_Position = vec4(0.0); return; }
  vec3 away = normalize(wp - uEye);
  /* a line pushed back behind her soles would sink into the ground */
  float back = mix(-0.05, uBack, smoothstep(0.02, 0.22, wp.y - uFoot));
  vec4 clip = project(wp + away * back);
  vec2 side = (uViewProj * vec4(mat3(modelMatrix) * objectNormal, 0.0)).xy * uScreen;
  clip.xy += side / max(length(side), 1e-5) * uWidth * uRatio * 2.0 / uScreen * clip.w;
  gl_Position = clip;
}`;

const INK_FRAG = `
in vec3 wp;
flat in int vMat;
uniform vec3 uTone[${Object.keys(TONES).length * 4}];
uniform float uSoft;
void main() {
  vec3 shade = mix(uTone[vMat * 4 + 1], uTone[vMat * 4 + 3], uNight);
  outColor = finish(mix(INK, shade * TINT_SHADE, uSoft), wp);
}`;

export const mage: MakeLayer = async () => {
  casting = false;
  const { scene } = await model(url);
  const body = scene.getObjectByName('traveller');
  if (!(body instanceof SkinnedMesh))
    throw new Error('mage.glb: no skinned mesh named traveller');
  const step = animate(rigOf(scene));

  const uTone = { value: TONE_DATA };
  const uCast = { value: 0 };
  const uFoot = { value: 0 };

  const paint = celMaterial({
    uniforms: { uTone, uCast },
    vertexShader: FILL_VERT,
    fragmentShader: FILL_FRAG,
    side: DoubleSide,
  });
  body.material = paint;
  body.customDepthMaterial = casterMaterial(paint);
  body.castShadow = true;
  /* the bones move her far from where her geometry rests */
  body.frustumCulled = false;
  body.renderOrder = 1;

  /* a heavy line pushed far back shows only round the outside; a fine one close
     behind draws the forms within */
  const ink = (width: number, back: number, soft: number): ShaderMaterial =>
    celMaterial({
      uniforms: {
        uTone,
        uFoot,
        uWidth: { value: width },
        uBack: { value: back },
        uSoft: { value: soft },
      },
      vertexShader: INK_VERT,
      fragmentShader: INK_FRAG,
      side: BackSide,
    });
  for (const material of [ink(1.7, 0.11, 0), ink(0.85, 0.012, 0.35)]) {
    const line = new SkinnedMesh(body.geometry, material);
    line.bind(body.skeleton, body.bindMatrix);
    line.frustumCulled = false;
    body.parent!.add(line);
  }

  return {
    object: scene,
    update: (f) => {
      const { here, yaw, cast } = step(f);
      scene.position.set(...here);
      scene.rotation.y = -yaw;
      uFoot.value = here[1];
      uCast.value = cast;
    },
  };
};
