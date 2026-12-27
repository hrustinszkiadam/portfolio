import type { CSSProperties } from 'react';

/*
 * A traveling mage with a lantern: by day he sends its lights out over the lake,
 * by night he sleeps against the old tree. Drawn in his own units (about 100 tall, feet
 * at the origin) and scaled into the scene.
 */

type Pt = [number, number];

const c = (name: string) => `var(--mage-${name})`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const fill = (name: string): CSSProperties => ({ fill: c(name) });

function Shape({ d, tone, w = 0.7 }: { d: string; tone: string; w?: number }) {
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

/** An open crescent cradling a gem: drawn from the gem down to the foot of the shaft. */
function Staff({
  gem,
  foot,
  grip,
}: {
  gem: Pt;
  foot: Pt;
  /* how far below the gem the wrapped grip begins */
  grip: number;
}) {
  const len = r2(Math.hypot(foot[0] - gem[0], foot[1] - gem[1]));
  const lean = r2(
    (Math.atan2(gem[0] - foot[0], foot[1] - gem[1]) * 180) / Math.PI,
  );
  return (
    <g transform={`translate(${gem[0]} ${gem[1]}) rotate(${lean})`}>
      <Shape
        d={`M-1.5 11L1.5 11L1.2 ${len - 8}L-1.2 ${len - 8}Z`}
        tone='wand'
        w={0.7}
      />
      <Line
        d={`M0.55 24L0.5 ${len - 9}`}
        tone='wand-hi'
        w={0.8}
      />
      <Shape
        d={`M-1.9 ${len - 10}L1.9 ${len - 10}L1.5 ${len - 7}L0 ${len}L-1.5 ${len - 7}Z`}
        tone='silver'
        w={0.6}
      />
      <Shape
        d={`M-2.1 ${grip}L2.1 ${grip}L2 ${grip + 16}L-2 ${grip + 16}Z`}
        tone='grip'
        w={0.7}
      />
      <Line
        d={`M-1.6 ${grip + 4}L1.6 ${grip + 2}M-1.6 ${grip + 9}L1.6 ${grip + 7}M-1.6 ${grip + 14}L1.6 ${grip + 12}`}
        tone='silver'
        w={0.6}
      />
      <Shape
        d='M-1.2 24C-4.6 23.6 -8.6 20.6 -9.6 13.4C-4.4 15 -1.6 18.6 -1.2 21ZM1.2 24C4.6 23.6 8.6 20.6 9.6 13.4C4.4 15 1.6 18.6 1.2 21Z'
        tone='silver'
        w={0.7}
      />
      <Line
        d='M-2 21.8Q-5.6 19.6 -7.8 16M2 21.8Q5.6 19.6 7.8 16'
        tone='wand'
        w={0.6}
      />
      <Shape
        d='M-2.6 11.4L2.6 11.4L1.9 17.6L-1.9 17.6Z'
        tone='silver'
        w={0.6}
      />
      <Shape
        d='M0 13C-9 13 -14 6.6 -13.4 -1C-13 -7.6 -10 -11.6 -5 -16C-8.2 -9 -9.2 -4.6 -8 0.4C-6.8 5.4 -3.8 7.6 0 7.6C3.8 7.6 6.8 5.4 8 0.4C9.2 -4.6 8.2 -9 5 -16C10 -11.6 13 -7.6 13.4 -1C14 6.6 9 13 0 13Z'
        tone='wand'
        w={0.8}
      />
      <path
        d='M13.4 -1C14 6.6 9 13 0 13L0 10C7 10 11.6 5 11.4 -2C11.3 -7 9 -11.6 5 -16C10 -11.6 13 -7.6 13.4 -1Z'
        style={fill('wand-hi')}
      />
      <Shape
        d='M0 -8L5.4 -1L0 6L-5.4 -1Z'
        tone='gem'
        w={0.7}
      />
      <path
        d='M0 -8L-5.4 -1L0 -1Z'
        style={fill('gem-hi')}
      />
      <circle
        cx='-1.6'
        cy='-2.8'
        r='1'
        fill='#fff'
      />
    </g>
  );
}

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

function Sparkle({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <>
      <Glint
        x={x}
        y={y}
        r={r2(r * 1.6)}
        tone='spark-edge'
      />
      <Glint
        x={x}
        y={y}
        r={r}
      />
    </>
  );
}

function Lantern({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle
        cy='-6'
        r='13'
        fill='url(#mage-glow)'
        className='mage-glow'
        style={{ '--g': 0.8 } as CSSProperties}
      />
      <Limb
        d='M-2.8 -10.6Q-2.8 -14.6 0 -14.6Q2.8 -14.6 2.8 -10.6'
        w={0.8}
        tone='iron'
      />
      <Shape
        d='M-3 -9.6L3 -9.6L3 -2L-3 -2Z'
        tone='lamp'
      />
      <Shape
        d='M0 -12.6L4.6 -9.2L-4.6 -9.2ZM-4 -2.4L4 -2.4L4.4 0L-4.4 0Z'
        tone='iron'
        w={0.5}
      />
      <Line
        d='M0 -9.2L0 -2.4'
        tone='iron'
        w={0.6}
      />
    </g>
  );
}

const EYES: Pt[] = [
  [-2.7, -87.2],
  [3.5, -87.2],
];

/** Short, swept-back ears with a silver hoop in each. */
function Ears() {
  return (
    <>
      <Shape
        d='M-6.8 -88.6C-9 -89.4 -11.4 -89.6 -13.6 -89C-12 -86.8 -9.6 -84.8 -7 -84.6Z'
        tone='skin'
        w={0.6}
      />
      <Shape
        d='M7 -88.6C9.2 -89.4 11.6 -89.6 13.8 -89C12.2 -86.8 9.8 -84.8 7.2 -84.6Z'
        tone='skin'
        w={0.6}
      />
      <Line
        d='M-8 -87.2Q-10 -87.8 -11.6 -88.2M8.2 -87.2Q10.2 -87.8 11.8 -88.2'
        tone='skin-shade'
        w={0.5}
      />
      {[-9, 9.2].map((x) => (
        <g key={x}>
          <circle
            cx={x}
            cy='-83.4'
            r='1.3'
            fill='none'
            stroke={c('line')}
            strokeWidth='1.3'
          />
          <circle
            cx={x}
            cy='-83.4'
            r='1.3'
            fill='none'
            stroke={c('silver')}
            strokeWidth='0.7'
          />
        </g>
      ))}
    </>
  );
}

function Eye({
  x,
  y,
  asleep,
  wistful,
}: {
  x: number;
  y: number;
  asleep: boolean;
  wistful: boolean;
}) {
  if (asleep)
    return (
      <g>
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
  const outerLid = wistful ? 0.55 : -0.45;
  const innerLid = wistful ? -0.1 : -0.45;
  const [l, r] = x < 0 ? [outerLid, innerLid] : [innerLid, outerLid];
  const look = wistful ? 0.4 : 0;
  const arch = wistful ? 0.2 : 0;
  return (
    <g>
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
}

function Fringe() {
  return (
    <>
      <Shape
        d='M-9.4 -85.4C-11.4 -95.6 -7 -101.4 -1.6 -101.8L-4.4 -104.6L1 -102.6L4 -105L4.2 -101.6C9.6 -100 11.8 -94.6 9.8 -85.2L8.2 -88.6L7.4 -92.4L5.6 -88.4L5 -92.6L1.8 -88L2 -92.4C0.4 -90 -1.6 -88.4 -4 -87.6L-3 -91.6L-6.4 -87.8L-7 -90.6L-8 -84Z'
        tone='hair'
      />
      <Line
        d='M-1 -99.6Q-4.6 -96 -5.6 -92M1.6 -99.8Q2.6 -96 2.2 -93.6M4.4 -99Q7.4 -95.6 7.4 -93'
        tone='hair-shade'
        w={0.5}
      />
      <Line
        d='M-6 -95.8Q-3.6 -98 -0.6 -98.4'
        tone='hair-shine'
        w={0.7}
      />
    </>
  );
}

/** Centerd on (0, -89). */
function Head({
  asleep = false,
  wistful = false,
}: {
  asleep?: boolean;
  wistful?: boolean;
}) {
  return (
    <g>
      <Shape
        d='M-9.2 -88C-10 -96 -4.6 -101 0.4 -101C5.6 -101 10 -96 9.4 -88L9.6 -85.4L7.6 -82.4L6 -84L-6 -84L-7.6 -82L-9.4 -85.2Z'
        tone='hair'
      />
      <Ears />
      {!asleep && (
        <path
          d='M-1.7 -81.5L1.7 -81.5L1.6 -75.5L-1.6 -75.5Z'
          style={fill('skin-shade')}
        />
      )}
      <Shape
        d='M-7.2 -90C-7.3 -85.4 -6.2 -82.6 -3.2 -80Q0.4 -77.4 4 -80C6.8 -82.6 7.5 -85.4 7.4 -90C7.4 -95.5 4 -98 0 -98C-4 -98 -7.2 -95.5 -7.2 -90Z'
        tone='skin'
      />
      {EYES.map(([x, y]) => (
        <Eye
          key={x}
          x={x}
          y={y}
          asleep={asleep}
          wistful={wistful}
        />
      ))}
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
      <Fringe />
    </g>
  );
}

/* seeded, so the server and the browser lay out the same field */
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

/* the gem of the staff held upright while casting */
const GEM: Pt = [33, -111];

/* seconds; must match the mage-flow animations in styles.css */
const FLOW_TIME = 4.2;
const FLOW: [landingX: number, size: number, delay: number][] = (() => {
  const r = rng(53);
  const n = 28;
  return Array.from({ length: n }, (_, i) => [
    r2(44 + r() * 96),
    r2(1 + r() * 1.3),
    r2(-((i / n) * FLOW_TIME + r() * 0.12)),
  ]);
})();

const MANA: [x: number, height: number, size: number][] = (() => {
  const r = rng(11);
  return Array.from({ length: 30 }, (_, i) => [
    r2(38 + (i / 29) * 96 + (r() - 0.5) * 8),
    r2(4 + r() * 18),
    r2(1.5 + r() * 1.5),
  ]);
})();

function Spell({ slope }: { slope: number }) {
  const ground = (x: number) => r2(slope * x);
  return (
    <>
      {MANA.map(([x, h, r], i) => (
        <g
          key={`${x}-${h}`}
          className='mage-mana'
          style={{ animationDelay: `${-((i * 0.53) % 4)}s` }}
        >
          <Sparkle
            x={x}
            y={r2(ground(x) - h)}
            r={r}
          />
        </g>
      ))}
      {[
        [49, -117, 2.8],
        [21, -128, 1.8],
        [48, -99, 2],
        [-22, -45, 1.7],
        [-18.4, -39.4, 1.2],
        [-24.6, -38, 1],
      ].map(([x, y, r]) => (
        <g key={x}>
          <Sparkle
            x={x}
            y={y}
            r={r}
          />
        </g>
      ))}
      {FLOW.map(([x, r, delay], i) => {
        return (
          <g
            key={i}
            className='mage-flow-x'
            style={
              {
                '--dx': `${r2(x - GEM[0])}px`,
                animationDelay: `${delay}s`,
              } as CSSProperties
            }
          >
            <g
              className='mage-flow-y'
              style={
                {
                  '--dy': `${r2(ground(x) - 5 - GEM[1])}px`,
                  animationDelay: `${delay}s`,
                } as CSSProperties
              }
            >
              <Sparkle
                x={GEM[0]}
                y={GEM[1]}
                r={r}
              />
            </g>
          </g>
        );
      })}
    </>
  );
}

/** Feet apart on the slope, toes turned out. */
function StandingLegs() {
  return (
    <>
      <Shape
        d='M-7.6 -47L1.2 -46C0.4 -38 -2 -30 -4.2 -24.6C-5.6 -20 -7.2 -16 -8.2 -12.6L-14 -14.4C-13.6 -18 -12.4 -22 -11.4 -25.8C-10.6 -33 -9.8 -41 -7.6 -47Z'
        tone='trousers'
        w={0.7}
      />
      <Shape
        d='M-1.8 -46L7.2 -47C8.8 -40 11 -32 12 -26C12.6 -22 12.4 -18 11.8 -14L6 -13.6C5.6 -18 4.8 -22 4 -25C2 -31 -0.4 -38 -1.8 -46Z'
        tone='trousers'
        w={0.7}
      />
      <Shape
        d='M-14.2 -16L-8 -14C-9.2 -10 -10 -7 -10 -4.6C-9.4 -3 -9.6 -2 -10.6 -1.6L-17 -1.4C-20 -1.6 -20.2 -4 -17.8 -5C-16.6 -5.6 -15.6 -6.4 -15.2 -7.6Z'
        tone='boot'
      />
      <Shape
        d='M6 -15.6L12 -16C11.8 -12 11.4 -8 11.4 -4.6C13 -3 15 -2.4 16.4 -1.2C18 0.4 16.8 2.4 14.4 2.4L7.4 2.4C6 2.2 5.8 1 6.2 -1C6.8 -3.4 6.8 -5.4 6.4 -8Z'
        tone='boot'
      />
      <Shape
        d='M-15.2 -18.4L-7.2 -16L-8.2 -12.8L-11 -13L-15.4 -14.8Z'
        tone='coat-in'
        w={0.6}
      />
      <Shape
        d='M5 -18.2L12.8 -18.8L12.6 -15L8.8 -13.8L5.4 -14.6Z'
        tone='coat-in'
        w={0.6}
      />
      <Line
        d='M-17.6 -2.6L-11 -2.8M7.4 1L15.8 1'
        tone='line'
        w={0.7}
      />
    </>
  );
}

function Tunic() {
  return (
    <>
      <Shape
        d='M-7 -74.6Q0 -77.4 7 -74.6L5.4 -58L5.4 -50L9.6 -36.4Q4 -34 0.6 -35L0 -41L-1.4 -35.4Q-6 -34.4 -10.4 -37L-5.6 -50L-5.4 -58Z'
        tone='shirt'
      />
      <Line
        d='M-9.6 -38.4Q-6 -36.6 -1.6 -37.2M1 -36.8Q4.6 -36 8.8 -37.8'
        tone='silver'
        w={1.1}
      />
      <Shape
        d='M-5.4 -52.6L5.4 -52.6L5.6 -49.4L-5.6 -49.4Z'
        tone='silver'
        w={0.4}
      />
      <Shape
        d='M-5 -49.4L-1.6 -49.4L-1.4 -45.6Q-3.3 -44.2 -5.2 -45.6Z'
        tone='boot'
        w={0.5}
      />
    </>
  );
}

/** The long cloak, blown back from the spell: its far side, then what lies over him. */
function CloakBack() {
  return (
    <>
      <Shape
        d='M-7 -74L7 -74C9 -58 11 -40 14 -23C6 -19 -4 -20 -12 -17C-20 -13 -28 -14 -35 -9C-30 -20 -20 -34 -14 -50Z'
        tone='coat-shade'
      />
      <Line
        d='M13.7 -23.6C6 -20 -4 -21 -12 -18C-20 -14 -27 -14.8 -33.6 -10.6'
        tone='coat-in'
        w={1.3}
      />
    </>
  );
}

function CloakFront() {
  return (
    <>
      <Shape
        d='M-3.6 -76.4C-8 -76.4 -10.8 -74 -11.4 -69C-13 -54 -20 -36 -31.6 -20C-24.6 -20.4 -18.6 -22.6 -13 -26C-9 -40 -5.4 -56 -2.4 -73Z'
        tone='coat'
      />
      <Line
        d='M-9.4 -68C-11 -54 -15.6 -40 -22.6 -25M-6.4 -66C-7.6 -54 -10.6 -41 -14.4 -29'
        tone='coat-shade'
        w={0.6}
      />
      <Line
        d='M-30.4 -21.4C-24 -21.8 -18.4 -24 -13 -27'
        tone='coat-in'
        w={2}
      />
      <Shape
        d='M-4.8 -77.6L-1.4 -73.6L0 -74.8L1.4 -73.6L4.8 -77.6L5.4 -74.4L1.6 -71.4L0 -73L-1.6 -71.4L-5.4 -74.4Z'
        tone='coat'
        w={0.4}
      />
      <circle
        cx='0'
        cy='-72.6'
        r='1.1'
        style={fill('silver')}
        stroke={c('silver')}
        strokeWidth='0.5'
      />
    </>
  );
}

/** The cloak's near shoulder, falling over the arm that holds the staff. */
function CloakArm() {
  return (
    <>
      <Shape
        d='M3.6 -76.4C8 -76.4 11 -74 13 -70C14.4 -67.4 16 -65.4 18.2 -63L14.2 -58.6C9.4 -62.4 4.8 -68 2.4 -73Z'
        tone='coat'
      />
      <Line
        d='M17.6 -62.8L14.2 -59.4'
        tone='coat-in'
        w={1.8}
      />
    </>
  );
}

function Casting({ slope }: { slope: number }) {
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
      <ellipse
        cx='86'
        cy={ground(86) + 1.4}
        rx='58'
        ry='7'
        transform={`rotate(${r2((Math.atan(slope) * 180) / Math.PI)} 86 ${ground(86)})`}
        fill='url(#mage-pool)'
      />
      <Lantern
        x={-30}
        y={1}
      />
      <g className='mage-spell'>
        <Spell slope={slope} />
      </g>
      <g className='mage-breathe'>
        <CloakBack />
        <StandingLegs />
        <Tunic />
        <Shape
          d='M-6 -74C-10 -70 -14.6 -63 -19.4 -55.4L-14.8 -52.4C-12 -57 -8.4 -62 -3.6 -66.6Z'
          tone='shirt'
        />
        <Shape
          d='M-20 -56.4L-14.2 -52.6L-15.4 -50.6L-21.2 -54.4Z'
          tone='silver'
          w={0.5}
        />
        <Shape
          d='M-20.4 -53.8C-23 -52 -24.4 -49.6 -24.6 -46.8L-22.8 -48.6L-22.4 -46L-21 -48.4L-19.8 -46.4L-18.6 -49.2C-16.8 -48.8 -15.6 -49.8 -15.4 -51.4L-17.4 -51Z'
          tone='skin'
          w={0.55}
        />
        <g transform='translate(0.8 -14.4) rotate(3 0 -89) scale(0.8)'>
          <Head wistful />
        </g>
        <CloakFront />
        <circle
          cx={GEM[0]}
          cy={GEM[1]}
          r='22'
          fill='url(#mage-glow)'
          className='mage-glow'
          style={{ '--g': 0.8 } as CSSProperties}
        />
        <Staff
          gem={GEM}
          foot={[24.6, ground(24.6)]}
          grip={45}
        />
        <Shape
          d='M4 -73.6C9.6 -73 14 -68.6 17.4 -63.6L25.6 -62.4L25.8 -56.6L15 -55.6C11 -60 7 -64 2.6 -67Z'
          tone='shirt'
        />
        <Shape
          d='M23.4 -62.8L26.4 -62.4L26.6 -56.4L23.6 -56.2Z'
          tone='silver'
          w={0.5}
        />
        <Shape
          d='M26.2 -61.6Q29 -63 31.4 -61.4Q32.6 -59.6 31.4 -58.4Q32.4 -56.8 30.8 -55.8Q28.6 -55 26.4 -56.8Z'
          tone='skin'
          w={0.6}
        />
        <Line
          d='M29 -59.8L31.4 -59.6M28.8 -57.8L31 -57.4'
          tone='skin-shade'
          w={0.5}
        />
        <CloakArm />
      </g>
    </g>
  );
}

function Cloak() {
  return (
    <>
      <Shape
        d='M-10.5 -31C-12.5 -22 -13 -10 -12.5 0L25 0C25 -3 23.5 -5 21 -5.5C20 -11 17 -17 13 -19.5C9 -21.5 6 -26 4 -31C0 -34 -6 -34 -10.5 -31Z'
        tone='cloak'
      />
      <Line
        d='M-4 -28Q-3 -15 -5.4 -0.6M5 -22Q4 -10 6.4 -0.6M13.4 -18Q12.4 -9 16.4 -5.2'
        tone='cloak-in'
        w={0.9}
      />
      <path
        d='M9 -21.5C15 -18 20 -11 21 -5.5C23.5 -5 25 -3 25 0L15 0C16 -8 14 -16 9 -21.5Z'
        style={fill('coat-shade')}
      />
      <Line
        d='M9 -21C14.6 -16.6 16.4 -9 15.4 -1.4'
        tone='line'
        w={0.5}
      />
      <Shape
        d='M-10.8 -30.6C-13 -34 -11 -37.6 -7 -37C-9.2 -34.6 -8.6 -32.4 -6.6 -31.6Z'
        tone='cloak-in'
        w={0.5}
      />
      <Line
        d='M1.2 -31C3 -27 6 -23.4 9.4 -21'
        tone='cloak-in'
        w={1.3}
      />
      <Line
        d='M-11.4 -1.3L23.6 -1.3'
        tone='coat-in'
        w={2}
      />
    </>
  );
}

function Hands() {
  return (
    <>
      <Shape
        d='M6 -27C10 -26.4 14 -23.6 17.6 -21.4L15.4 -16.6C11.6 -18 8 -20 5 -22Z'
        tone='coat'
        w={0.5}
      />
      <Line
        d='M17.4 -21.4L15.4 -17'
        tone='coat-in'
        w={1.6}
      />
      <Shape
        d='M16.4 -21.4Q18.8 -23 20.8 -21.2Q21.6 -19.4 20.4 -18.6Q21.6 -17 20 -16Q17.8 -15.4 16 -17.2Z'
        tone='skin'
        w={0.6}
      />
      <Line
        d='M18.4 -19.8L20.6 -19.4'
        tone='skin-shade'
        w={0.5}
      />
    </>
  );
}

function Snores() {
  return (
    <>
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
    </>
  );
}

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
      <Lantern
        x={47}
        y={1.5}
      />
      <g className='mage-breathe'>
        <Shape
          d='M10 -10Q18 -12.6 25 -8.4L27.4 -5.2L24.6 -1.6L20 -4.4Q15 -5 11 -2.6Z'
          tone='trousers'
          w={0.6}
        />
        <Shape
          d='M25.2 -8.6L28.4 -6C30 -6.6 31.4 -7.8 32.2 -9.2C33.8 -10 35.4 -8.6 34.8 -6.4C33.6 -3 30.4 -0.6 27.6 0.4C25.8 1 24.2 0.4 23.4 -1L22.8 -2.6Z'
          tone='boot'
        />
        <Shape
          d='M24.4 -10L29.4 -5.8L27.2 -3.6L22.4 -7.6Z'
          tone='coat-in'
          w={0.5}
        />
        <Cloak />
        <Shape
          d='M-7.4 -31.4Q-2 -27.6 4.6 -31.6Q-1.4 -33.6 -7.4 -31.4Z'
          tone='coat'
          w={0.5}
        />
        <Line
          d='M-7 -31Q-2 -27.9 4.3 -31.3'
          tone='silver'
          w={0.6}
        />
        <Staff
          gem={[-6, -105]}
          foot={[24, 1]}
          grip={80}
        />
        <Hands />
        <g transform='rotate(-17 -1 -34) translate(-1 48.4)'>
          <Head asleep />
        </g>
      </g>
      <Snores />
    </g>
  );
}

/** `day` and `night` are the points on the ground where he stands in each theme. */
export function Mage({
  day,
  night,
  scale,
  slope,
}: {
  day: Pt;
  night: Pt;
  scale: number;
  /* how far the ground falls ahead of him, down per unit across */
  slope: number;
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
        <Casting slope={slope} />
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
