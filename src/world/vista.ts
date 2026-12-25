/*
 * The view from the start of the road, painted ahead, so that the turn only has
 * to slide it. While the camera only rotates, one perspective tile holds the whole
 * picture; after that two more hold the sky, which does not mind the camera's
 * sinking. A tile is painted on the canvas itself, a piece at a time, with the
 * same programs and the same smoothing as the live picture, and copied off it.
 * The pieces are then hung round the eye as cards.
 */

import {
  BufferAttribute,
  BufferGeometry,
  FramebufferTexture,
  GLSL3,
  Group,
  LinearFilter,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  RGBFormat,
  Scene,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three';

/* tile pixels to screen pixels: a turned tile is resampled, which softens it */
const LAND = 1.1;
/* the sky ahead must match the live one it hands over to; the rest is in passing */
const AHEAD = 1;
const ASIDE = 0.75;
/* the lowest elevation in degrees at which the sky can show past the land */
const SKYLINE = -10;
/* the bearing from which the camera only rotates */
export const ROTATES = 80;

type Kind = 'land' | 'sky';

/** Places a camera as the frame at this bearing of the turn has it. */
type Pose = (camera: PerspectiveCamera, bearing: number) => void;

export type Sweep = {
  pose: Pose;
  /** The bearing and the uncovered share of the width over the turn's share. */
  bearing: (share: number) => number;
  open: (share: number) => number;
  /** The picture's size in pixels. */
  width: number;
  height: number;
  sky: boolean;
};

export type Piece = {
  kind: Kind;
  /** The tile's camera, not yet narrowed to the piece: see narrow(). */
  camera: PerspectiveCamera;
  /** Tile pixels to screen pixels. */
  density: number;
  width: number;
  height: number;
  /** The first of the picture: the shadow map is not yet drawn. */
  first: boolean;
  narrow: () => void;
};

type Ray = { bearing: number; x: number; y: number };

type Tile = {
  kind: Kind;
  camera: PerspectiveCamera;
  density: number;
  width: number;
  height: number;
  /** Rows from the top that are ever seen, and so painted. */
  rows: number;
};

const CARD_VERTEX = `
out vec2 vUv;
void main() {
  vUv = uv;
  /* at the far plane, so the sky tiles fill only what the land leaves */
  gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
}`;

const CARD_FRAGMENT = `
in vec2 vUv;
uniform sampler2D uMap;
out vec4 outColor;
void main() {
  outColor = texture(uMap, vUv);
}`;

const card = (kind: Kind) =>
  new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { uMap: { value: null } },
    vertexShader: CARD_VERTEX,
    fragmentShader: CARD_FRAGMENT,
    depthWrite: false,
    depthTest: kind === 'sky',
  });

/** A card's two triangles, from its four corners. */
const quad = (corners: number[]) => {
  const geometry = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array(corners), 3))
    .setAttribute(
      'uv',
      new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2),
    );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
};

/** The directions the screen sees along these rays. */
const look = (pose: Pose, rays: Ray[]) => {
  const camera = new PerspectiveCamera();
  return rays.map(({ bearing, x, y }) => {
    pose(camera, bearing);
    return new Vector3(x, y, 0.5)
      .applyMatrix4(camera.projectionMatrixInverse)
      .applyQuaternion(camera.quaternion);
  });
};

const azimuth = ({ x, z }: Vector3) => Math.atan2(x, -z) * MathUtils.RAD2DEG;

const rays = (bearing: number, open: number) =>
  Array.from({ length: 9 }, (_, i) => -1 + (i / 8) * 2 * open).flatMap((x) =>
    [-1, 0, 1].map((y) => ({ bearing, x, y })),
  );

export function createVista(renderer: WebGLRenderer) {
  const land = new Scene();
  const sky = new Group();
  sky.visible = false;
  /* kept from the start, so that their program is compiled with the rest */
  const spare = { land: card('land'), sky: card('sky') };

  let queue: { tile: Tile; x: number; y: number; w: number; h: number }[] = [];
  let painted = 0;
  let offset = 0;

  const drop = () => {
    for (const mesh of [...land.children, ...sky.children] as Mesh<
      BufferGeometry,
      ShaderMaterial
    >[]) {
      mesh.geometry.dispose();
      (mesh.material.uniforms.uMap.value as FramebufferTexture).dispose();
      mesh.material.dispose();
    }
    land.clear();
    sky.clear();
    sky.visible = false;
    queue = [];
    painted = 0;
  };

  /** A tile facing `bearing` just large enough for the rays. */
  const tile = (
    { pose, height }: Sweep,
    kind: Kind,
    bearing: number,
    seen: Vector3[],
    density: number,
  ): Tile => {
    const camera = new PerspectiveCamera();
    pose(camera, bearing);
    const focal = (height / 2) * camera.projectionMatrix.elements[5];
    const back = camera.quaternion.clone().invert();
    let tanX = 0;
    let tanY = 0;
    let low = 0;
    for (const ray of seen) {
      const up = ray.clone();
      if (kind === 'sky')
        up.y = Math.max(
          up.y,
          Math.hypot(up.x, up.z) * Math.tan(SKYLINE * MathUtils.DEG2RAD),
        );
      const { x, y, z } = up.applyQuaternion(back);
      tanX = Math.max(tanX, Math.abs(x / z));
      tanY = Math.max(tanY, Math.abs(y / z));
      low = Math.min(low, y / -z);
    }
    const most = renderer.capabilities.maxTextureSize;
    const scale = Math.min(
      density,
      most / (2 * focal * Math.max(tanX, tanY) * 1.02),
    );
    const w = Math.floor(2 * tanX * 1.02 * focal * scale);
    const h = Math.floor(2 * tanY * 1.02 * focal * scale);
    camera.fov = 2 * Math.atan(tanY * 1.02) * MathUtils.RAD2DEG;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const rows = Math.ceil((h / 2) * (1 - low / tanY));
    return { kind, camera, density: scale, width: w, height: h, rows };
  };

  const tiles = (sweep: Sweep) => {
    const { pose, bearing, open } = sweep;
    const ahead = new PerspectiveCamera();
    pose(ahead, 0);
    const middle = azimuth(ahead.getWorldDirection(new Vector3()));
    const half =
      Math.atan(1 / ahead.projectionMatrix.elements[0]) * MathUtils.RAD2DEG;

    const turning = [rays(ROTATES, 1)];
    for (let share = 0; share <= 1; share += 0.01)
      if (bearing(share) >= ROTATES && open(share) > 0)
        turning.push(rays(bearing(share), open(share)));
    const seen = look(pose, turning.flat());
    const spread = seen.map(azimuth);
    const all = [
      tile(
        sweep,
        'land',
        (Math.min(...spread) + Math.max(...spread)) / 2 - middle,
        seen,
        LAND,
      ),
    ];
    if (!sweep.sky) return all;

    const sinking = look(
      pose,
      Array.from({ length: 21 }, (_, i) => rays((i / 20) * ROTATES, 1)).flat(),
    );
    const split = half * 1.1;
    const aside = sinking.filter((ray) => azimuth(ray) - middle > split - 2);
    const far = Math.max(...aside.map(azimuth)) - middle;
    all.push(
      tile(sweep, 'sky', (split - 2 + far) / 2, aside, ASIDE),
      tile(
        sweep,
        'sky',
        0,
        sinking.filter((ray) => azimuth(ray) - middle <= split),
        AHEAD,
      ),
    );
    return all;
  };

  /** Pieces small enough for the canvas, and for one idle moment each. */
  const cut = (of: Tile, width: number, height: number) => {
    const columns = Math.ceil(of.width / (width / 2));
    const rows = Math.ceil(of.rows / (height * 0.7));
    return Array.from({ length: columns * rows }, (_, i) => {
      const column = i % columns;
      const row = Math.floor(i / columns);
      const x = Math.floor((of.width * column) / columns);
      const y = Math.floor((of.rows * row) / rows);
      return {
        tile: of,
        x,
        y,
        w: Math.floor((of.width * (column + 1)) / columns) - x,
        h: Math.floor((of.rows * (row + 1)) / rows) - y,
      };
    });
  };

  /** Copies what was just painted and hangs it round the eye. */
  const hang = ({ tile: of, x, y, w, h }: (typeof queue)[number]) => {
    const texture = new FramebufferTexture(w, h);
    /* the canvas has no alpha, and three leaves this format unsized */
    texture.format = RGBFormat;
    texture.internalFormat = 'RGB8';
    texture.minFilter = texture.magFilter = LinearFilter;
    renderer.copyFramebufferToTexture(texture);

    const tanY = Math.tan((of.camera.fov / 2) * MathUtils.DEG2RAD);
    const tanX = tanY * of.camera.aspect;
    const west = tanX * ((2 * x) / of.width - 1);
    const right = tanX * ((2 * (x + w)) / of.width - 1);
    const top = tanY * (1 - (2 * y) / of.height);
    const bottom = tanY * (1 - (2 * (y + h)) / of.height);
    const geometry = quad(
      [
        [west, bottom],
        [right, bottom],
        [right, top],
        [west, top],
      ].flatMap(([u, v]) => [u * 10, v * 10, -10]),
    );
    const material = card(of.kind);
    material.uniforms.uMap.value = texture;
    const mesh = new Mesh(geometry, material);
    mesh.quaternion.copy(of.camera.quaternion);
    mesh.frustumCulled = false;
    (of.kind === 'land' ? land : sky).add(mesh);
  };

  return {
    /** The land's cards, drawn by themselves in place of the world. */
    land,
    /** The sky's cards, to be drawn in the sky's place. */
    sky,
    /* a program depends on the geometry and on the lights of the scene it is
       drawn in: the land's cards are drawn by themselves, the sky's in the
       world */
    compile: (camera: PerspectiveCamera, world: Scene) =>
      Promise.all(
        (
          [
            [spare.land, land],
            [spare.sky, world],
          ] as const
        ).map(([material, into]) =>
          renderer.compileAsync(
            new Mesh(quad(Array<number>(12).fill(0)), material),
            camera,
            into,
          ),
        ),
      ),
    /** Degrees from the bearing ROTATES to the middle of the land's tile. */
    offset: () => offset,
    /** Forgets the pictures and plans new ones. */
    plan(sweep: Sweep) {
      drop();
      const planned = tiles(sweep);
      const up = planned[0].camera.getWorldDirection(new Vector3());
      const at = new PerspectiveCamera();
      sweep.pose(at, ROTATES);
      const rotates = at.getWorldDirection(new Vector3());
      offset =
        MathUtils.euclideanModulo(azimuth(up) - azimuth(rotates) + 180, 360) -
        180;
      queue = planned.flatMap((of) => cut(of, sweep.width, sweep.height));
    },
    /** Has `paint` draw the next piece and keeps it; false once all are made. */
    step(paint: (piece: Piece) => void) {
      const next = queue.shift();
      if (!next) return false;
      const { tile: of, x, y, w, h } = next;
      const camera = of.camera.clone();
      paint({
        kind: of.kind,
        camera,
        density: of.density,
        width: w,
        height: h,
        first: painted++ === 0,
        narrow: () => {
          camera.setViewOffset(of.width, of.height, x, y, w, h);
          camera.updateMatrixWorld();
        },
      });
      hang(next);
      return queue.length > 0;
    },
    /** Whether all of this kind's cards are hung. */
    has: (kind: Kind) =>
      (kind === 'land' ? land : sky).children.length > 0 &&
      !queue.some(({ tile: of }) => of.kind === kind),
    done: () => queue.length === 0,
    drop,
    dispose: () => {
      drop();
      for (const material of Object.values(spare)) material.dispose();
    },
  };
}
