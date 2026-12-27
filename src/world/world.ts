import {
  DataTexture,
  DefaultLoadingManager,
  DoubleSide,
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
  Vector2,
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
import type { Frame, Layer, MakeLayer } from './layer';
import { ANCHORS, LAMPLIGHTS, type AnchorName } from './layout';
import { mage } from './mage';
import { clamp, keyed, lerp, pause, smooth } from './math';
import { models } from './models';
import { lightAt } from './palette';
import { carve, FLYING, panorama } from './panorama';
import { watchQuality } from './quality';
import { FIELD, field, heightAt, roadX, spot, walkerAt, walkTo } from './route';
import { shore } from './shore';
import { sky } from './sky';
import { createSun } from './sun';
import { trees } from './trees';
import { createVista, ROTATES, type Piece } from './vista';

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
  /** Tells what share of the width is uncovered at any share of the turn, so
      that the turn's view can be painted ahead. */
  sweep: (open: (share: number) => number) => void;
  /** Where an anchor is on the canvas in CSS pixels, and pixels per meter there. */
  place: (name: AnchorName) => Placed;
  /** Called after each frame, with null when the world leaves the picture to the
      page's still one. */
  onFrame: (draw: (f: Frame | null) => void) => void;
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

/** Puts the camera a few steps behind him, `d` meters along the road. */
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
  /* meters the sight must drop by, 13 m past him, to keep him above the foot */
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

/* moves the picture's center into the room beside the pages */
const makeRoom = (
  of: PerspectiveCamera,
  stop: number,
  width: number,
  height: number,
) => {
  const portrait = height > width;
  /* no page stands beside the lake, so the picture is centerd again */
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
  of.setViewOffset(width, height, x * width, y * height, width, height);
};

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

/** How far the camera is from where it stands on the road, 0..1. */
const away = (bearing: number) => smooth(0, ROTATES, bearing);

/** Turns the placed camera round where it stands, a little higher and looking
    down into the valley on the way. */
function turnFrom(camera: PerspectiveCamera, bearing: number) {
  const over = away(bearing);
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

function freeLayer(layer: Layer) {
  layer.dispose?.();
  free(layer.object);
}

/** Compiles what the shadow map draws with, which compileAsync() leaves out. */
function compileCasters(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  map: WebGLRenderTarget,
) {
  const casters: Mesh[] = [];
  scene.traverse((object) => {
    if (object instanceof Mesh && object.castShadow) casters.push(object);
  });
  renderer.setRenderTarget(map);
  const compiled = casters.map((mesh) => {
    const { material, children } = mesh;
    const paint = material as Material;
    const depth = mesh.customDepthMaterial as Material;
    /* as the shadow map will set them, or it would compile another program */
    depth.side = DoubleSide;
    depth.alphaTest = paint.alphaToCoverage ? 0.5 : paint.alphaTest;
    mesh.material = depth;
    mesh.children = [];
    const done = renderer.compileAsync(mesh, camera, scene);
    mesh.material = material;
    mesh.children = children;
    return done;
  });
  renderer.setRenderTarget(null);
  return Promise.all(compiled);
}

/** The canvas's context, or null without WebGL2. */
export const contextOf = (canvas: HTMLCanvasElement) =>
  /* asked for here because three's own is see-through: the soft edges of the
     trees would let the page show, and blending the canvas costs time */
  canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
  });

/**
 * Rejects, with everything freed, when `life` is aborted before the world is
 * ready. A shader that does not link aborts it, also later on.
 */
export async function createWorld(
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  life: AbortController,
  still: boolean,
): Promise<World> {
  const { signal } = life;
  signal.throwIfAborted();
  const aborted = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason)),
  );
  const unlessAborted = <T>(work: Promise<T>) => Promise.race([work, aborted]);
  /* colors reach the screen as they are: our shaders leave out three's tone
     mapping and color space conversion */
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  /* counted over a whole frame, the shadow map included */
  renderer.info.autoReset = false;
  let broken: Error | undefined;
  /* only noted, as three calls this in the middle of drawing */
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    const log = [
      gl.getProgramInfoLog(program),
      gl.getShaderInfoLog(vertex),
      gl.getShaderInfoLog(fragment),
    ].join('\n');
    broken = new Error(`A shader program did not link: ${log}`);
  };

  const quality = watchQuality(context);
  /* the one in force: a step waits until the turn is over */
  let tier = quality.tier();
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.3, 700);
  const sun = createSun(tier.shadow);
  scene.add(sun.light, sun.light.target);
  camera.layers.enable(FLYING);
  const vista = createVista(renderer);
  let land: DataTexture | undefined;
  let cells: WebGLRenderTarget | undefined;
  const layers: Layer[] = [];
  let groups: Group[] = [];
  let disposed = false;
  const dispose = () => {
    disposed = true;
    running = false;
    cancelAnimationFrame(handle);
    clearTimeout(pending);
    vista.dispose();
    layers.forEach(freeLayer);
    land?.dispose();
    cells?.dispose();
    sun.light.dispose();
    sun.depthTexture.dispose();
    renderer.dispose();
    /* gives the memory back now; three warns if it is already lost */
    if (!context.isContextLost()) renderer.forceContextLoss();
  };

  let goal = 0;
  let at: number | null = null;
  let pace = 0;
  let darkGoal = 0;
  let dark: number | null = null;
  /* seconds: of the world, and of what flies over a painted view of it */
  let time = 0;
  let flight = 0;
  let last: number | null = null;
  let handle = 0;
  let pending = 0;
  let running = false;
  let awake = 0;
  let peek = 0;
  let turned = 1;
  let lastTurned = 1;
  let uncovered = 1;
  let resizeDue = false;
  let ms = 0;
  let drawn = 0;
  let listener: ((f: Frame | null) => void) | undefined;
  let open: ((share: number) => number) | undefined;
  /* what the painted view was made for, and at what time */
  let held: { key: string; time: number } | undefined;
  const way = new Vector3();
  const middle = new Vector3();
  const ahead = new Vector3();
  const size = new Vector2();
  const rotating = new PerspectiveCamera();

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    const { pixels, shadow } = tier;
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

  /* a new size or tier would jolt a turn in progress, so it waits for its end;
     a turned screen is a new picture anyway, and does not */
  const apply = () => {
    if (!resizeDue && tier === quality.tier()) return;
    const turning = turned > 0 && turned < 1 && uncovered > 0;
    const { clientWidth, clientHeight, width, height } = canvas;
    const shape = (clientWidth * height) / (clientHeight * width || 1);
    if (turning && Math.abs(shape - 1) < 0.1) return;
    tier = quality.tier();
    resizeDue = false;
    resize();
  };

  const isStill = () => still || tier.stills;
  const target = () => (tier.stills ? Math.round(goal) : goal);

  /** Sets what every shader reads for a view from `from` of the road at `stop`,
      and says what the layers need to know of it. */
  const lay = (
    from: PerspectiveCamera,
    stop: number,
    night: number,
    dt: number,
  ): Frame => {
    const d = walkTo(stop);
    const light = lightAt(stop, night);
    sun.follow(way.fromArray(light.sun), middle.fromArray(spot(d + 12)));

    /* set for every frame, as another world may have drawn since the last */
    shared.uField.value = land!;
    shared.uNoise.value = cells!.texture;
    shared.uShadowMap.value = sun.depthTexture;
    shared.uShadowMatrix.value = sun.shadow.matrix;
    shared.uAt.value = stop;
    shared.uEye.value.copy(from.position);
    shared.uViewProj.value.multiplyMatrices(
      from.projectionMatrix,
      from.matrixWorldInverse,
    );
    shared.uSun.value.copy(way);
    shared.uNight.value = light.night;
    shared.uWind.value.z = isStill() ? 0 : 1;
    shared.uMage.value.fromArray(walkerAt(d));
    shared.uPace.value = Math.abs(pace);
    shared.uQuality.value = tier.detail;
    shared.uCol.value = light.colors;
    lightLamps(d, light.night);

    return {
      time,
      dt,
      at: stop,
      d,
      pace,
      dark: night,
      light,
      camera: from,
      mage: shared.uMage.value,
      portrait: canvas.height > canvas.width,
      still: isStill(),
      quality: tier.detail,
      rests: tier.rests,
      turning: turned < 1,
      skyStrips: tier.skyStrips,
      tiles: null,
    };
  };

  /** Heads the grass's boxes `turn` degrees right of where `of` looks. */
  const head = (of: PerspectiveCamera, turn: number) => {
    of.getWorldDirection(ahead).applyAxisAngle(UP, -turn * MathUtils.DEG2RAD);
    shared.uAhead.value.set(ahead.x, ahead.z).normalize();
  };

  const pose = (of: PerspectiveCamera, bearing: number) => {
    const { width, height } = canvas;
    follow(of, 0, walkTo(0), height > width, time);
    turnFrom(of, bearing);
    of.aspect = width / height;
    makeRoom(of, 0, width, height);
    of.updateMatrixWorld();
  };

  const heldKey = () =>
    [
      canvas.width,
      canvas.height,
      darkGoal,
      tier.pixels,
      tier.detail,
      tier.shadow,
    ].join();
  const holds = () =>
    held?.key === heldKey() && held.time === time && dark === darkGoal;

  const show = (frame: Frame, fresh: boolean, bearing: number) => {
    renderer.info.reset();
    renderer.getSize(size);
    renderer.setScissorTest(uncovered < 1);
    renderer.setScissor(0, 0, size.x * uncovered, size.y);
    /* the cards turn with the eye wherever it is: they stand for far things */
    vista.land.position.copy(camera.position);
    vista.sky.position.copy(camera.position);
    const near = fresh && frame.at < 0.05;
    if (near && turned < 1 && bearing >= ROTATES && vista.has('land')) {
      /* the painted view, and over it what flies */
      renderer.render(vista.land, camera);
      layers[LAYERS.indexOf(panorama)].update?.(frame);
      camera.layers.set(FLYING);
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = true;
      camera.layers.set(0);
      camera.layers.enable(FLYING);
      return;
    }
    vista.sky.visible = false;
    if (near && vista.has('sky')) frame.tiles = vista.sky;
    for (const layer of layers) layer.update?.(frame);
    renderer.shadowMap.needsUpdate =
      frame.still || drawn++ % tier.shadowFrames === 0;
    renderer.render(scene, camera);
  };

  const render = (dt: number) => {
    /* software would turn at a few frames a second, so the page's still picture
       stands in until the turn is over */
    if (tier.stills && turned < 1) {
      listener?.(null);
      return;
    }
    const began = performance.now();
    const stands = isStill();
    const to = target();
    const fresh = holds();
    /* the world holds its breath while a painted view of it is turned past, and
       while none of it is seen, so that the view matches when the turn ends. A
       view it has moved on from is not shown again: the turn is then drawn live */
    if (!stands) {
      flight += dt;
      if (turned === 1 || (uncovered > 0 && !fresh)) time += dt;
    }

    const before = at ?? to;
    at = stands ? to : MathUtils.damp(before, to, 5, dt);
    if (Math.abs(to - at) < 1e-4) at = to;
    const walked = (walkTo(at) - walkTo(before)) / Math.max(dt, 1e-3);
    pace = MathUtils.damp(pace, clamp(walked, -1, 1), 8, dt);
    dark = tier.stills
      ? darkGoal
      : MathUtils.damp(dark ?? darkGoal, darkGoal, 4, dt);
    if (Math.abs(darkGoal - dark) < 0.002) dark = darkGoal;

    const { width, height } = canvas;
    const bearing = turned < 1 ? BEARING(turned) : 0;
    follow(camera, at, walkTo(at), height > width, time);
    turnFrom(camera, bearing);
    makeRoom(camera, at, width, height);
    camera.updateMatrixWorld();

    const frame = lay(camera, at, dark, dt);
    shared.uTime.value = time;
    shared.uFlight.value = flight;
    shared.uScreen.value.set(width, height);
    shared.uPicture.value.set(width, height);
    shared.uRatio.value = renderer.getPixelRatio();
    shared.uPeek.value = peek * width;
    shared.uRim.value = 1 - away(bearing);
    head(camera, fresh ? vista.offset() * away(bearing) : 0);

    /* nothing of the canvas is seen: the picture is left alone */
    if (uncovered > 0) show(frame, fresh, bearing);
    ms = lerp(performance.now() - began, ms, 0.9);
    listener?.(frame);
  };

  /* walking, turning, changing its light, or a spell running its course */
  const busy = () =>
    awake > 0 ||
    turned !== lastTurned ||
    Math.abs(target() - (at ?? 0)) > 2e-3 ||
    dark !== darkGoal;

  /** Paints one piece of the turn's view onto the canvas. */
  const paintPiece = (piece: Piece) => {
    const { camera: from, density, width, height } = piece;
    const ratio = renderer.getPixelRatio();
    const frame = lay(from, 0, darkGoal, 0);
    frame.turning = true;
    frame.skyStrips = 0;
    shared.uTime.value = time;
    shared.uScreen.value.set(width, height);
    shared.uPicture.value
      .set(canvas.width, canvas.height)
      .multiplyScalar(density);
    shared.uRatio.value = ratio * density;
    shared.uPeek.value = 0;
    shared.uRim.value = 0;
    pose(rotating, ROTATES);
    head(rotating, vista.offset());
    vista.sky.visible = false;
    /* the layers see the whole tile, then the camera narrows to the piece */
    for (const layer of layers) layer.update?.(frame);
    piece.narrow();
    shared.uViewProj.value.multiplyMatrices(
      from.projectionMatrix,
      from.matrixWorldInverse,
    );
    renderer.getSize(size);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width / ratio, height / ratio);
    const only = piece.kind === 'sky';
    for (const [i, group] of groups.entries())
      group.visible = !only || LAYERS[i] === sky;
    renderer.shadowMap.needsUpdate = piece.first;
    renderer.render(scene, from);
    for (const group of groups) group.visible = true;
    renderer.setViewport(0, 0, size.x, size.y);
  };

  /* between frames, while nothing of the road is seen */
  const hold = () => {
    pending = 0;
    if (disposed || context.isContextLost()) return;
    /* well down the road it is only memory, and software cannot afford it */
    if (goal > 1.2 || tier.stills) {
      vista.drop();
      held = undefined;
      return;
    }
    if (document.hidden) return schedule(1000);
    if (still || !open || goal > 0 || uncovered > 0) return;
    /* what nobody sees need not ease into place, and may not be running to */
    at = target();
    dark = darkGoal;
    if (!holds()) {
      held = { key: heldKey(), time };
      vista.plan({
        pose,
        bearing: BEARING,
        open,
        width: canvas.width,
        height: canvas.height,
        sky: tier.skyStrips > 0,
      });
    } else if (vista.done()) return;
    const more = vista.step(paintPiece);
    /* a program first used by this piece may not have linked */
    if (broken) life.abort(broken);
    if (disposed) return;
    /* its time is not a late frame's */
    last = null;
    if (more) schedule(60);
  };
  const schedule = (delay = 200) => {
    if (!disposed) pending ||= window.setTimeout(hold, delay);
  };

  const tick = (now: number) => {
    handle = 0;
    if (!running) return;
    const { fps: most, idle } = tier;
    const fps = busy() ? most : Math.min(most, idle);
    const took = last === null ? 0 : now - last;
    /* a little early is on time: frames do not come at exact intervals */
    if (last !== null && took < 1000 / fps - 4) {
      handle = requestAnimationFrame(tick);
      return;
    }
    last = now;
    const dt = Math.min(took / 1000, 0.05);
    if (uncovered > 0) quality.judge(took, fps);
    /* before drawing, as a resized canvas is empty */
    apply();
    lastTurned = turned;
    render(dt);
    /* a program first used by this frame may not have linked */
    if (broken) life.abort(broken);
    if (!running) return;
    schedule();

    const moving = at !== target() || dark !== darkGoal;
    awake = Math.max(awake - dt, moving ? SETTLE : 0);
    if (isStill() ? moving : !tier.rests || awake > 0)
      handle = requestAnimationFrame(tick);
    else last = null;
  };
  const draw = () => {
    if (running) handle ||= requestAnimationFrame(tick);
  };

  const build = async () => {
    land = await unlessAborted(terrain());
    cells = noiseCells(renderer);
    /* by place, as they arrive in any order */
    const made = await unlessAborted(
      Promise.all(
        LAYERS.map(async (make) => {
          const layer = await make(renderer, scene);
          if (disposed) freeLayer(layer);
          else layers.push(layer);
          return layer;
        }),
      ),
    );
    layers.splice(0, layers.length, ...made);
    groups = made.map(({ object }, i) => {
      /* three sorts by the nearest group first */
      const group = new Group().add(object);
      group.traverse((inner) => {
        if (inner instanceof Group) inner.renderOrder = i;
      });
      scene.add(group);
      return group;
    });
    groups[LAYERS.indexOf(sky)].add(vista.sky);

    resize();
    /* all at once, and off the main thread where the browser can, so the page
       stays smooth; the cloth sky is not waited for */
    if (tier.skyStrips && !still)
      for (const layer of layers) void layer.prepare?.(camera);
    await unlessAborted(
      Promise.all([
        renderer.compileAsync(scene, camera),
        vista.compile(camera, scene),
        compileCasters(
          renderer,
          scene,
          camera,
          sun.shadow.map as WebGLRenderTarget,
        ),
      ]),
    );
    /* the first drawing of a thing still stalls, so each gets a frame of its
       own before the world is shown; twice round, as the sky takes some to be
       ready */
    for (const group of [...groups, ...groups]) {
      await unlessAborted(pause());
      for (const other of groups) other.visible = other === group;
      render(0);
      if (broken) throw broken;
    }
    for (const group of groups) group.visible = true;
    at = dark = null;
    /* a lost context draws nothing and says nothing */
    if (context.isContextLost()) throw new Error('The WebGL context was lost');
  };
  try {
    await build();
  } catch (error) {
    /* a hanging request would otherwise be joined by the next try */
    DefaultLoadingManager.abort();
    dispose();
    throw error;
  }

  return {
    goTo: (to, atOnce) => {
      const before = at;
      goal = clamp(to, 0, 5);
      if (atOnce) at = target();
      if (at !== before || at !== target()) draw();
      schedule();
    },
    setDark: (isDark, atOnce) => {
      darkGoal = isDark ? 1 : 0;
      if (atOnce) dark = darkGoal;
      draw();
      /* after the page's own crossfade */
      clearTimeout(pending);
      pending = 0;
      schedule(1000);
    },
    turn: (share, shows) => {
      if (share === turned && shows === uncovered) return;
      const uncovers = uncovered === 0 && shows > 0;
      turned = share;
      uncovered = shows;
      apply();
      /* drawn at once: the next frame would show what was left on the canvas */
      if (uncovers && !context.isContextLost()) render(0);
      draw();
      schedule();
    },
    sweep: (of) => {
      open = of;
      schedule(500);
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
      /* the page redraws itself on the first frame, so before the turn it is told
         at once: that would otherwise fall on the first scroll */
      if (uncovered === 0) render(0);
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
      resizeDue = true;
      apply();
      draw();
      schedule();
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
    dispose,
  };
}
