import type { CSSProperties } from 'react';

/*
 * A travelling mage with a lantern: by day he sends its lights out over the lake,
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
  const fromHead = (t: number) => `${r2(x1 - ux * t)} ${r2(y1 - uy * t)}`;
  const fromFoot = (t: number) => `${r2(x0 + ux * t)} ${r2(y0 + uy * t)}`;
  return (
    <>
      <Limb
        d={`M${x0} ${y0}L${x1} ${y1}`}
        w={1.7}
        tone='wand'
      />
      <Line
        d={`M${fromFoot(3)}L${fromHead(4)}`}
        tone='wand-hi'
        w={0.45}
      />
      <Limb
        d={`M${fromHead(0)}L${fromHead(2.2)}`}
        w={2.6}
        tone='silver'
      />
      <Limb
        d={`M${fromHead(4.4)}L${fromHead(5.6)}`}
        w={2.3}
        tone='silver'
      />
      <Limb
        d={`M${fromFoot(0)}L${fromFoot(1.6)}`}
        w={2.2}
        tone='silver'
      />
    </>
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
      <Limb
        d={`M${x} ${y + 6}C${x - 1} ${y - 1} ${x + 1} ${y - 6} ${x + 4.6} ${y - 5.4}C${x + 8} ${y - 4.6} ${x + 7.6} ${y + 0.6} ${x + 4.4} ${y + 0.4}`}
        w={1.7}
        tone='wand'
      />
    </g>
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

/** Centred on (0, -89). */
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

const STAFF = { x0: 6.8, y0: -41.8, x1: 30.4, y1: -100 };
const STAFF_ANGLE =
  (Math.atan2(STAFF.y1 - STAFF.y0, STAFF.x1 - STAFF.x0) * 180) / Math.PI;
const STAFF_HEAD: Pt = [32.1, -104.3];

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
        [38.8, -94.3, 2.6],
        [25.8, -96.9, 1.7],
        [39, -82.7, 2],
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
              <Sparkle
                x={from[0]}
                y={from[1]}
                r={r}
              />
            </g>
          </g>
        );
      })}
    </>
  );
}

function LungingLegs() {
  return (
    <>
      <Limb
        d='M-1.8 -46L-7.6 -25L-14.2 -5'
        w={4}
        tone='trousers'
      />
      <Limb
        d='M-9.6 -18L-14 -5.4'
        w={4.4}
        tone='boot'
      />
      <g transform='translate(-14.6 -4) rotate(150)'>
        <Shape
          d='M-2 -2.3L4 -2.3Q8.2 -1.6 9 0Q8.2 1.6 4 2.3L-2 2.3Z'
          tone='boot'
        />
      </g>
      <Limb
        d='M2.2 -46L8.6 -26L9.6 -5'
        w={4}
        tone='trousers'
      />
      <Limb
        d='M9 -17L9.6 -5'
        w={4.4}
        tone='boot'
      />
      <Shape
        d='M7.2 -6L12 -6L12.2 -3Q15.6 -2 15.2 0L9 0Q7.2 0 7.2 -1.8Z'
        tone='boot'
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
        tone='coat-in'
      />
      <Line
        d='M13.7 -23.6C6 -20 -4 -21 -12 -18C-20 -14 -27 -14.8 -33.6 -10.6'
        tone='silver'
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
        d='M-26.4 -24.6C-22 -25 -17.4 -27 -13.6 -29.6'
        tone='coat-in'
        w={3.6}
      />
      <Line
        d='M-30.4 -21.4C-24 -21.8 -18.4 -24 -13 -27'
        tone='silver'
        w={1.3}
      />
      <Shape
        d='M3.6 -76.4C7.6 -76.4 9.8 -74.2 10.2 -70C10.6 -66 11 -62 11.8 -58L6.8 -59C5 -64 3.4 -69 2.4 -73Z'
        tone='coat'
      />
      <Line
        d='M11.6 -58.8L7 -59.7'
        tone='silver'
        w={1.1}
      />
      <Shape
        d='M-4.8 -77.6L-1.4 -73.6L0 -74.8L1.4 -73.6L4.8 -77.6L5.4 -74.4L1.6 -71.4L0 -73L-1.6 -71.4L-5.4 -74.4Z'
        tone='coat-in'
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
      <Spell slope={slope} />
      <g className='mage-breathe'>
        <CloakBack />
        <LungingLegs />
        <Shape
          d='M-7 -74.6Q0 -77.4 7 -74.6L5.4 -58L5.6 -44Q0 -42.6 -5.6 -44L-5.4 -58Z'
          tone='shirt'
        />
        <Shape
          d='M-5.4 -52.4L5.4 -52.4L5.5 -49.6L-5.5 -49.6Z'
          tone='silver'
          w={0.4}
        />
        <Limb
          d='M-6.8 -72L-11.6 -62L-16.4 -54'
          w={3.4}
          tone='shirt'
        />
        <ellipse
          cx='-17.4'
          cy='-52.4'
          rx='2.1'
          ry='1.4'
          transform='rotate(55 -17.4 -52.4)'
          style={fill('skin')}
          stroke={c('line')}
          strokeWidth='0.5'
        />
        <g transform='translate(0.8 -14.4) rotate(3 0 -89) scale(0.8)'>
          <Head wistful />
        </g>
        <CloakFront />
        <g transform='translate(0 14)'>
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
            d='M7 -85.4L13 -77L19 -74.4'
            w={3.4}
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
    </>
  );
}

function Hands() {
  return (
    <>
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
        x={41}
        y={1.5}
      />
      <g className='mage-breathe'>
        <Shape
          d='M18 -6L19 -1.5Q19.5 0 22 0L29.4 0Q29.8 -2.4 26.2 -3.2L24.6 -6.6Z'
          tone='boot'
        />
        <Shape
          d='M12 -8.4Q17 -10.4 24 -7L24.8 -2.4Q17.6 -4 12.4 -2.6Z'
          tone='trousers'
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
          x0={27}
          y0={0}
          x1={2.4}
          y1={-64}
        />
        <Hands />
        <g transform='rotate(-17 -1 -34) translate(-1 48.4)'>
          <Head asleep />
        </g>
        <StaffHead
          x={0.9}
          y={-68.4}
          glow={0.7}
        />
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
