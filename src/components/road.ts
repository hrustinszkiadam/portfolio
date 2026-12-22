import { H, sample, yAt, type Pt } from './draw';

/*
 * The road below the landscape: four hills, one behind the other's crest. Each is
 * drawn in 1600×1000 units, and the road runs over all of them as one walk whose
 * position is `hill + y / 1000`.
 */

type RoadPoint = [x: number, y: number, width: number];

export const HILLS: { id: string; crest: Pt[]; road: RoadPoint[] }[] = [
  {
    id: 'about',
    crest: [
      [-80, 6],
      [240, 44],
      [540, 52],
      [900, 22],
      [1260, 50],
      [1680, 0],
    ],
    road: [
      [512, 20, 98],
      [596, 170, 98],
      [786, 340, 98],
      [880, 520, 102],
      [806, 740, 110],
      [700, 940, 118],
      [676, 1200, 126],
    ],
  },
  {
    id: 'projects',
    crest: [
      [-80, 86],
      [300, 40],
      [700, 72],
      [1100, 48],
      [1400, 20],
      [1680, 44],
    ],
    road: [
      [684, 40, 100],
      [640, 200, 98],
      [560, 400, 98],
      [590, 620, 104],
      [720, 820, 112],
      [770, 1000, 118],
      [764, 1200, 126],
    ],
  },
  {
    id: 'tools',
    crest: [
      [-80, 10],
      [260, 52],
      [620, 34],
      [980, 74],
      [1340, 40],
      [1680, 70],
    ],
    road: [
      [766, 30, 100],
      [700, 190, 98],
      [690, 400, 98],
      [800, 600, 104],
      [880, 800, 112],
      [856, 1000, 118],
      [842, 1200, 126],
    ],
  },
  {
    id: 'contact',
    crest: [
      [-80, 60],
      [340, 30],
      [760, 66],
      [1120, 36],
      [1440, 66],
      [1680, 30],
    ],
    road: [
      [846, 40, 100],
      [920, 180, 98],
      [890, 360, 100],
      [780, 520, 112],
      [770, 690, 140],
    ],
  },
];

/* the trodden ground round the campfire, where the road ends */
export const CAMP = { x: 900, y: 716, rx: 250, ry: 74 };

/* the walk ends beside the campfire */
export const END = 3.63;
/* past a crest the mage goes this far down, out of sight behind the next hill */
const DIP = 170;
/* the share of each hill spent climbing up behind its crest */
const CLIMB = 0.12;

const LINES = HILLS.map(({ road }) => {
  const xs = sample(road.map(([x, y]) => [y, x] as Pt));
  const widths = sample(road.map(([, y, w]) => [y, w] as Pt));
  return { xs, widths };
});

/** The middle of the road and its width at height y of a hill. */
export const roadAt = (hill: number, y: number) => ({
  x: yAt(LINES[hill].xs, y),
  width: yAt(LINES[hill].widths, y),
});

const crestAt = (hill: number) => {
  const { crest, road } = HILLS[hill];
  return yAt(sample(crest), road[0][0]);
};
const CRESTS = HILLS.map((_, i) => crestAt(i));

/* where the walk down the front of a hill ends: behind the next crest */
const footOf = (hill: number) =>
  hill === HILLS.length - 1 ? H : H + CRESTS[hill + 1] + DIP;

/** How far along the walk height y on the front of a hill is. */
export const reach = (hill: number, y: number) =>
  hill +
  CLIMB +
  ((y - CRESTS[hill]) / (footOf(hill) - CRESTS[hill])) * (1 - CLIMB);

/**
 * Where the mage stands after walking `at` hills: she climbs into view behind
 * the crest, walks down the front and drops behind the next one.
 */
export function walk(at: number) {
  const hill = Math.min(Math.max(Math.floor(at), 0), HILLS.length - 1);
  const t = at - hill;
  const crest = CRESTS[hill];
  if (t < CLIMB) {
    const y = crest + DIP * (1 - t / CLIMB);
    return { hill, front: false, y, ...roadAt(hill, crest) };
  }
  const y = crest + ((t - CLIMB) / (1 - CLIMB)) * (footOf(hill) - crest);
  return { hill, front: true, y, ...roadAt(hill, y) };
}
