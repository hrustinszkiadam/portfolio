import {
  DataTexture,
  FloatType,
  GLSL3,
  Group,
  LinearFilter,
  Material,
  MathUtils,
  Mesh,
  NearestFilter,
  type Object3D,
  PerspectiveCamera,
  RawShaderMaterial,
  RGFormat,
  Scene,
  ShaderMaterial,
  SkinnedMesh,
  Texture,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { air } from './air';
import { shared } from './cel';
import { LAMPS, NOISE, NOISE_FRAG } from './glsl';
import { grass } from './grass';
import { ground } from './ground';
import type { Frame, MakeLayer } from './layer';
import { ANCHORS, LAMPLIGHTS, type AnchorName } from './layout';
import { mage } from './mage';
import { clamp, keyed, lerp, pause, smooth } from './math';
import { models } from './models';
import { lightAt } from './palette';
import { carve, panorama } from './panorama';
import { watchQuality } from './quality';
import { FIELD, field, heightAt, roadX, spot, walkerAt, walkTo } from './route';
import { shore } from './shore';
import { sky } from './sky';
import { createSun } from './sun';
import { trees } from './trees';

/* solid things first, front to back in spirit; the sky fills what is left, and
   what floats in the air is blended over it all */
const LAYERS: MakeLayer[] = [
  models,
  mage,
  ground,
  grass,
  panorama,
  shore,
  trees,
  sky,
  air,
];

/* seconds a resting picture is still drawn: after a step, for his hair and cape
   to settle, and after wake(), for a spell to run its course */
const SETTLE = 1.2;
const SPELL = 7;

export type Placed = { x: number; y: number; scale: number; seen: boolean };

export type World = {
  /** Walks to `at`, where whole numbers are the stops; he catches up smoothly. */
  goTo: (at: number, at_once?: boolean) => void;
  setDark: (dark: boolean, at_once?: boolean) => void;
  /** How much of the turn at the start is done: 0 looks back, 1 down the road;
      and the share of the width, from the left, that is uncovered by then. */
  turn: (share: number, uncovered: number) => void;
  /** Where an anchor is on the canvas in CSS pixels, and pixels per metre there. */
  place: (name: AnchorName) => Placed;
  /** Called after each drawn frame. */
  onFrame: (draw: (f: Frame) => void) => void;
  /** Peels the paint off right of this share of the width; 0 puts it back. */
  peek: (share: number) => void;
  /** What the last frame took. */
  stats: () => { calls: number; triangles: number; ms: number };
  resize: () => void;
  /** Draws again after something in the world changed. */
  wake: () => void;
  run: (running: boolean) => void;
  dispose: () => void;
};

/** Puts the camera a few steps behind him, `d` metres along the road. */
function follow(
  camera: PerspectiveCamera,
  at: number,
  d: number,
  portrait: boolean,
  time: number,
) {
  const rise = 1 - smooth(0, 0.7, at);
  const end = smooth(3.5, 4, at);
  /* down to the water: further back, the view level over the lake */
  const lake = smooth(4, 5, at);
  const back = lerp(lerp(7.2, 9.5, Math.max(rise, end)), 12.5, lake);
  const from = d - back - (portrait ? 1.6 : 0);
  const x = lerp(roadX(from), roadX(d), 0.35);
  const feet = heightAt(roadX(d), -d);
  const here = heightAt(x, -from);
  const slope = Math.max(here, feet - 1.4);
  /* on the stairs he is far below the camp, which the camera must clear */
  const land = lerp(slope, Math.max(feet, here - 2.5), lake);
  const up = lerp(lerp(2.5, 4.4, rise) + end * 0.4, 6.8, lake);
  const height = land + up + Math.sin(time * 0.5) * 0.02;
  camera.position.set(x, height, -from);
  const ahead = d + 13;
  const aim =
    lerp(feet, heightAt(roadX(ahead), -ahead), 0.5) + lerp(1.9, 2.4, end);
  const fov = portrait
    ? lerp(lerp(0.98, 1.08, smooth(0.1, 1, at)), 1.1, lake)
    : lerp(0.72, 0.9, lake);
  /* metres the sight must drop by, 13 m past him, to keep him above the foot */
  const tip = () => {
    const below = Math.atan2(height - feet - 0.3, back + (portrait ? 1.6 : 0));
    const room = Math.atan((0.5 + 0.14 * lake) * 1.85 * Math.tan(fov / 2));
    const down = Math.max(0, below - room) * smooth(4, 4.3, at);
    return Math.tan(down) * (back + 13);
  };
  camera.lookAt(
    lerp(roadX(ahead), roadX(d), 0.45),
    /* level over the water (makeRoom() lifts the horizon instead), tipped
       down on the stairs so that he stays in the picture */
    lerp(aim, height - tip(), lake),
    -ahead,
  );
  camera.fov = fov * MathUtils.RAD2DEG;
}

/* the bearing in degrees over the share of the turn done: it lingers over the
   lake, and the last key mirrors the one before, so it comes to rest */
const BEARING = keyed([
  [0, 142],
  [0.2, 132],
  [0.45, 115],
  [0.68, 92],
  [0.86, 30],
  [1, 0],
  [1.14, 30],
]);
const UP = new Vector3(0, 1, 0);

/** Turns the placed camera round where it stands, a little higher and looking
    down into the valley on the way. */
function turnFrom(camera: PerspectiveCamera, share: number) {
  if (share >= 1) return;
  const bearing = BEARING(share);
  const over = smooth(0, 80, bearing);
  camera.position.y += 3.4 * over;
  camera.rotateOnWorldAxis(UP, -bearing * MathUtils.DEG2RAD);
  camera.rotateX(-0.045 * over);
}

/** The land's height and the way to the road, for the shaders: see field(). */
async function terrain() {
  const { w, h } = FIELD;
  const data = await field();
  carve(data);
  const texture = new DataTexture(data, w, h, RGFormat, FloatType);
  /* full floats need an extension to be smoothed */
  texture.internalFormat = 'RG16F';
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The picture noise() reads: see glsl.ts. */
function noiseCells(renderer: WebGLRenderer) {
  const target = new WebGLRenderTarget(NOISE, NOISE, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
  });
  const quad = new FullScreenQuad(
    new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: `in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `precision highp float;\n${NOISE_FRAG}`,
    }),
  );
  renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(null);
  quad.material.dispose();
  quad.dispose();
  return target;
}

/** Hands the shaders the lamps nearest to him. */
function lightLamps(d: number, night: number) {
  const nearest = LAMPLIGHTS.map(({ at: [x, y, z], reach, lit }) => ({
    lamp: [x, y, z, reach * lit(d, night)] as const,
    far: Math.abs(-z - d),
  }))
    .toSorted((a, b) => a.far - b.far)
    .slice(0, LAMPS);
  shared.uLamp.value.forEach((lamp, i) =>
    lamp.set(...(nearest[i]?.lamp ?? ([0, 0, 0, 0] as const))),
  );
}

/** Frees everything under `root` that lives on the graphics card, but not what
    the shared uniforms hold: by now that can belong to the next world. */
function free(root: Object3D) {
  root.traverse((object) => {
    if (object instanceof SkinnedMesh) object.skeleton.dispose();
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    for (const material of [object.material, object.customDepthMaterial].flat())
      if (material instanceof Material) {
        if (material instanceof ShaderMaterial)
          for (const [name, { value }] of Object.entries(material.uniforms))
            if (value instanceof Texture && !(name in shared)) value.dispose();
        material.dispose();
      }
  });
}

export async function createWorld(
  canvas: HTMLCanvasElement,
  { still = false } = {},
): Promise<World> {
  /* asked for here because three's own is see-through: the soft edges of the
     trees would let the page show, and blending the canvas costs time */
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
  });
  if (!context) throw new Error('WebGL2 is not available');
  /* colours reach the screen as they are: our shaders leave out three's tone
     mapping and colour space conversion */
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  /* counted over a whole frame, the shadow map included */
  renderer.info.autoReset = false;

  const quality = watchQuality(context);
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.3, 700);
  const sun = createSun(quality.tier().shadow);
  scene.add(sun.light, sun.light.target);
  const land = await terrain();
  const cells = noiseCells(renderer);
  const layers = await Promise.all(LAYERS.map((make) => make(renderer)));
  const groups = layers.map(({ object }, i) => {
    /* three sorts by the nearest group first */
    const group = new Group().add(object);
    group.traverse((inner) => {
      if (inner instanceof Group) inner.renderOrder = i;
    });
    scene.add(group);
    return group;
  });

  let goal = 0;
  let at: number | null = null;
  let pace = 0;
  let darkGoal = 0;
  let dark: number | null = null;
  let time = 0;
  let last: number | null = null;
  let handle = 0;
  let running = false;
  let awake = 0;
  let peek = 0;
  let turned = 1;
  let lastTurned = 1;
  let uncovered = 1;
  let ms = 0;
  let drawn = 0;
  let listener: ((f: Frame) => void) | undefined;
  const way = new Vector3();
  const middle = new Vector3();

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    const { pixels, shadow } = quality.tier();
    /* where the screen's pixels are too small to see, fewer do */
    const ratio = Math.min(
      devicePixelRatio >= 2.5 ? 1.75 : devicePixelRatio,
      2,
      Math.sqrt(pixels / Math.max(width * height, 1)),
    );
    renderer.setDrawingBufferSize(width, height, ratio);
    /* three makes the map again at its new size */
    sun.shadow.mapSize.setScalar(shadow);
  };

  /* moves the picture's centre into the room beside the pages */
  const makeRoom = (stop: number, portrait: boolean) => {
    const { width, height } = canvas;
    /* no page stands beside the lake, so the picture is centred again */
    const x = portrait
      ? 0
      : -0.08 * smooth(0, 0.8, stop) * (1 - smooth(4, 5, stop));
    /* at the lake the view shifts down, to show more water than sky; on upright
       screens it does all along, as the sheets take the lower half */
    const y =
      0.14 * smooth(4, 5, stop) +
      (portrait
        ? 0.17 * smooth(0.1, 1, stop) * (1 - smooth(3.2, 4, stop)) +
          0.12 * smooth(3.2, 4, stop) * (1 - smooth(4, 5, stop))
        : 0);
    camera.setViewOffset(width, height, x * width, y * height, width, height);
  };

  const isStill = () => still || quality.tier().stills;
  const target = () => (quality.tier().stills ? Math.round(goal) : goal);

  const render = (dt: number) => {
    const began = performance.now();
    const stands = isStill();
    const to = target();
    if (!stands) time += dt;

    const before = at ?? to;
    at = stands ? to : MathUtils.damp(before, to, 5, dt);
    if (Math.abs(to - at) < 1e-4) at = to;
    const walked = (walkTo(at) - walkTo(before)) / Math.max(dt, 1e-3);
    pace = MathUtils.damp(pace, clamp(walked, -1, 1), 8, dt);
    dark = quality.tier().stills
      ? darkGoal
      : MathUtils.damp(dark ?? darkGoal, darkGoal, 4, dt);
    if (Math.abs(darkGoal - dark) < 0.002) dark = darkGoal;

    const { width, height } = canvas;
    const portrait = height > width;
    const d = walkTo(at);
    const light = lightAt(at, dark);
    follow(camera, at, d, portrait, time);
    turnFrom(camera, turned);
    makeRoom(at, portrait);
    camera.updateMatrixWorld();
    sun.follow(way.fromArray(light.sun), middle.fromArray(spot(d + 12)));

    /* set for every frame, as another world may have drawn since the last */
    shared.uField.value = land;
    shared.uNoise.value = cells.texture;
    shared.uShadowMap.value = sun.depthTexture;
    shared.uShadowMatrix.value = sun.shadow.matrix;
    shared.uTime.value = time;
    shared.uAt.value = at;
    shared.uEye.value.copy(camera.position);
    shared.uViewProj.value.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    shared.uSun.value.copy(way);
    shared.uNight.value = light.night;
    shared.uWind.value.z = stands ? 0 : 1;
    shared.uMage.value.fromArray(walkerAt(d));
    shared.uPace.value = Math.abs(pace);
    shared.uScreen.value.set(width, height);
    shared.uRatio.value = renderer.getPixelRatio();
    shared.uPeek.value = peek * width;
    shared.uQuality.value = quality.tier().detail;
    shared.uCol.value = light.colours;
    lightLamps(d, light.night);

    const frame: Frame = {
      time,
      dt,
      at,
      d,
      pace,
      dark,
      light,
      camera,
      mage: shared.uMage.value,
      portrait,
      still: stands,
      quality: quality.tier().detail,
      rests: quality.tier().rests,
      turning: turned < 1,
      skyStrips: quality.tier().skyStrips,
    };
    for (const layer of layers) layer.update?.(frame);
    renderer.shadowMap.needsUpdate =
      stands || drawn++ % quality.tier().shadowFrames === 0;
    renderer.info.reset();
    renderer.setScissorTest(uncovered < 1);
    renderer.setScissor(
      0,
      0,
      canvas.clientWidth * uncovered,
      canvas.clientHeight,
    );
    renderer.render(scene, camera);
    ms = lerp(performance.now() - began, ms, 0.9);
    listener?.(frame);
  };

  /* walking, turning, changing its light, or a spell running its course */
  const busy = () =>
    awake > 0 ||
    turned !== lastTurned ||
    Math.abs(target() - (at ?? 0)) > 2e-3 ||
    dark !== darkGoal;

  const tick = (now: number) => {
    handle = 0;
    if (!running) return;
    const { fps: most, idle } = quality.tier();
    const fps = busy() ? most : Math.min(most, idle);
    const took = last === null ? 0 : now - last;
    /* a little early is on time: frames do not come at exact intervals */
    if (last !== null && took < 1000 / fps - 4) {
      handle = requestAnimationFrame(tick);
      return;
    }
    last = now;
    const dt = Math.min(took / 1000, 0.05);
    /* before drawing, as a resized canvas is empty */
    if (quality.judge(took, fps)) resize();
    lastTurned = turned;
    render(dt);

    const moving = at !== target() || dark !== darkGoal;
    awake = Math.max(awake - dt, moving ? SETTLE : 0);
    if (isStill() ? moving : !quality.tier().rests || awake > 0)
      handle = requestAnimationFrame(tick);
    else last = null;
  };
  const draw = () => {
    if (running) handle ||= requestAnimationFrame(tick);
  };

  resize();
  /* off the main thread where the browser can, so the page stays smooth */
  await renderer.compileAsync(scene, camera);
  /* the first drawing of a thing still stalls, so each gets a frame of its own
     before the world is shown; twice round, as the sky takes some to be ready */
  for (const group of [...groups, ...groups]) {
    await pause();
    for (const other of groups) other.visible = other === group;
    render(0);
  }
  for (const group of groups) group.visible = true;
  at = dark = null;

  return {
    goTo: (to, atOnce) => {
      const before = at;
      goal = clamp(to, 0, 5);
      if (atOnce) at = target();
      if (at !== before || at !== target()) draw();
    },
    setDark: (isDark, atOnce) => {
      darkGoal = isDark ? 1 : 0;
      if (atOnce) dark = darkGoal;
      draw();
    },
    turn: (share, open) => {
      if (share === turned && open === uncovered) return;
      turned = share;
      uncovered = open;
      draw();
    },
    place: (name) => {
      const point = new Vector3(...ANCHORS[name]).applyMatrix4(
        camera.matrixWorldInverse,
      );
      const depth = -point.z;
      const { x, y } = point.applyMatrix4(camera.projectionMatrix);
      const { clientWidth, clientHeight } = canvas;
      const seen = depth > 0.5;
      const half = Math.tan((camera.fov / 2) * MathUtils.DEG2RAD);
      return {
        x: ((x + 1) / 2) * clientWidth,
        y: ((1 - y) / 2) * clientHeight,
        scale: seen ? clientHeight / 2 / half / depth : 0,
        seen: seen && Math.abs(x) < 1.3 && Math.abs(y) < 1.3,
      };
    },
    onFrame: (call) => {
      listener = call;
    },
    peek: (share) => {
      peek = share;
      draw();
    },
    stats: () => {
      const { calls, triangles } = renderer.info.render;
      return { calls, triangles, ms };
    },
    resize: () => {
      resize();
      draw();
    },
    wake: () => {
      awake = SPELL;
      draw();
    },
    run: (on) => {
      if (on === running) return;
      last = null;
      running = on;
      draw();
    },
    dispose: () => {
      running = false;
      cancelAnimationFrame(handle);
      for (const layer of layers) layer.dispose?.();
      free(scene);
      land.dispose();
      cells.dispose();
      sun.light.dispose();
      sun.depthTexture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
