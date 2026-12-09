import type { CSSProperties } from 'react';

/*
 * An elf mage who lives by the old tree, after Frieren: by day she
 * stands casting her flower-field spell, by night she sleeps wrapped
 * in her cloak against the trunk. Drawn in her own units (about 100 tall,
 * feet at the origin) and scaled into the scene. Nothing here animates, so
 * the hill layer she is painted into never has to repaint.
 */

type Pt = [number, number];

const c = (name: string) => `var(--mage-${name})`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const fill = (name: string): CSSProperties => ({ fill: c(name) });

/* a filled shape with the dark ink line around it, so she reads at a
   small size */
function S({ d, tone, w = 0.7 }: { d: string; tone: string; w?: number }) {
  return (
    <path
      d={d}
      style={fill(tone)}
      stroke={c('line')}
      strokeWidth={w}
      strokeLinejoin='round'
    />
  );
}

/* an unfilled line */
function Line({ d, tone, w }: { d: string; tone: string; w: number }) {
  return (
    <path
      d={d}
      fill='none'
      stroke={c(tone)}
      strokeWidth={w}
      strokeLinecap='round'
      strokeLinejoin='round'
    />
  );
}

/* an arm, a leg or the staff: a round-ended stroke with an ink edge */
function Limb({ d, w, tone }: { d: string; w: number; tone: string }) {
  return (
    <>
      <Line
        d={d}
        tone='line'
        w={w + 1.4}
      />
      <Line
        d={d}
        tone={tone}
        w={w}
      />
    </>
  );
}

/* a long wooden staff from its foot (x0, y0) up to just under its head
   (x1, y1), with gold bands at the neck and a gold cap at the foot */
function Staff({
  x0,
  y0,
  x1,
  y1,
}: {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  const at = (t: number) => `${r2(x1 - ux * t)} ${r2(y1 - uy * t)}`;
  const foot = (t: number) => `${r2(x0 + ux * t)} ${r2(y0 + uy * t)}`;
  return (
    <>
      <Limb
        d={`M${x0} ${y0}L${x1} ${y1}`}
        w={1.7}
        tone='wand'
      />
      {/* a lighter grain along the lit side */}
      <Line
        d={`M${foot(3)}L${at(4)}`}
        tone='wand-hi'
        w={0.45}
      />
      <Limb
        d={`M${at(0)}L${at(2.2)}`}
        w={2.6}
        tone='gold'
      />
      <Limb
        d={`M${at(4.4)}L${at(5.6)}`}
        w={2.3}
        tone='gold'
      />
      <Limb
        d={`M${foot(0)}L${foot(1.6)}`}
        w={2.2}
        tone='gold'
      />
    </>
  );
}

/* a four-pointed glint of magic */
function Glint({
  x,
  y,
  r,
  tone = 'spark',
}: {
  x: number;
  y: number;
  r: number;
  tone?: string;
}) {
  const s = r * 0.28;
  return (
    <path
      className='mage-glint'
      style={{
        ...fill(tone),
        animationDelay: `${-((Math.abs(x * 7 + y) % 20) / 10)}s`,
      }}
      d={`M${x} ${y - r}L${x + s} ${y - s}L${x + r} ${y}L${x + s} ${y + s}L${x} ${y + r}L${x - s} ${y + s}L${x - r} ${y}L${x - s} ${y - s}Z`}
    />
  );
}

/* the head of her staff: a red stone held in a golden ring */
function StaffHead({
  x,
  y,
  glow = 1,
}: {
  x: number;
  y: number;
  glow?: number;
}) {
  return (
    <g>
      <circle
        cx={x}
        cy={y}
        r='11'
        fill='url(#mage-glow)'
        className='mage-glow'
        style={{ '--g': glow } as CSSProperties}
      />
      {/* gold wings curling up either side of the ring */}
      <S
        d={`M${x - 1.6} ${y + 4.6}Q${x - 6.4} ${y + 3.6} ${x - 6.6} ${y - 1.4}Q${x - 5} ${y + 1.4} ${x - 3} ${y + 2.4}Z`}
        tone='gold'
        w={0.45}
      />
      <S
        d={`M${x + 1.6} ${y + 4.6}Q${x + 6.4} ${y + 3.6} ${x + 6.6} ${y - 1.4}Q${x + 5} ${y + 1.4} ${x + 3} ${y + 2.4}Z`}
        tone='gold'
        w={0.45}
      />
      <circle
        cx={x}
        cy={y}
        r='4'
        fill='none'
        stroke={c('line')}
        strokeWidth='2.5'
      />
      <circle
        cx={x}
        cy={y}
        r='4'
        fill='none'
        stroke={c('gold')}
        strokeWidth='1.3'
      />
      <S
        d={`M${x - 1.4} ${y + 3.8}L${x} ${y + 6.6}L${x + 1.4} ${y + 3.8}Z`}
        tone='gold'
        w={0.4}
      />
      <circle
        cx={x}
        cy={y}
        r='2.2'
        style={fill('gem')}
        stroke={c('line')}
        strokeWidth='0.45'
      />
      <circle
        cx={x - 0.7}
        cy={y - 0.8}
        r='0.6'
        fill='#fff'
        opacity='0.85'
      />
    </g>
  );
}

/* her twin tails, hanging from the gold ties down her back and lifted a
   little behind her by the breeze (drawn behind her, in the head's frame) */
function TailsDrift() {
  return (
    <>
      <g transform='rotate(16 9.6 -81)'>
        <S
          d='M9.8 -82C12.6 -78 13.2 -72 12.8 -66C12.4 -60 13 -54.4 14.4 -49.6C11.8 -51 10.4 -53.4 9.6 -56C9 -61.4 8.8 -67 8.8 -72C8.8 -76 8.4 -79 7.6 -81Z'
          tone='hair'
        />
        <Line
          d='M11 -76Q11.4 -66 11.4 -58'
          tone='hair-shade'
          w={0.45}
        />
      </g>
      <g transform='rotate(22 -9.4 -81)'>
        <S
          d='M-9.6 -82C-12.4 -78 -13 -72 -12.6 -66C-12.2 -60 -12.8 -54.4 -14.2 -49.6C-11.6 -51 -10.2 -53.4 -9.4 -56C-8.8 -61.4 -8.6 -67 -8.6 -72C-8.6 -76 -8.2 -79 -7.4 -81Z'
          tone='hair'
        />
        <Line
          d='M-10.8 -76Q-11.2 -66 -11.2 -58'
          tone='hair-shade'
          w={0.45}
        />
      </g>
    </>
  );
}

/**
 * Her head, centred on (0, -89): long pointed elf ears with red drops,
 * half-lidded green eyes (closed in sleep, lowered when she remembers), the fringe and the long locks
 * framing her face. The twin tails are drawn by each pose.
 */
function Head({
  asleep = false,
  wistful = false,
}: {
  asleep?: boolean;
  wistful?: boolean;
}) {
  const eyes: Pt[] = [
    [-2.7, -87.2],
    [3.5, -87.2],
  ];
  return (
    <g>
      {/* the back of her hair */}
      <S
        d='M-8.8 -88C-9.4 -96 -4.6 -100 0.4 -100C5.6 -100 9.6 -96 9 -88C9 -84.4 8.2 -82.4 7.2 -81L-7 -81C-8.2 -83 -8.8 -85 -8.8 -88Z'
        tone='hair'
      />
      {/* the ears, long and pointed */}
      <S
        d='M-7.2 -88.8C-10.2 -89.8 -13.6 -91.8 -16 -93.8C-14.2 -90.4 -11.2 -86.6 -7.4 -85.2Z'
        tone='skin'
        w={0.6}
      />
      <S
        d='M7.4 -88.8C10.4 -89.8 13.8 -91.8 16.2 -93.8C14.4 -90.4 11.4 -86.6 7.6 -85.2Z'
        tone='skin'
        w={0.6}
      />
      <Line
        d='M-8.4 -87.6Q-11.4 -88.8 -13.6 -90.8M8.6 -87.6Q11.6 -88.8 13.8 -90.8'
        tone='skin-shade'
        w={0.5}
      />
      {/* her red earrings */}
      {[-8.4, 8.6].map((x) => (
        <g key={x}>
          <circle
            cx={x}
            cy={-84.6}
            r='0.45'
            style={fill('gold')}
          />
          <ellipse
            cx={x}
            cy={-83}
            rx='0.75'
            ry='1.1'
            style={fill('gem')}
            stroke={c('line')}
            strokeWidth='0.35'
          />
        </g>
      ))}
      {/* neck (tucked into her collar when she sleeps) */}
      {!asleep && (
        <path
          d='M-1.7 -81.5L1.7 -81.5L1.6 -75.5L-1.6 -75.5Z'
          style={fill('skin-shade')}
        />
      )}
      {/* face */}
      <S
        d='M-7.6 -90C-7.8 -84.5 -4.5 -80.5 0.4 -80C4.8 -80.5 7.8 -84.5 7.6 -90C7.6 -95.5 4 -98 0 -98C-4 -98 -7.6 -95.5 -7.6 -90Z'
        tone='skin'
      />
      {/* eyes: calm and half-lidded, shut in sleep, or lowered and a little
          heavier at the outer corners when she remembers */}
      {eyes.map(([x, y]) => {
        if (asleep)
          return (
            <g key={x}>
              <Line
                d={`M${x - 1.6} ${y + 0.2}Q${x} ${y + 1.5} ${x + 1.6} ${y + 0.2}`}
                tone='line'
                w={0.65}
              />
              <Line
                d={`M${x + 1.5} ${y + 0.4}l0.7 0.5`}
                tone='line'
                w={0.45}
              />
            </g>
          );
        /* the lid's height at its inner and outer ends */
        const outer = wistful ? 0.55 : -0.45;
        const inner = wistful ? -0.1 : -0.45;
        const [l, r] = x < 0 ? [outer, inner] : [inner, outer];
        const look = wistful ? 0.4 : 0;
        const arch = wistful ? 0.2 : 0;
        return (
          <g key={x}>
            <path
              d={`M${x - 1.45} ${r2(y + l)}Q${x} ${r2(y + (l + r) / 2 - arch)} ${x + 1.45} ${r2(y + r)}Q${x + 1.5} ${y + 1.9} ${x} ${y + 2}Q${x - 1.5} ${y + 1.9} ${x - 1.45} ${r2(y + l)}Z`}
              style={fill('eye')}
            />
            <ellipse
              cx={x + 0.15}
              cy={r2(y + 0.8 + look)}
              rx='0.6'
              ry={wistful ? 0.75 : 0.85}
              style={fill('line')}
            />
            <circle
              cx={x + 0.55}
              cy={r2(y + 0.1 + look * 1.6)}
              r={wistful ? 0.48 : 0.4}
              fill='#fff'
            />
            {wistful && (
              <>
                {/* a second glint low in the eye, and a soft lower lash:
                    eyes gone a little glassy */}
                <circle
                  cx={x - 0.45}
                  cy={y + 1.45}
                  r='0.3'
                  fill='#fff'
                />
                <Line
                  d={`M${x - 1.1} ${y + 2.35}Q${x} ${y + 2.7} ${x + 1.1} ${y + 2.35}`}
                  tone='line'
                  w={0.3}
                />
              </>
            )}
            <Line
              d={`M${x - 1.8} ${r2(y + l)}Q${x} ${r2(y + (l + r) / 2 - arch)} ${x + 1.8} ${r2(y + r)}`}
              tone='line'
              w={wistful ? 0.7 : 0.8}
            />
          </g>
        );
      })}
      {/* a faint blush, nose and a small, unbothered mouth */}
      <ellipse
        cx='-4.8'
        cy='-84.4'
        rx='1.4'
        ry='0.55'
        style={fill('blush')}
        opacity={0.4}
      />
      <ellipse
        cx='5.6'
        cy='-84.4'
        rx='1.4'
        ry='0.55'
        style={fill('blush')}
        opacity={0.4}
      />
      <Line
        d='M0.7 -85.4l0.3 0.6'
        tone='skin-shade'
        w={0.5}
      />
      <Line
        d={
          asleep
            ? 'M0 -82.8Q0.9 -82.4 1.8 -82.8'
            : wistful
              ? 'M0.3 -82.7L1.5 -82.7'
              : 'M0.1 -82.7L1.7 -82.8'
        }
        tone='line'
        w={0.5}
      />
      {/* long locks framing her face, past the chin */}
      <S
        d='M-8.8 -88.6C-9.8 -84 -9.6 -79 -8.4 -75.6L-7.4 -78.4C-7.2 -82 -7.2 -85.2 -6.8 -88.6Z'
        tone='hair'
      />
      <S
        d='M9 -88.6C9.9 -84 9.7 -79.4 8.6 -76L7.6 -78.6C7.4 -82 7.3 -85.2 7 -88.6Z'
        tone='hair'
      />
      {/* the crown and the fringe, parted in soft points */}
      <S
        d='M-8.8 -87C-9.8 -95.6 -5 -100.2 0.4 -100C6 -99.8 10 -95.4 9 -87L7.8 -85.6L7.2 -90.4L5.6 -87.4L4.2 -92L2.2 -88.6L0.8 -93.4L0.1 -87.4L-1 -92.6L-2.8 -88.8L-4.6 -92.2L-6 -87.8L-7 -90.2L-7.8 -85.6Z'
        tone='hair'
      />
      <Line
        d='M-4 -97.4Q-6 -94 -6.4 -91M2.4 -98.8Q3.6 -95.4 3.8 -92.4M6.4 -96.6Q7.6 -93.6 7.4 -90.4M-1.2 -99Q-1.6 -95.6 -1.2 -93.4'
        tone='hair-shade'
        w={0.45}
      />
      <Line
        d='M-5.4 -96Q0 -98.4 5.4 -96'
        tone='hair-shine'
        w={0.7}
      />
      {/* the little ties that gather her twin tails */}
      <S
        d='M-9.4 -82.4L-7 -81.6L-7.4 -79.8L-9.8 -80.6Z'
        tone='gold'
        w={0.4}
      />
      <S
        d='M9.6 -82.4L7.2 -81.6L7.6 -79.8L10 -80.6Z'
        tone='gold'
        w={0.4}
      />
    </g>
  );
}

/* a small seeded random source, so the server and the browser lay out the
   same field */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* the field her spell brings up ahead of her: mostly blue moon weed,
   Himmel's favourite flower, with a few others among it. Each is
   { x, depth (back -1 to front 1), size, kind }, back ones first. */
type Bloom = { x: number; z: number; r: number; tone: string; sway: boolean };
const OTHERS = ['bloom-0', 'bloom-3', 'bloom-0', 'bloom-2'];
/* mostly Himmel's blue moon weed, then Flamme's white ornithogalum, then
   a few others */
const pick = (t: number, i: number) =>
  t < 0.47 ? 'moonweed' : t < 0.88 ? 'flamme' : OTHERS[i % OTHERS.length];
const FIELD: Bloom[] = (() => {
  const r = rng(29);
  const out: Bloom[] = [];
  const n = 40;
  for (let i = 0; i < n; i++) {
    const x = 34 + (i / (n - 1)) * 104 + (r() - 0.5) * 6;
    const z = r() * 2 - 1;
    out.push({
      x: r2(x),
      z: r2(z),
      r: r2(3 + (z + 1) * 1.1 + r() * 1),
      tone: pick(r(), i),
      sway: i % 3 === 0,
    });
  }
  return out.toSorted((a, b) => a.z - b.z);
})();

/* petals thrown up by the spell over the field, as [x, y, angle, colour] */
const PETALS: [number, number, number, string][] = [
  [46, -12, 30, 'moonweed'],
  [62, -20, -20, 'bloom-1'],
  [78, -10, 60, 'moonweed'],
  [94, -24, -40, 'bloom-0'],
  [108, -12, 10, 'moonweed'],
  [122, -20, 20, 'moonweed'],
  [134, -8, -50, 'bloom-3'],
];

/* the staff, held upright at her side with its stone just above her
   head: from its foot to just under its head */
const STAFF = { x0: 6.8, y0: -41.8, x1: 30.4, y1: -100 };
const STAFF_ANGLE =
  (Math.atan2(STAFF.y1 - STAFF.y0, STAFF.x1 - STAFF.x0) * 180) / Math.PI;
const STAFF_HEAD: Pt = [32.1, -104.3];

/* a stream of sparkles flowing from the stone out over the field, each
   curving down onto its own spot: [where it lands, size, delay], seeded so
   the server and the browser agree */
const FLOW_TIME = 4.2;
const FLOW: [number, number, number][] = (() => {
  const r = rng(53);
  const n = 28;
  return Array.from({ length: n }, (_, i) => [
    r2(44 + r() * 96),
    r2(1 + r() * 1.3),
    r2(-((i / n) * FLOW_TIME + r() * 0.12)),
  ]);
})();

/* her mana as sparkles over the field, each settling into the flowers:
   [x, height above the ground, size], seeded so the server and the browser
   agree */
const MANA: [number, number, number][] = (() => {
  const r = rng(11);
  return Array.from({ length: 30 }, (_, i) => [
    r2(38 + (i / 29) * 96 + (r() - 0.5) * 8),
    r2(4 + r() * 18),
    r2(1.5 + r() * 1.5),
  ]);
})();

/* flowers still coming up at the far edge of the field, over and over:
   [x, depth, size, kind, delay] */
const SPROUTS: [number, number, number, string, number][] = [
  [118, -0.4, 3.6, 'moonweed', 0],
  [128, 0.5, 3.2, 'flamme', 1.6],
  [140, -0.1, 3.4, 'moonweed', 3.1],
  [108, 0.8, 3, 'flamme', 4.2],
];

/**
 * By day: in a soft lunge by the tree, staff raised toward the field and
 * the other arm swept back, eyes lowered to the flowers, casting her favourite spell,
 * the one that makes a field of flowers bloom. It was Himmel's favourite
 * too, and most of what comes up is his blue moon weed.
 */
function Practising({ slope }: { slope: number }) {
  const ground = (x: number) => r2(slope * x);
  return (
    <g>
      <ellipse
        className='mage-aura'
        cx='14'
        cy='-52'
        rx='56'
        ry='58'
        fill='url(#mage-aura)'
      />
      <ellipse
        cx='-1'
        cy='0.6'
        rx='15'
        ry='1.8'
        style={fill('shadow')}
        opacity='0.6'
      />
      {/* the field of flowers springing up ahead of her, down the slope */}
      <ellipse
        cx='86'
        cy={ground(86) + 1.4}
        rx='58'
        ry='7'
        transform={`rotate(${r2((Math.atan(slope) * 180) / Math.PI)} 86 ${ground(86)})`}
        fill='url(#mage-pool)'
      />
      {FIELD.map(({ x, z, r, tone, sway }) => {
        const y = r2(slope * x + 1.4 + z * 4.4);
        const own = tone === 'moonweed' || tone === 'flamme';
        /* the ornithogalum stands a little taller and wider than the rest */
        const k = tone === 'flamme' ? r * 1.15 : r;
        return (
          <g
            key={x}
            className={sway ? 'mage-bloom' : undefined}
            style={sway ? { animationDelay: `${-x * 0.07}s` } : undefined}
          >
            <Line
              d={`M${x} ${y}L${x} ${r2(y - r * 1.2)}`}
              tone='stem'
              w={0.7}
            />
            <use
              href={own ? `#${tone}` : '#flower'}
              x={r2(x - k)}
              y={r2(y - r * 1.2 - k)}
              width={r2(k * 2)}
              height={r2(k * 2)}
              style={own ? undefined : fill(tone)}
            />
          </g>
        );
      })}
      {SPROUTS.map(([x, z, r, tone, delay]) => {
        const y = r2(slope * x + 1.4 + z * 4.4);
        const k = tone === 'flamme' ? r * 1.15 : r;
        return (
          <g
            key={x}
            className='mage-sprout'
            style={{ animationDelay: `${delay}s` }}
          >
            <Line
              d={`M${x} ${y}L${x} ${r2(y - r * 1.2)}`}
              tone='stem'
              w={0.7}
            />
            <use
              href={`#${tone}`}
              x={r2(x - k)}
              y={r2(y - r * 1.2 - k)}
              width={r2(k * 2)}
              height={r2(k * 2)}
            />
            <Glint
              x={x}
              y={r2(y - r * 1.2 - k * 1.4)}
              r={1.6}
            />
          </g>
        );
      })}
      {PETALS.map(([x, y, a, tone], i) => (
        <g
          key={x}
          className='mage-petal'
          style={{ animationDelay: `${-i * 0.71}s` }}
        >
          <ellipse
            cx={x}
            cy={r2(y + slope * x)}
            rx='1.5'
            ry='0.8'
            transform={`rotate(${a} ${x} ${r2(y + slope * x)})`}
            style={fill(tone)}
          />
        </g>
      ))}
      {/* the spell: her mana drifting down as sparkles over the field and
          settling into the flowers, and a few still gathering at the stone */}
      {MANA.map(([x, h, r], i) => (
        <g
          key={`${x}-${h}`}
          className='mage-mana'
          style={{ animationDelay: `${-((i * 0.53) % 4)}s` }}
        >
          <Glint
            x={x}
            y={r2(ground(x) - h)}
            r={r2(r * 1.6)}
            tone='moonweed'
          />
          <Glint
            x={x}
            y={r2(ground(x) - h)}
            r={r}
          />
        </g>
      ))}
      {[
        [38.8, -94.3, 2.6],
        [25.8, -96.9, 1.7],
        [39, -82.7, 2],
        [-22, -45, 1.7],
        [-18.4, -39.4, 1.2],
        [-24.6, -38, 1],
      ].map(([x, y, r]) => (
        <g key={x}>
          <Glint
            x={x}
            y={y}
            r={r2(r * 1.6)}
            tone='moonweed'
          />
          <Glint
            x={x}
            y={y}
            r={r}
          />
        </g>
      ))}
      {/* the spell flowing from the stone to the field as a stream of
          sparkles: each drifts out and curves down onto the flowers */}
      {FLOW.map(([x, r, delay], i) => {
        const from: Pt = [STAFF_HEAD[0], STAFF_HEAD[1] + 14];
        return (
          <g
            key={i}
            className='mage-flow-x'
            style={
              {
                '--dx': `${r2(x - from[0])}px`,
                animationDelay: `${delay}s`,
              } as CSSProperties
            }
          >
            <g
              className='mage-flow-y'
              style={
                {
                  '--dy': `${r2(ground(x) - 5 - from[1])}px`,
                  animationDelay: `${delay}s`,
                } as CSSProperties
              }
            >
              <Glint
                x={from[0]}
                y={from[1]}
                r={r2(r * 1.6)}
                tone='moonweed'
              />
              <Glint
                x={from[0]}
                y={from[1]}
                r={r}
              />
            </g>
          </g>
        );
      })}
      <g className='mage-breathe'>
        {/* a soft lunge toward the field: the front knee bent, the back
            leg long behind her with its toe pointed to the grass */}
        <Limb
          d='M-1.6 -34L-8.6 -18.4L-14.4 -4'
          w={3.2}
          tone='stocking'
        />
        <g transform='translate(-14.6 -3.6) rotate(150)'>
          <S
            d='M-1.4 -2L4 -2Q7.6 -1.4 8.4 0Q7.6 1.4 4 2L-1.4 2Z'
            tone='boot'
          />
        </g>
        <Limb
          d='M1.8 -34L8.4 -19.6L9.6 -4.6'
          w={3.2}
          tone='stocking'
        />
        <S
          d='M7.8 -7L11.4 -7L11.6 -2.8Q14.6 -1.8 14.2 0L9.6 0Q7.8 0 7.8 -1.6Z'
          tone='boot'
        />
        <g transform='translate(0 14)'>
          <g transform='translate(0.6 0) rotate(14 0 -89)'>
            <TailsDrift />
          </g>
          {/* the white skirt, stirring in the breeze, a gold hem */}
          <S
            d='M-4.2 -59.6L4.2 -59.6L8 -45.6Q0 -43.4 -10.6 -47.2Z'
            tone='dress'
          />
          <Line
            d='M0 -58.4L-0.6 -44.2M-2.4 -58.2L-6.2 -45.6M2.4 -58.2L4.8 -44.8'
            tone='dress-shade'
            w={0.5}
          />
          <Line
            d='M8 -45.6Q0 -43.4 -10.6 -47.2'
            tone='gold'
            w={1.2}
          />
          {/* black top and a gold belt */}
          <S
            d='M-4.6 -74.6L4.6 -74.6L4.2 -59L-4.2 -59Z'
            tone='shirt'
          />
          <S
            d='M-4.4 -61.4L4.4 -61.4L4.3 -58.6L-4.3 -58.6Z'
            tone='gold'
            w={0.4}
          />
          {/* the white capelet edged in gold, a red gem at the throat */}
          <S
            d='M-8.4 -72.6Q-6.4 -78.2 0 -78.4Q6.4 -78.2 8.4 -72.6Q8.6 -69 7.4 -67.4Q0 -65.6 -7.4 -67.4Q-8.6 -69 -8.4 -72.6Z'
            tone='dress'
          />
          <Line
            d='M7.4 -67.4Q0 -65.6 -7.4 -67.4'
            tone='gold'
            w={1.1}
          />
          <Line
            d='M0 -77.6L0 -66.4'
            tone='gold'
            w={0.6}
          />
          <circle
            cx='0'
            cy='-74.2'
            r='0.9'
            style={fill('gem')}
            stroke={c('gold')}
            strokeWidth='0.45'
          />
          {/* the other arm swept back and low, palm open, letting the
              mana go */}
          <Limb
            d='M-5.8 -72L-10.2 -66L-15.4 -61.4'
            w={3}
            tone='shirt'
          />
          <ellipse
            cx='-17.2'
            cy='-60.2'
            rx='2.3'
            ry='1.25'
            transform='rotate(40 -17.2 -60.2)'
            style={fill('skin')}
            stroke={c('line')}
            strokeWidth='0.5'
          />
          {/* her head turned a little down toward the flowers */}
          <g transform='translate(0.6 0) rotate(4 0 -89)'>
            <Head wistful />
          </g>
          {/* the staff at her side, its stone glowing bright */}
          <circle
            cx={STAFF_HEAD[0]}
            cy={STAFF_HEAD[1]}
            r='19'
            fill='url(#mage-glow)'
            className='mage-glow'
            style={{ '--g': 0.75 } as CSSProperties}
          />
          <Staff {...STAFF} />
          <Limb
            d='M5.6 -72.4L12.6 -70.4L19 -73.2'
            w={3}
            tone='shirt'
          />
          <ellipse
            cx='20'
            cy='-74.4'
            rx='1.9'
            ry='1.5'
            transform={`rotate(${STAFF_ANGLE} 20 -74.4)`}
            style={fill('skin')}
            stroke={c('line')}
            strokeWidth='0.5'
          />
          <g
            transform={`rotate(${r2(STAFF_ANGLE + 90)} ${STAFF_HEAD[0]} ${STAFF_HEAD[1]})`}
          >
            <StaffHead
              x={STAFF_HEAD[0]}
              y={STAFF_HEAD[1]}
            />
          </g>
        </g>
      </g>
    </g>
  );
}

/** By night: asleep against the trunk, wrapped in her cloak. */
function Sleeping() {
  return (
    <g>
      <ellipse
        className='mage-aura'
        cx='6'
        cy='-30'
        rx='52'
        ry='46'
        fill='url(#mage-aura)'
      />
      <ellipse
        cx='7'
        cy='0.6'
        rx='19'
        ry='2.2'
        style={fill('shadow')}
      />
      {/* everything of her rises and falls with her breath */}
      <g className='mage-breathe'>
        {/* one twin tail spilling down her back to the grass */}
        <S
          d='M-6 -36C-12 -36 -15 -32 -14.4 -26C-14 -18 -15 -10 -14 -2.5C-12.4 -5 -11.4 -7 -10.4 -8.4C-10.2 -5.6 -9.2 -3.6 -8 -1.8C-7 -10 -7 -18 -6 -26Z'
          tone='hair'
        />
        {/* boots poking out from under the hem */}
        <S
          d='M18 -6L19 -1.5Q19.5 0 22 0L29.4 0Q29.8 -2.4 26.2 -3.2L24.6 -6.6Z'
          tone='boot'
        />
        {/* the hem of her skirt, under the cloak */}
        <S
          d='M12 -7.4Q17 -9.4 22.6 -6.4L23.4 -3.4Q17.6 -5 12.4 -3.6Z'
          tone='dress'
          w={0.5}
        />
        <Line
          d='M12.4 -3.6Q17.6 -5 23.4 -3.4'
          tone='gold'
          w={0.8}
        />
        {/* the cloak, pulled round her like a blanket over drawn-up knees */}
        <S
          d='M-10.5 -31C-12.5 -22 -13 -10 -12.5 0L25 0C25 -3 23.5 -5 21 -5.5C20 -11 17 -17 13 -19.5C9 -21.5 6 -26 4 -31C0 -34 -6 -34 -10.5 -31Z'
          tone='cloak'
        />
        <Line
          d='M-4 -28Q-3 -15 -5.4 -0.6M5 -22Q4 -10 6.4 -0.6M13.4 -18Q12.4 -9 16.4 -5.2'
          tone='cloak-in'
          w={0.9}
        />
        {/* its hood, fallen in folds behind her shoulders */}
        <S
          d='M-10.8 -30.6C-13 -34 -11 -37.6 -7 -37C-9.2 -34.6 -8.6 -32.4 -6.6 -31.6Z'
          tone='cloak-in'
          w={0.5}
        />
        <Line
          d='M1.2 -31C3 -27 6 -23.4 9.4 -21'
          tone='cloak-in'
          w={1.3}
        />
        {/* her white collar, edged in gold */}
        <S
          d='M-7.4 -31.4Q-2 -27.6 4.6 -31.6Q-1.4 -33.6 -7.4 -31.4Z'
          tone='dress'
          w={0.5}
        />
        <Line
          d='M-7 -31Q-2 -27.9 4.3 -31.3'
          tone='gold'
          w={0.6}
        />
        {/* her staff, hugged to her shoulder */}
        <Staff
          x0={27}
          y0={0}
          x1={2.4}
          y1={-64}
        />
        {/* hands peeking out to hold it */}
        <ellipse
          cx='15.6'
          cy='-19.6'
          rx='1.6'
          ry='2'
          style={fill('shirt')}
          stroke={c('line')}
          strokeWidth='0.5'
        />
        <ellipse
          cx='17.6'
          cy='-20'
          rx='1.8'
          ry='1.4'
          style={fill('skin')}
          stroke={c('line')}
          strokeWidth='0.5'
        />
        <ellipse
          cx='19'
          cy='-16.6'
          rx='1.7'
          ry='1.3'
          style={fill('skin')}
          stroke={c('line')}
          strokeWidth='0.5'
        />
        {/* her head, resting against the tree */}
        <g transform='rotate(-17 -1 -34) translate(-1 48.4)'>
          <Head asleep />
        </g>
        {/* the other twin tail, fallen over her shoulder */}
        <S
          d='M5.6 -35.4C8.6 -33.8 9.6 -29 9.4 -24C9.2 -20 10 -16.4 11.6 -13.4C9.4 -14 8.4 -15.2 7.6 -16.6C7.6 -14.8 7 -13.4 6 -12.2C5.6 -16 6.4 -20 6.4 -24C6.4 -28 5.6 -32 4.4 -34.4Z'
          tone='hair'
        />
        <Line
          d='M7.4 -30Q8 -24 8.2 -18'
          tone='hair-shade'
          w={0.45}
        />
        {/* the stone dimmed to a night light */}
        <StaffHead
          x={0.9}
          y={-68.4}
          glow={0.7}
        />
      </g>
      {/* drifting off */}
      <text
        className='mage-z'
        x='12'
        y='-47'
        fontSize='6.4'
        fontStyle='italic'
        fontFamily='serif'
        style={fill('spark')}
      >
        z
      </text>
      <text
        className='mage-z'
        x='17'
        y='-55'
        fontSize='4.6'
        fontStyle='italic'
        fontFamily='serif'
        style={{ ...fill('spark'), animationDelay: '-2.2s' }}
      >
        z
      </text>
    </g>
  );
}

/** The mage, placed in the scene: `day` and `night` are her ground points. */
export function Mage({
  day,
  night,
  scale,
  slope,
}: {
  day: Pt;
  night: Pt;
  scale: number;
  /* the fall of the ground ahead of her by day, down per unit across */
  slope: number;
}) {
  return (
    <>
      <defs>
        {/* blue moon weed: five pointed pale-blue petals round a white heart */}
        <symbol
          id='moonweed'
          viewBox='-10 -10 20 20'
        >
          {[0, 72, 144, 216, 288].map((a) => (
            <g
              key={a}
              transform={`rotate(${a})`}
            >
              <path
                d='M0 0C-3.2 -2.4 -3.6 -6.6 0 -9.6C3.6 -6.6 3.2 -2.4 0 0Z'
                style={fill('moonweed')}
              />
              <path
                d='M0 -1C-1.4 -2.6 -1.6 -5 0 -6.8C1.6 -5 1.4 -2.6 0 -1Z'
                style={fill('moonweed-hi')}
              />
            </g>
          ))}
          <circle
            r='1.9'
            style={fill('moonweed-eye')}
          />
        </symbol>
        {/* Flamme's flower, the white ornithogalum: six pointed petals,
            each with a soft green stripe, round a yellow-green heart, inked
            so it holds against the pale lake */}
        <symbol
          id='flamme'
          viewBox='-8.6 -8.6 17.2 17.2'
        >
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <g
              key={a}
              transform={`rotate(${a})`}
            >
              <path
                d='M0 -0.4C-3.6 -2.4 -3.8 -5.8 0 -8.4C3.8 -5.8 3.6 -2.4 0 -0.4Z'
                style={fill('flamme')}
                stroke={c('line')}
                strokeWidth='0.7'
                strokeLinejoin='round'
              />
              <path
                d='M0 -2L0 -6.4'
                fill='none'
                stroke={c('flamme-hi')}
                strokeWidth='0.9'
                strokeLinecap='round'
              />
            </g>
          ))}
          <circle
            r='2'
            style={fill('flamme-eye')}
          />
        </symbol>
        <radialGradient id='mage-glow'>
          <stop
            offset='0'
            style={{ stopColor: c('glow'), stopOpacity: 0.85 }}
          />
          <stop
            offset='0.35'
            style={{ stopColor: c('glow'), stopOpacity: 0.35 }}
          />
          <stop
            offset='1'
            style={{ stopColor: c('glow'), stopOpacity: 0 }}
          />
        </radialGradient>
        {/* a soft light around her so she stands out from the hill:
            sunlight by day, the gem's glow by night */}
        <radialGradient id='mage-aura'>
          <stop
            offset='0'
            style={{ stopColor: c('aura'), stopOpacity: 0.75 }}
          />
          <stop
            offset='0.5'
            style={{ stopColor: c('aura'), stopOpacity: 0.3 }}
          />
          <stop
            offset='1'
            style={{ stopColor: c('aura'), stopOpacity: 0 }}
          />
        </radialGradient>
        <radialGradient id='mage-pool'>
          <stop
            offset='0'
            style={{ stopColor: c('glow'), stopOpacity: 0.55 }}
          />
          <stop
            offset='1'
            style={{ stopColor: c('glow'), stopOpacity: 0 }}
          />
        </radialGradient>
      </defs>
      <g
        className='day-only'
        transform={`translate(${day[0]} ${day[1]}) scale(${scale})`}
      >
        <Practising slope={slope} />
      </g>
      <g
        className='night-only'
        transform={`translate(${night[0]} ${night[1]}) scale(${scale})`}
      >
        <Sleeping />
      </g>
    </>
  );
}
