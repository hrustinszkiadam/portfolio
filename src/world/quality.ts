/*
 * How much a device is asked to do. It starts on the tier its hardware suggests
 * and moves down when frames keep coming late.
 */

export type Tier = {
  /** The most pixels the picture may have. */
  pixels: number;
  /** Width of the shadow map, and how many frames each is used for. */
  shadow: number;
  shadowFrames: number;
  /** Over how many frames the sky is painted ahead; 0: anew for each. */
  skyStrips: number;
  /** Share of the grass, and of other small things. */
  detail: number;
  /** The most frames a second, and while nobody walks and only the grass sways. */
  fps: number;
  idle: number;
  /** Stands still while she does, and is only drawn again when something changes. */
  rests: boolean;
  /** Shows a still picture per stop, as under reduced motion. */
  stills: boolean;
};

const FULL: Tier = {
  pixels: 9e6,
  shadow: 4096,
  shadowFrames: 1,
  skyStrips: 0,
  detail: 1,
  fps: 120,
  idle: 60,
  rests: false,
  stills: false,
};
const LIGHT: Tier = {
  ...FULL,
  pixels: 2.5e6,
  shadow: 2048,
  shadowFrames: 2,
  skyStrips: 6,
  fps: 60,
  idle: 30,
};
const TIERS: Tier[] = [
  FULL,
  LIGHT,
  { ...LIGHT, pixels: 1.1e6, shadow: 1024, detail: 0.5 },
  {
    ...LIGHT,
    pixels: 0.5e6,
    shadow: 1024,
    detail: 0.4,
    fps: 30,
    rests: true,
  },
  /* drawn so seldom that it can afford a sharper picture again */
  {
    ...LIGHT,
    pixels: 1.1e6,
    shadow: 1024,
    shadowFrames: 1,
    skyStrips: 0,
    detail: 0.5,
    fps: 30,
    rests: true,
    stills: true,
  },
];
const STILLS = TIERS.length - 1;
const RESTS = STILLS - 1;

export function rendererName(gl: WebGL2RenderingContext) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(
    gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
  );
}

export const isSoftware = (name: string) =>
  /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);

function firstTier(gl: WebGL2RenderingContext) {
  const name = rendererName(gl);
  if (isSoftware(name)) return STILLS;
  const { deviceMemory = 8 } = navigator as { deviceMemory?: number };
  /* Safari hides how many cores there are, and reports as few as two */
  const cores = /apple/i.test(name) ? 8 : navigator.hardwareConcurrency;
  if (deviceMemory <= 2 || cores <= 2) return RESTS;
  if (deviceMemory <= 4 || cores <= 4) return 2;
  const coarse = matchMedia('(pointer: coarse)').matches;
  return coarse || /intel/i.test(name) ? 1 : 0;
}

/* ms of late frames in a row (about) before a step down, and of good ones before
   one up; a single long hitch counts as no more than HITCH */
const LATE = 900;
const GOOD = 20_000;
const HITCH = 100;

export function watchQuality(gl: WebGL2RenderingContext) {
  const first = firstTier(gl);
  let level = first;
  let late = 0;
  let good = 0;
  let mayClimb = true;

  const step = (by: 1 | -1) => {
    level += by;
    late = good = 0;
    return true;
  };
  return {
    tier: () => TIERS[level],
    /** Told how long each frame took in ms, and how many a second were asked for;
        true when that changed the tier. */
    judge: (ms: number, fps: number) => {
      const isLate = ms > 1450 / Math.min(fps, 60);
      late = isLate ? late + Math.min(ms, HITCH) : Math.max(0, late - 2 * ms);
      good = isLate ? 0 : good + ms;
      if (late > LATE && level < STILLS) return step(1);
      /* one try, as a tier that proves too much would flicker back and forth */
      if (good > GOOD && mayClimb && level > Math.min(first, 1)) {
        mayClimb = false;
        return step(-1);
      }
      return false;
    },
  };
}
