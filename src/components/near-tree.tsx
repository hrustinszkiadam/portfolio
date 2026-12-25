import { curve, rng, type Pt } from './draw';

/*
 * The slim tree that passes close by while the camera turns from the first
 * screen to the road. It stands on the line where the two pictures meet;
 * use-walk moves both with the scroll.
 */

const DEEP = 'color-mix(in srgb, var(--trunk-shade), #0d0706 45%)';
const LIT = 'color-mix(in srgb, var(--trunk), var(--tree-3) 40%)';

const LEFT: Pt[] = [
  [254, -20],
  [240, 160],
  [257, 330],
  [238, 500],
  [251, 660],
  [238, 800],
  [208, 910],
  [118, 1020],
];
const RIGHT: Pt[] = [
  [348, -20],
  [360, 140],
  [339, 300],
  [355, 460],
  [341, 620],
  [357, 760],
  [392, 890],
  [486, 1020],
];

const at = (x: number, y: number) => `${Math.round(x)} ${Math.round(y)}`;
const joined = (there: Pt[], back: Pt[]) =>
  `${curve(there)}L${curve(back.toReversed()).slice(1)}Z`;
/** The strip of one tone that rounds the trunk along an outline. */
const rim = (outline: Pt[], by: number) =>
  joined(
    outline,
    outline.map(([x, y], i): Pt => [x + by * (i % 2 ? 0.6 : 1), y]),
  );

/** A pointed furrow running down the bark. */
const furrow = (x: number, top: number, long: number, wide: number) =>
  `M${at(x, top)}Q${at(x + wide, top + long * 0.4)} ${at(x + wide * 0.2, top + long)}Q${at(x - wide * 0.7, top + long * 0.5)} ${at(x, top)}Z`;

const FURROWS = [
  furrow(286, 190, 210, 13),
  furrow(312, 330, 170, 10),
  furrow(280, 470, 230, 12),
  furrow(316, 590, 200, 13),
  furrow(276, 760, 190, 14),
  furrow(330, 800, 180, 16),
].join('');

/** A scalloped clump of leaves with single leaves strewn round it. */
function clump(seed: number, x: number, y: number, r: number) {
  const rand = rng(seed);
  const bumps = 13;
  const point = (i: number, reach: number) => {
    const a = (i / bumps) * Math.PI * 2;
    return at(x + Math.cos(a) * reach, y + Math.sin(a) * reach * 0.8);
  };
  const reaches = Array.from(
    { length: bumps },
    () => r * (0.74 + rand() * 0.3),
  );
  const outline = reaches.map((reach, i) => {
    const next = reaches[(i + 1) % bumps];
    return `Q${point(i + 0.55, (reach + next) * 0.7)} ${point(i + 1, next)}`;
  });
  const leaves = Array.from({ length: 12 }, () => {
    const a = rand() * Math.PI * 2;
    const reach = r * (0.85 + rand() * 0.32);
    const lie = a * 0.5 + 0.8 + rand();
    const long = r * (0.16 + rand() * 0.14);
    const [lx, ly] = [x + Math.cos(a) * reach, y + Math.sin(a) * reach * 0.8];
    const [dx, dy] = [Math.cos(lie) * long, Math.sin(lie) * long];
    const side = (hand: number) =>
      at(lx + dx * 0.45 - dy * 0.42 * hand, ly + dy * 0.45 + dx * 0.42 * hand);
    return `M${at(lx, ly)}Q${side(1)} ${at(lx + dx, ly + dy)}Q${side(-1)} ${at(lx, ly)}Z`;
  });
  return `M${point(0, reaches[0])}${outline.join('')}Z${leaves.join('')}`;
}

/** Clumps in flat tones, lit from the upper left. */
function Leaves({ seed, clumps }: { seed: number; clumps: number[][] }) {
  return clumps.map(([x, y, r], i) => (
    <g key={i}>
      <path
        d={clump(seed + i, x, y, r)}
        fill='var(--tree-0)'
        stroke={DEEP}
        strokeWidth='5'
        paintOrder='stroke'
      />
      <path
        d={clump(seed + i + 40, x - r * 0.14, y - r * 0.18, r * 0.7)}
        fill='var(--tree-1)'
      />
      <path
        d={clump(seed + i + 80, x - r * 0.3, y - r * 0.36, r * 0.36)}
        fill='var(--tree-2)'
      />
    </g>
  ));
}

export function NearTree() {
  return (
    <div
      className='near'
      aria-hidden
    >
      <svg
        className='near-tree'
        viewBox='0 0 600 1000'
      >
        {/* a low bough reaching ahead */}
        <path
          d='M336 392C392 366 420 316 476 290C508 276 532 262 560 240L567 252C540 284 508 304 482 318C436 344 412 408 338 470Z'
          fill='var(--trunk)'
          stroke={DEEP}
          strokeWidth='6'
        />
        <path
          d='M338 470C412 408 436 344 482 318C508 304 540 284 567 252C530 312 488 324 460 356C428 396 404 446 338 500Z'
          fill='var(--trunk-shade)'
        />
        <path
          d={joined(LEFT, RIGHT)}
          fill='var(--trunk)'
          stroke={DEEP}
          strokeWidth='7'
        />
        <path
          d={rim(RIGHT, -44)}
          fill='var(--trunk-shade)'
        />
        <path
          d={rim(LEFT, 20)}
          fill={LIT}
        />
        <path
          d={FURROWS}
          fill={DEEP}
        />
        <Leaves
          seed={11}
          clumps={[
            [508, 230, 60],
            [570, 262, 38],
            [452, 214, 42],
          ]}
        />
        <Leaves
          seed={21}
          clumps={[
            [150, 10, 104],
            [448, 4, 112],
            [300, -14, 138],
            [214, 96, 54],
            [392, 104, 60],
          ]}
        />
        <Leaves
          seed={31}
          clumps={[
            [140, 1016, 64],
            [262, 1010, 58],
            [388, 1012, 70],
            [486, 1022, 48],
          ]}
        />
      </svg>
    </div>
  );
}
