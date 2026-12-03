import type { CSSProperties } from 'react';

/*
 * An elf mage who lives by the old tree, after Frieren: by day she
 * practises her spells in a leaping arabesque, by night she sleeps wrapped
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
function Glint({ x, y, r }: { x: number; y: number; r: number }) {
  const s = r * 0.28;
  return (
    <path
      className='mage-glint'
      style={{
        ...fill('spark'),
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

/* her twin tails, streaming back as she leaps (drawn behind her, in the
   head's frame) */
function TailsWind() {
  return (
    <>
      <S
        d='M8.4 -80C3 -79 -2 -76.4 -6.4 -72.4C-10 -69 -14 -66.4 -19.6 -65.2C-16.4 -64.2 -13.8 -64.4 -11.6 -65.2C-12.8 -63.4 -14.4 -62.2 -16.4 -61.4C-12 -61.4 -8.8 -63.8 -6.2 -67C-3 -71 1.6 -75.4 8.4 -77.6Z'
        tone='hair'
      />
      <Line
        d='M2 -77.4Q-4 -73.4 -8.6 -67.4'
        tone='hair-shade'
        w={0.45}
      />
      <S
        d='M-9.4 -82C-13 -80 -15 -76 -17.6 -72C-20 -68.4 -23.6 -66 -28.4 -65.4C-25 -64.4 -22.4 -64.6 -20 -65.6C-21.4 -63.6 -23 -62.4 -25 -61.6C-20.6 -61.4 -17.6 -63.6 -15.4 -67C-13 -71 -10.6 -75.6 -7.4 -79.4Z'
        tone='hair'
      />
      <Line
        d='M-11.6 -78.4Q-14.6 -73 -18.4 -68'
        tone='hair-shade'
        w={0.45}
      />
    </>
  );
}

/**
 * Her head, centred on (0, -89): long pointed elf ears with red drops,
 * half-lidded green eyes (or closed, asleep), the fringe and the long locks
 * framing her face. The twin tails are drawn by each pose.
 */
function Head({
  asleep = false,
  happy = false,
}: {
  asleep?: boolean;
  happy?: boolean;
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
      {/* eyes: calm and half-lidded, or shut in sleep */}
      {eyes.map(([x, y]) =>
        happy ? (
          <Line
            key={x}
            d={`M${x - 1.7} ${y + 1}Q${x} ${y - 1.4} ${x + 1.7} ${y + 1}`}
            tone='line'
            w={0.75}
          />
        ) : asleep ? (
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
        ) : (
          <g key={x}>
            <path
              d={`M${x - 1.45} ${y - 0.5}L${x + 1.45} ${y - 0.7}Q${x + 1.5} ${y + 1.9} ${x} ${y + 2}Q${x - 1.5} ${y + 1.9} ${x - 1.45} ${y - 0.5}Z`}
              style={fill('eye')}
            />
            <ellipse
              cx={x + 0.15}
              cy={y + 0.8}
              rx='0.6'
              ry='0.85'
              style={fill('line')}
            />
            <circle
              cx={x + 0.55}
              cy={y + 0.1}
              r='0.4'
              fill='#fff'
            />
            <Line
              d={`M${x - 1.8} ${y - 0.4}L${x + 1.8} ${y - 0.75}`}
              tone='line'
              w={0.8}
            />
          </g>
        ),
      )}
      {/* a faint blush, nose and a small, unbothered mouth */}
      <ellipse
        cx='-4.8'
        cy='-84.4'
        rx='1.4'
        ry='0.55'
        style={fill('blush')}
        opacity={happy ? 0.7 : 0.4}
      />
      <ellipse
        cx='5.6'
        cy='-84.4'
        rx='1.4'
        ry='0.55'
        style={fill('blush')}
        opacity={happy ? 0.7 : 0.4}
      />
      <Line
        d='M0.7 -85.4l0.3 0.6'
        tone='skin-shade'
        w={0.5}
      />
      {happy ? (
        <>
          <S
            d='M-0.6 -83.5Q1 -83.2 2.6 -83.5Q2.2 -81.6 1 -81.5Q-0.2 -81.6 -0.6 -83.5Z'
            tone='mouth'
            w={0.4}
          />
          <path
            d='M0.2 -82.1Q1 -82.8 1.8 -82.1Q1.5 -81.7 1 -81.7Q0.5 -81.7 0.2 -82.1Z'
            style={fill('tongue')}
          />
        </>
      ) : (
        <Line
          d={asleep ? 'M0 -82.8Q0.9 -82.4 1.8 -82.8' : 'M0.1 -82.7L1.7 -82.8'}
          tone='line'
          w={0.5}
        />
      )}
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

/* the flowers her spell brings up around her, as [x, y, size, colour] */
const BLOOMS: [number, number, number, string][] = [
  [-26, 0.6, 3.4, 'bloom-0'],
  [-19, -0.2, 4.2, 'bloom-1'],
  [-12.6, 1, 3.2, 'bloom-2'],
  [-5, 0.2, 3.8, 'bloom-3'],
  [6, 0.8, 4, 'bloom-0'],
  [12.4, -0.2, 3.4, 'bloom-2'],
  [19, 0.8, 4.4, 'bloom-1'],
  [26.6, 0.2, 3.4, 'bloom-3'],
];

/* petals thrown up by the spell, as [x, y, angle, colour] */
const PETALS: [number, number, number, string][] = [
  [-21, -16, 30, 'bloom-0'],
  [-27, -34, -20, 'bloom-1'],
  [22, -22, 60, 'bloom-3'],
  [27, -44, -40, 'bloom-0'],
  [-16, -50, 10, 'bloom-2'],
  [24, -70, 20, 'bloom-1'],
  [-26, -66, -50, 'bloom-3'],
];

/**
 * By day: skipping for joy in the middle of her favourite spell, the one
 * that makes a field of flowers bloom.
 */
function Practising() {
  return (
    <g>
      {/* her shadow, small beneath her leap */}
      <ellipse
        cx='0'
        cy='0.6'
        rx='9'
        ry='1.6'
        style={fill('shadow')}
        opacity='0.6'
      />
      <ellipse
        className='mage-aura'
        cx='4'
        cy='-58'
        rx='58'
        ry='62'
        fill='url(#mage-aura)'
      />
      <ellipse
        cx='0'
        cy='0.4'
        rx='30'
        ry='3.2'
        fill='url(#mage-pool)'
      />
      {/* the flowers springing up where she lands */}
      {BLOOMS.map(([x, y, r, tone], i) => (
        <g
          key={x}
          className='mage-bloom'
          style={{ animationDelay: `${-i * 0.37}s` }}
        >
          <Line
            d={`M${x} ${y}L${x} ${y - r * 1.1}`}
            tone='stem'
            w={0.7}
          />
          <use
            href='#flower'
            x={x - r}
            y={y - r * 2.1}
            width={r * 2}
            height={r * 2}
            style={fill(tone)}
          />
        </g>
      ))}
      {PETALS.map(([x, y, a, tone], i) => (
        <g
          key={x}
          className='mage-petal'
          style={{ animationDelay: `${-i * 0.71}s` }}
        >
          <ellipse
            cx={x}
            cy={y}
            rx='1.5'
            ry='0.8'
            transform={`rotate(${a} ${x} ${y})`}
            style={fill(tone)}
          />
        </g>
      ))}
      {/* off the ground: the whole of her, sailing over the flowers */}
      <g transform='translate(0 13)'>
        <g className='mage-leap'>
          <g transform='translate(1.6 0) rotate(-6 0 -89)'>
            <TailsWind />
          </g>
          {/* the capelet's back, lifted by the leap */}
          <S
            d='M-4 -74C-9 -73 -14 -71 -18.6 -67.6C-15.6 -67 -13.4 -67.6 -11.6 -68.4C-11.8 -66.4 -13 -64.8 -14.4 -63.4C-10 -64 -6.6 -66 -3.6 -68.4Z'
            tone='dress-shade'
          />
          {/* the arm opened out behind her, soft at the elbow */}
          <Limb
            d='M-4.2 -73L-11 -76.4L-17.4 -77.4'
            w={3}
            tone='shirt'
          />
          <ellipse
            cx='-19'
            cy='-77.6'
            rx='1.8'
            ry='1.2'
            transform='rotate(-10 -19 -77.6)'
            style={fill('skin')}
            stroke={c('line')}
            strokeWidth='0.5'
          />
          {/* a leap: the front leg long and reaching, the back one bent up behind, toes pointed */}
          <Limb
            d='M-1.4 -44.4L-11.8 -40.4L-19.2 -48.4'
            w={3.3}
            tone='stocking'
          />
          <g transform='translate(-19.4 -48.8) rotate(-133)'>
            <S
              d='M-1.4 -2L4 -2Q7.6 -1.4 8.4 0Q7.6 1.4 4 2L-1.4 2Z'
              tone='boot'
            />
          </g>
          <Limb
            d='M1.4 -44L14.2 -28.8'
            w={3.3}
            tone='stocking'
          />
          <g transform='translate(14.4 -28.4) rotate(52)'>
            <S
              d='M-1.4 -2L4 -2Q7.6 -1.4 8.4 0Q7.6 1.4 4 2L-1.4 2Z'
              tone='boot'
            />
          </g>
          {/* the skirt swept back by the leap, a gold hem */}
          <S
            d='M-4 -59L4 -59C5.8 -55 7.6 -50.6 9.6 -46.6Q4.4 -43.6 -0.6 -44.6Q-6.4 -44.6 -13.6 -49.4C-10 -52 -6.8 -55.4 -4 -59Z'
            tone='dress'
          />
          <Line
            d='M0 -57.6L-0.2 -44.8M-2.8 -57L-7 -45.8M2.8 -57L5.6 -45.2'
            tone='dress-shade'
            w={0.55}
          />
          <Line
            d='M9.6 -46.6Q4.4 -43.6 -0.6 -44.6Q-6.4 -44.6 -13.6 -49.4'
            tone='gold'
            w={1.3}
          />
          {/* black top, white capelet edged in gold */}
          <S
            d='M-4.6 -74.6L4.6 -74.6L4.2 -59L-4.2 -59Z'
            tone='shirt'
          />
          <S
            d='M-4.4 -61.4L4.4 -61.4L4.3 -58.6L-4.3 -58.6Z'
            tone='gold'
            w={0.4}
          />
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
          {/* her head lifted, smiling into the spell */}
          <g transform='translate(1.6 0) rotate(-6 0 -89)'>
            <Head happy />
          </g>
          {/* the staff reaching ahead of her, the spell spilling from it */}
          <Staff
            x0={-11}
            y0={-45}
            x1={29.6}
            y1={-104.4}
          />
          <Limb
            d='M4.6 -73L10.6 -78.6L15.6 -84.2'
            w={3}
            tone='shirt'
          />
          <ellipse
            cx='16.6'
            cy='-85.4'
            rx='1.8'
            ry='1.4'
            transform='rotate(-50 16.6 -85.4)'
            style={fill('skin')}
            stroke={c('line')}
            strokeWidth='0.5'
          />
          <StaffHead
            x={31.4}
            y={-108.6}
          />
          <Glint
            x={33.6}
            y={-105}
            r={2.6}
          />
          <Glint
            x={20}
            y={-108.6}
            r={1.5}
          />
          <Glint
            x={35}
            y={-93}
            r={1.3}
          />
          <Glint
            x={-25}
            y={-82}
            r={1.3}
          />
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
}: {
  day: Pt;
  night: Pt;
  scale: number;
}) {
  return (
    <>
      <defs>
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
        <Practising />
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
