import { clamp, lerp, type V3 } from './math';

/*
 * The light of the journey. Each theme has a key per stop: by day the walk goes
 * from morning to late dusk, by night from moonrise to the small hours.
 * Between stops the colours ease from one key to the next.
 */

export const SLOTS = [
  'SKY_TOP',
  'SKY_MID',
  'SKY_LOW',
  'SKY_EDGE',
  'SUN_DISC',
  'CLOUD_LIT',
  'CLOUD_MID',
  'CLOUD_SHADE',
  'RIDGE_FAR',
  'RIDGE_NEAR',
  'HAZE',
  'GRASS_LIT',
  'GRASS',
  'GRASS_SHADE',
  'GRASS_TIP',
  'ROAD',
  'ROAD_SHADE',
  'ROAD_EDGE',
  /* multiplies the paint of props and trees: in light, and in shadow */
  'TINT_LIT',
  'TINT_SHADE',
  'LAMP',
  'INK',
  'FLOWER',
  'MAGIC',
] as const;
export type Slot = (typeof SLOTS)[number];

type Key = Record<Slot, string> & {
  /* toward the light: compass bearing from -z to the right, and height, in degrees */
  sun: [bearing: number, height: number];
  /* 0: day pictures and dark lamps, 1: night pictures and lit windows */
  night: number;
  stars: number;
};

const morning: Key = {
  SKY_TOP: '#3f7fd6',
  SKY_MID: '#7fb0e6',
  SKY_LOW: '#f3dccb',
  SKY_EDGE: '#fff0d6',
  SUN_DISC: '#fff6dc',
  CLOUD_LIT: '#fffdf8',
  CLOUD_MID: '#ffeedb',
  CLOUD_SHADE: '#c9b6d6',
  RIDGE_FAR: '#9db4de',
  RIDGE_NEAR: '#7f9f9a',
  HAZE: '#dfe6e4',
  GRASS_LIT: '#a3b957',
  GRASS: '#7fa04d',
  GRASS_SHADE: '#4f7a49',
  GRASS_TIP: '#d8d478',
  ROAD: '#eed2a0',
  ROAD_SHADE: '#b3997f',
  ROAD_EDGE: '#c9a672',
  TINT_LIT: '#ffffff',
  TINT_SHADE: '#a9b2d8',
  LAMP: '#ffc566',
  INK: '#33261f',
  FLOWER: '#5b8def',
  MAGIC: '#ffe9a8',
  sun: [-104, 36],
  night: 0,
  stars: 0,
};
const noon: Key = {
  ...morning,
  SKY_TOP: '#2f74d8',
  SKY_MID: '#64a4ea',
  SKY_LOW: '#bfdcf2',
  SKY_EDGE: '#eef4ee',
  CLOUD_MID: '#eef1fb',
  CLOUD_SHADE: '#a9b9e0',
  RIDGE_FAR: '#8fb0e2',
  RIDGE_NEAR: '#6f9a92',
  HAZE: '#cfe2ea',
  GRASS_LIT: '#a9c257',
  GRASS: '#82a64c',
  GRASS_SHADE: '#4d7e4a',
  GRASS_TIP: '#dcdc7c',
  sun: [-118, 50],
};
const forest: Key = {
  ...morning,
  SKY_TOP: '#3f8fd0',
  SKY_MID: '#86bfdc',
  SKY_LOW: '#d6e6c8',
  SKY_EDGE: '#f4f0c8',
  CLOUD_SHADE: '#b4c2d8',
  RIDGE_FAR: '#86aab4',
  RIDGE_NEAR: '#4f8068',
  HAZE: '#b9d4b8',
  GRASS_LIT: '#86aa52',
  GRASS: '#558a4c',
  GRASS_SHADE: '#2f6044',
  GRASS_TIP: '#cdd46a',
  ROAD: '#e2c793',
  ROAD_SHADE: '#94866c',
  ROAD_EDGE: '#b3955f',
  TINT_LIT: '#fffbe6',
  TINT_SHADE: '#8fa6b8',
  sun: [-84, 44],
};
const dusk: Key = {
  ...morning,
  SKY_TOP: '#2b2f73',
  SKY_MID: '#7a559c',
  SKY_LOW: '#f08a72',
  SKY_EDGE: '#ffd08a',
  SUN_DISC: '#fff0c0',
  CLOUD_LIT: '#ffc79a',
  CLOUD_MID: '#e58a8c',
  CLOUD_SHADE: '#70508f',
  RIDGE_FAR: '#7d629f',
  RIDGE_NEAR: '#4b4a78',
  HAZE: '#c98a94',
  GRASS_LIT: '#b98f58',
  GRASS: '#6d6f58',
  GRASS_SHADE: '#3a4a56',
  GRASS_TIP: '#f0b469',
  ROAD: '#e0aa82',
  ROAD_SHADE: '#7e6880',
  ROAD_EDGE: '#a87c70',
  TINT_LIT: '#ffc9a0',
  TINT_SHADE: '#7a6da6',
  LAMP: '#ffb552',
  INK: '#241a2c',
  sun: [24, 9],
  night: 0.55,
  stars: 0.5,
};
const moonrise: Key = {
  SKY_TOP: '#060d24',
  SKY_MID: '#13275a',
  SKY_LOW: '#2f4c86',
  SKY_EDGE: '#6d8cc0',
  SUN_DISC: '#f4f2e2',
  CLOUD_LIT: '#5f7cb4',
  CLOUD_MID: '#3a5488',
  CLOUD_SHADE: '#1b2d5a',
  RIDGE_FAR: '#2c4478',
  RIDGE_NEAR: '#16324a',
  HAZE: '#2c4672',
  GRASS_LIT: '#3a6a62',
  GRASS: '#1f4644',
  GRASS_SHADE: '#102a30',
  GRASS_TIP: '#7fae9a',
  ROAD: '#8288a2',
  ROAD_SHADE: '#474d68',
  ROAD_EDGE: '#5e6480',
  TINT_LIT: '#ffffff',
  TINT_SHADE: '#7f8cc0',
  LAMP: '#ffc566',
  INK: '#0a0d1c',
  FLOWER: '#8fb4ff',
  MAGIC: '#ffe7a8',
  sun: [-108, 40],
  night: 1,
  stars: 1,
};
const village: Key = { ...moonrise, SKY_LOW: '#294a86', sun: [-122, 46] };
const wood: Key = {
  ...moonrise,
  SKY_MID: '#113050',
  SKY_LOW: '#24566e',
  SKY_EDGE: '#5c9a9c',
  RIDGE_NEAR: '#123838',
  HAZE: '#1f4a54',
  GRASS_LIT: '#2f6a58',
  GRASS: '#18423c',
  GRASS_SHADE: '#0b2628',
  sun: [-80, 42],
};
const firstLight: Key = {
  ...moonrise,
  CLOUD_MID: '#5d5599',
  CLOUD_SHADE: '#2c2c68',
  SKY_TOP: '#070b26',
  SKY_MID: '#1c2560',
  SKY_LOW: '#4f4a92',
  SKY_EDGE: '#c08aa4',
  CLOUD_LIT: '#8f7ab8',
  RIDGE_FAR: '#3f3f7c',
  RIDGE_NEAR: '#1c2a50',
  HAZE: '#4a4a80',
  sun: [-58, 30],
};
/* at the lake the evening has gone a little further */
const lakeDusk: Key = {
  ...dusk,
  SKY_TOP: '#232866',
  SKY_MID: '#66508f',
  SKY_LOW: '#de8078',
  SKY_EDGE: '#f8c091',
  night: 0.68,
  stars: 0.75,
};
const lakeNight: Key = {
  ...firstLight,
  SKY_LOW: '#41468a',
  SKY_EDGE: '#9a86b4',
};

const KEYS = {
  day: [morning, morning, noon, forest, dusk, lakeDusk],
  night: [moonrise, moonrise, village, wood, firstLight, lakeNight],
};

const channels = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const BAKED = Object.fromEntries(
  Object.entries(KEYS).map(([theme, keys]) => [
    theme,
    keys.map((key) => ({
      ...key,
      colours: SLOTS.map((slot) => channels(key[slot])),
    })),
  ]),
) as Record<keyof typeof KEYS, (Key & { colours: number[][] })[]>;

export type Light = {
  colours: Float32Array;
  sun: V3;
  night: number;
  stars: number;
};

/** The light at `at` stops into the walk; `dark` eases 0..1 from day to night. */
export function lightAt(at: number, dark: number): Light {
  const i = Math.min(Math.floor(clamp(at, 0, 5)), 4);
  const t = clamp(at, 0, 5) - i;
  const mix = (pick: (key: (typeof BAKED)['day'][number]) => number) =>
    lerp(
      lerp(pick(BAKED.day[i]), pick(BAKED.day[i + 1]), t),
      lerp(pick(BAKED.night[i]), pick(BAKED.night[i + 1]), t),
      dark,
    );
  const colours = new Float32Array(SLOTS.length * 4);
  for (let s = 0; s < SLOTS.length; s++)
    for (let c = 0; c < 3; c++)
      colours[s * 4 + c] = mix((key) => key.colours[s][c]);
  /* the last sun stands still from here, so the shadows do too */
  const swing = i === 3 ? clamp(t * 2) : t;
  const turn = (keys: typeof BAKED.day) =>
    lerp(keys[i].sun[0], keys[i + 1].sun[0], swing);
  const bearing =
    (lerp(turn(BAKED.day), turn(BAKED.night), dark) * Math.PI) / 180;
  const height = (mix((key) => key.sun[1]) * Math.PI) / 180;
  return {
    colours,
    sun: [
      Math.sin(bearing) * Math.cos(height),
      Math.sin(height),
      -Math.cos(bearing) * Math.cos(height),
    ],
    night: mix((key) => key.night),
    stars: mix((key) => key.stars),
  };
}
