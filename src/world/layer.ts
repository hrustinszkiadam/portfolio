import type {
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Light } from './palette';

/** What is true of the frame about to be drawn. */
export type Frame = {
  time: number;
  /** Seconds since the last frame, at most 0.05. */
  dt: number;
  /** How many stops have been walked, 0..4. */
  at: number;
  /** Meters walked along the road. */
  d: number;
  /** 1 walking on, -1 walking back, easing through 0 at rest. */
  pace: number;
  /** 0 by day, 1 by night, eased while the theme changes. */
  dark: number;
  light: Light;
  /** Already in place, its matrices up to date. */
  camera: PerspectiveCamera;
  /** The mage's feet. */
  mage: Vector3;
  portrait: boolean;
  /** Reduced motion: draw a still picture, nothing moves by itself. */
  still: boolean;
  /** 1 full detail, less on slow devices. */
  quality: number;
  /** The slowest devices: the picture comes to rest when he does. */
  rests: boolean;
  /** The camera is coming round from the lake to the road. */
  turning: boolean;
  /** Over how many frames the sky is painted ahead; 0: anew for each. */
  skyStrips: number;
  /** The sky painted ahead, standing in for the sky layer's own. */
  tiles: Object3D | null;
};

/** One layer of the picture. The world draws them in the order of LAYERS. */
export type Layer = {
  object: Object3D;
  /** Called before each frame, ahead of the shadow map. */
  update?: (f: Frame) => void;
  /** Starts compiling what a tier that paints the sky ahead needs on top. */
  prepare?: (camera: PerspectiveCamera) => Promise<void>;
  /** Only for what the world cannot find in `object`: it frees geometries,
      materials, skeletons and the textures in uniforms by itself. */
  dispose?: () => void;
};

export type MakeLayer = (
  renderer: WebGLRenderer,
  scene: Scene,
) => Layer | Promise<Layer>;
