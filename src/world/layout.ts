import { pathSide, spot } from './route';
import { rng, type V3 } from './math';

/*
 * Where everything stands. `d` is metres along the road, `side` metres to its
 * right (negative: left), `turn` degrees clockwise seen from above; at 0 a prop
 * faces back down the road, toward the camera.
 */

export type Place = {
  model: string;
  d: number;
  side: number;
  turn?: number;
  scale?: number;
};

const place = (
  model: string,
  d: number,
  side: number,
  turn = 0,
  scale = 1,
): Place => ({ model, d, side, turn, scale });

/* fences and walls run along the road */
const rail = (model: string, from: number, count: number, side: number) =>
  Array.from({ length: count }, (_, i) =>
    place(model, from + i * 2.4, side, 90),
  );

/** The stone stairs from the camp down to the water. */
function steps() {
  const r = rng(31);
  return Array.from({ length: 24 }, (_, i) => {
    const d = 306.5 + i;
    return place(
      `step-${'abc'[i % 3]}`,
      d,
      pathSide(d) + (r() - 0.5) * 0.5,
      (r() - 0.5) * 22,
      0.85 + r() * 0.2,
    );
  });
}

/* one long open spiral from the water's edge out into the shallows */
function spiral() {
  const r = rng(47);
  const stone = (d: number, side: number) =>
    place(
      `stele-${'abcde'[Math.floor(r() * 5)]}`,
      d,
      side,
      (r() - 0.5) * 70,
      0.9 + r() * 0.3,
    );
  const out: Place[] = [stone(329.5, -5.2), stone(332.6, -5.8)];
  for (let turned = 0.6; turned < Math.PI * 3.1;) {
    const reach = 25 * Math.exp(-0.15 * turned);
    const d = 357 - reach * Math.cos(turned);
    const side = -1 - reach * Math.sin(turned);
    out.push(stone(d + (r() - 0.5) * 0.6, side + (r() - 0.5) * 0.6));
    turned += (1.9 + r() * 0.8) / reach;
  }
  return out;
}

export const STONES = spiral();

const MILL = place('windmill', 172, 10.5, 10, 1.25);

export const PLACES: Place[] = [
  place('signpost', 53, 3.4, 32),
  ...rail('fence', 24, 6, -3.4),
  ...rail('fence', 86, 3, 5),
  place('milestone', 33, 2.2, -15),
  place('milestone', 98, -2.2, 20),
  place('milestone', 190, 2.2, -10),
  place('milestone', 262, -2.3, 15),

  /* the village: a street that opens with a well and closes under the mill */
  place('fence', 112, -3.6, 90),
  place('fence', 114.4, -3.6, 90),
  place('cart', 118, 4.4, 25),
  place('cottage', 122, -7.8, -24),
  place('cottage-red', 126, 8.6, 30),
  ...rail('wall', 144, 3, -4.8),
  place('well', 128, 5.6, 15),
  place('house', 138, -12, -30),
  place('inn', 144, 10.6, 48),
  place('board', 134, -5.8, -10),
  place('cottage-red', 151, -10, -26),
  ...rail('wall', 151, 3, 4.6),
  place('cottage', 155, 9, 36),
  place('house', 160, -19, -20),
  place('cart', 126, -4.8, 195),
  place('cottage', 118.5, -15, -14),
  place('house', 129, 17, 34),
  place('cottage-red', 140, -19, -20),
  place('cottage', 159, 18, 30),
  MILL,
  ...rail('fence', 160, 4, 4),

  place('chest', 213, 3.2, 58, 1.3),
  place('arch', 217, -0.2, 0, 0.9),
  place('statue', 214, 5, 28),
  place('pillar-broken', 224, 4.8, -55, 0.85),
  place('cairn', 290.4, 3),
  place('log', 294.6, -1.6, 60),
  place('journal', 293.9, 1.9, 14),
  place('pack', 294.6, 3.6, -20),
  place('fire', 296, 0.6),
  place('kettle', 296.6, -0.7, 15),
  place('tent', 298.8, 2.8, -30),
  ...steps(),
  ...STONES,
  place('jetty', 335.8, 2.8, 34),
  place('rowboat', 337.6, 5.7, 66),
  ...[14, 36, 66, 92, 116, 140, 164, 190, 212, 240, 268, 286].map((d, i) =>
    place('lantern', d, d === 140 ? 4.9 : i % 2 ? 2.6 : -2.6, i % 2 ? 180 : 0),
  ),
];

export type TreePlace = {
  kind:
    | 'pine-tall'
    | 'pine-short'
    | 'fir'
    | 'tree'
    | 'birch'
    | 'bush'
    | 'shrub'
    | 'rocks';
  d: number;
  side: number;
  /* metres */
  tall: number;
};
type Kind = TreePlace['kind'];

/* a bush grown taller reads as one flat blob */
const BUSH_TALL = 2.2;
const plant = (
  kind: Kind,
  d: number,
  side: number,
  tall: number,
): TreePlace => ({
  kind,
  d,
  side,
  tall: kind === 'bush' || kind === 'shrub' ? Math.min(tall, BUSH_TALL) : tall,
});

/** A kind and the least and most metres it grows to. */
type Stock = [Kind, number, number];

/** `count` plants strewn over a patch, each drawn from the stock. */
function grove(
  seed: number,
  count: number,
  [d0, d1]: [number, number],
  [s0, s1]: [number, number],
  stock: Stock[],
): TreePlace[] {
  const r = rng(seed);
  return Array.from({ length: count }, (_, i) => {
    const [kind, t0, t1] = stock[Math.floor(r() * stock.length)];
    const d = d0 + ((i + r()) / count) * (d1 - d0);
    return plant(kind, d, s0 + r() * (s1 - s0), t0 + r() * (t1 - t0));
  });
}

/** Three small bushes, tight together. */
const thicket = (d: number, side: number) => [
  plant('bush', d, side, 1.8),
  plant('shrub', d - 0.8, side + 1.5, 1.2),
  plant('shrub', d + 0.6, side - 1.6, 1),
];

/* five ranks of conifers either side; the arch at 217 stands in a clearing */
function forest(): TreePlace[] {
  const r = rng(9);
  const out: TreePlace[] = [];
  for (const hand of [-1, 1])
    for (let rank = 0; rank < 5; rank++)
      for (let d = 172 + rank * 1.3; d < 250; d += 4.6 + rank * 0.5) {
        const at = d + (r() - 0.5) * 3;
        const side = 6.2 + rank * 4.6 + (r() - 0.5) * 3;
        const kind = (['pine-tall', 'pine-short', 'fir'] as const)[
          Math.floor(r() * 3)
        ];
        const tall = 7.5 + rank * 1.3 + r() * 4;
        const clearing = Math.abs(at - 218) < 12 && side < 11.5;
        const mouth = at < 186 && side < 6 + (186 - at) * 0.8;
        /* nothing right behind the lantern at 212, so both silhouettes read */
        const aside = hand < 0 && at > 224 && at < 240 && side < 8 ? 3.5 : 0;
        if (!clearing && !mouth)
          out.push(plant(kind, at, (side + aside) * hand, tall));
      }
  return out;
}

const PINES: Stock[] = [
  ['pine-tall', 11, 17],
  ['pine-short', 11, 17],
];
const UNDERGROWTH: Stock[] = [
  ['bush', 0.6, 1.3],
  ['shrub', 0.6, 1.3],
  ['shrub', 0.6, 1.3],
  ['rocks', 0.6, 1.3],
];
const YOUNG: Stock[] = [
  ['pine-short', 5, 9],
  ['fir', 5, 9],
  ['birch', 5, 8],
];
/* low enough to stay behind the camp hill, seen from down the road */
const SHOREWOOD: Stock[] = [
  ['pine-short', 5, 8],
  ['fir', 5, 8],
  ['bush', 1.4, 2.2],
];
const ORCHARD: Stock = ['tree', 3.2, 4.8];
/* broadleaves stop at 7 m, so only the lone oak is a great one */
const BROAD: Stock = ['tree', 5, 7];

const strewn: TreePlace[] = [
  /* the valley under the first crest */
  ...grove(1, 16, [24, 76], [-58, -22], [BROAD, ['birch', 5, 8]]),
  ...grove(
    2,
    14,
    [30, 80],
    [22, 56],
    [['pine-short', 5, 9], ['fir', 5, 9], BROAD],
  ),
  ...thicket(38, -24),
  ...thicket(57, -31),
  plant('rocks', 9, -6.4, 0.9),
  plant('shrub', 11, -7.6, 1),
  plant('bush', 17, 7.4, 1.2),
  plant('birch', 27, -10, 6.5),
  plant('birch', 30, -12.5, 5),
  plant('bush', 29, -8.4, 1.1),
  /* the meadow: one lone tree, and nothing else tall until past it */
  plant('rocks', 59, -6.6, 1.1),
  plant('bush', 71, -11.5, 1.6),
  plant('shrub', 51, 7.2, 0.9),
  plant('rocks', 44, 8.6, 0.8),
  plant('shrub', 74, 10, 1),
  ...grove(
    3,
    9,
    [78, 100],
    [-46, -29],
    [
      ['pine-short', 4, 8],
      ['fir', 4, 8],
      ['birch', 5, 7],
    ],
  ),
  ...grove(4, 11, [86, 112], [29, 46], [BROAD, ['birch', 5, 8]]),
  ...thicket(88, 17),
  ...thicket(96, 25),
  plant('rocks', 88, -6.4, 1.2),
  /* orchards round the village, in loose rows */
  ...[114, 121, 133, 141, 156, 163].flatMap((d, i) =>
    [17, 23, 29].flatMap((side, j) => [
      plant(
        'tree',
        d + j * 1.5,
        -side - (i % 2) * 2,
        3.6 + ((i + j) % 3) * 0.4,
      ),
      ...(i > 1
        ? [plant('tree', d + 3 - j, side + 4 + (i % 2), 3.4 + (j % 2) * 0.5)]
        : []),
    ]),
  ),
  ...grove(
    18,
    9,
    [150, 170],
    [-21, -12],
    [ORCHARD, ORCHARD, ['bush', 1.2, 2.2]],
  ),
  ...grove(19, 9, [146, 168], [13, 22], [ORCHARD, ORCHARD, ['birch', 3.5, 5]]),
  plant('birch', 112, 9, 7.5),
  plant('shrub', 118, -6.4, 0.9),
  plant('bush', 123, 12, 1.4),
  plant('bush', 136, -15, 1.3),
  plant('shrub', 157, 7, 1),
  ...grove(
    5,
    14,
    [120, 172],
    [-62, -38],
    [BROAD, ['birch', 6, 10], ['pine-short', 6, 11]],
  ),
  ...grove(
    6,
    12,
    [126, 170],
    [36, 60],
    [BROAD, ['pine-tall', 8, 11], ['birch', 6, 10]],
  ),
  /* the forest, thinning in at its mouth */
  ...grove(7, 6, [164, 182], [-24, -9], YOUNG),
  ...grove(8, 5, [166, 184], [10, 26], YOUNG),
  ...forest(),
  ...grove(10, 26, [178, 248], [-9.5, -4.9], UNDERGROWTH).filter(
    ({ d }) => Math.abs(d - 218) > 10,
  ),
  ...grove(11, 26, [178, 248], [4.9, 9.5], UNDERGROWTH).filter(
    ({ d }) => Math.abs(d - 218) > 10,
  ),
  ...grove(12, 30, [180, 250], [-48, -30], PINES),
  ...grove(13, 30, [180, 250], [30, 48], PINES),
  /* up to the camp */
  ...grove(
    14,
    9,
    [250, 282],
    [-22, -7],
    [
      ['fir', 2, 8],
      ['pine-short', 2, 8],
      ['bush', 1, 2.2],
    ],
  ),
  ...grove(
    15,
    9,
    [250, 282],
    [8, 24],
    [
      ['fir', 2, 8],
      ['pine-short', 2, 8],
      ['rocks', 0.8, 1.6],
    ],
  ),
  plant('fir', 304, -6.2, 6),
  plant('fir', 301, -9.4, 8.5),
  plant('pine-short', 304, -12.5, 7),
  plant('fir', 307, -9, 5),
  plant('pine-tall', 303, 11.4, 9.5),
  plant('fir', 307, 9, 6),
  plant('rocks', 297, -7, 1),
  plant('shrub', 300, 7.4, 0.9),
  plant('bush', 289, -8, 1.2),
  /* the headlands either side of the lake */
  ...grove(16, 30, [312, 344], [-70, -17], SHOREWOOD),
  ...grove(17, 30, [312, 344], [19, 70], SHOREWOOD),
  plant('rocks', 333, -8.5, 1.1),
  plant('rocks', 335.5, 9.5, 0.9),
  plant('shrub', 331, -11, 1.1),
  plant('bush', 327, 10.5, 1.3),
  plant('rocks', 330.5, 13, 1.4),
  plant('shrub', 334, -14, 1),
  plant('rocks', 336, -17, 1.2),
  plant('shrub', 332.5, 16, 1.2),
];

/* metres of ground each built thing keeps to itself */
const CLEAR: Record<string, number> = {
  windmill: 7,
  house: 7,
  cottage: 6,
  tent: 4,
  arch: 4,
};

const crowds = ({ d, side, tall }: TreePlace) =>
  tall > 3 && d >= 58 && d <= 100 && Math.abs(side) < 28;

/** Leaves out what would stand in a building, and the later of two tall trunks too close. */
function cleared(list: TreePlace[]) {
  const built = PLACES.filter(({ model }) => model in CLEAR).map(
    ({ model, d, side }) => ({
      at: spot(d, side),
      reach: CLEAR[model],
    }),
  );
  const trunks: V3[] = [];
  return list.filter(({ d, side, tall }) => {
    const [x, , z] = spot(d, side);
    const within = ([u, , w]: V3, reach: number) =>
      Math.hypot(x - u, z - w) < reach;
    if (built.some((b) => within(b.at, b.reach))) return false;
    if (tall <= 3) return true;
    if (trunks.some((trunk) => within(trunk, 2))) return false;
    trunks.push([x, 0, z]);
    return true;
  });
}

/* What is left of the old waterway (blender/road_ruins.py) */
PLACES.push(
  place('span-far', 100, 40, 16),
  place('channel', 55, 9.2, 24, 0.85),
  place('pier', 92, -9.5, -14),
  place('channel', 141, -5, 90, 0.75),
  place('blocks-b', 190, -6.4, 30),
  place('basin', 186, 7.6),
  place('span', 236, 15, -4),
  place('blocks-a', 238, -6, -16),
  place('blocks-b', 232, 5.4, -40),
  place('pier', 284, -13, -20, 0.9),
  place('tower', 274, 10, 18),
  place('blocks-a', 271, 6.4, 35),
);

/* where no tree grows, for a ruin to stand and be seen: [d, d, side, side] */
const OPEN = [
  [30, 104, 27, 56],
  [80, 104, -16, -4],
  [182, 190, 3, 12],
  [168, 186, 8, 11],
  [202, 244, 8, 22],
  [266, 282, 4, 16],
  [276, 287, -18, -9],
];
const open = ({ d, side }: TreePlace) =>
  OPEN.some(([d0, d1, s0, s1]) => d > d0 && d < d1 && side > s0 && side < s1);

export const TREES = cleared([
  plant('tree', 66, -10, 9),
  ...strewn.filter((tree) => !crowds(tree)),
]).filter((tree) => !open(tree));

const above = ([x, y, z]: V3, up: number): V3 => [x, y + up, z];

/** Places HTML is pinned to: see World.place(). */
export const ANCHORS = {
  signs: above(spot(53, 3.4), 2.2),
  chest: above(spot(213, 3.2), 0.5),
  fire: above(spot(296, 0.6), 0.5),
};
export type AnchorName = keyof typeof ANCHORS;

/* the hanging pane is this far from its post, on the road's side */
const PANE = 0.41;

/** What gives light: `lit` is 0..1 for the metres walked and the night. */
export const LAMPLIGHTS = [
  { at: above(spot(296, 0.6), 0.6), reach: 9, lit: () => 1 },
  ...PLACES.filter(({ model }) => model === 'lantern').map(({ d, side }) => ({
    at: above(spot(d, side - Math.sign(side) * PANE), 1.86),
    reach: 5,
    lit: (walked: number, night: number) => (walked > d - 1.5 ? night : 0),
  })),
  /* what the lit windows of the inn and the big house spill on the street */
  ...[spot(143, 7.6), spot(137.2, -9.5), spot(151, -7.4)].map((ground) => ({
    at: above(ground, 1),
    reach: 4,
    lit: (_walked: number, night: number) => night,
  })),
];
