import type { CSSProperties } from 'react';

/*
 * An elf mage, after Frieren: by day she casts her flower-field spell, by night
 * she sleeps against the old tree. Drawn in her own units (about 100 tall, feet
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
        tone='gold'
      />
      <Limb
        d={`M${fromHead(4.4)}L${fromHead(5.6)}`}
        w={2.3}
        tone='gold'
      />
      <Limb
        d={`M${fromFoot(0)}L${fromFoot(1.6)}`}
        w={2.2}
        tone='gold'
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
        tone='moonweed'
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
      <Shape
        d={`M${x - 1.6} ${y + 4.6}Q${x - 6.4} ${y + 3.6} ${x - 6.6} ${y - 1.4}Q${x - 5} ${y + 1.4} ${x - 3} ${y + 2.4}Z`}
        tone='gold'
        w={0.45}
      />
      <Shape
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
      <Shape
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

function TwinTails() {
  return (
    <>
      <g transform='rotate(16 9.6 -81)'>
        <Shape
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
        <Shape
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

const EYES: Pt[] = [
  [-2.7, -87.2],
  [3.5, -87.2],
];

function Ears() {
  return (
    <>
      <Shape
        d='M-7.2 -88.8C-10.2 -89.8 -13.6 -91.8 -16 -93.8C-14.2 -90.4 -11.2 -86.6 -7.4 -85.2Z'
        tone='skin'
        w={0.6}
      />
      <Shape
        d='M7.4 -88.8C10.4 -89.8 13.8 -91.8 16.2 -93.8C14.4 -90.4 11.4 -86.6 7.6 -85.2Z'
        tone='skin'
        w={0.6}
      />
      <Line
        d='M-8.4 -87.6Q-11.4 -88.8 -13.6 -90.8M8.6 -87.6Q11.6 -88.8 13.8 -90.8'
        tone='skin-shade'
        w={0.5}
      />
    </>
  );
}

function Earrings() {
  return (
    <>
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
    </>
  );
}

/** Centred on (0, -89). Each pose draws the twin tails itself. */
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
        d='M-8.8 -88C-9.4 -96 -4.6 -100 0.4 -100C5.6 -100 9.6 -96 9 -88C9 -84.4 8.2 -82.4 7.2 -81L-7 -81C-8.2 -83 -8.8 -85 -8.8 -88Z'
        tone='hair'
      />
      <Ears />
      <Earrings />
      {!asleep && (
        <path
          d='M-1.7 -81.5L1.7 -81.5L1.6 -75.5L-1.6 -75.5Z'
          style={fill('skin-shade')}
        />
      )}
      <Shape
        d='M-7.6 -90C-7.8 -84.5 -4.5 -80.5 0.4 -80C4.8 -80.5 7.8 -84.5 7.6 -90C7.6 -95.5 4 -98 0 -98C-4 -98 -7.6 -95.5 -7.6 -90Z'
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
      <Shape
        d='M-8.8 -88.6C-9.8 -84 -9.6 -79 -8.4 -75.6L-7.4 -78.4C-7.2 -82 -7.2 -85.2 -6.8 -88.6Z'
        tone='hair'
      />
      <Shape
        d='M9 -88.6C9.9 -84 9.7 -79.4 8.6 -76L7.6 -78.6C7.4 -82 7.3 -85.2 7 -88.6Z'
        tone='hair'
      />
      <Fringe />
      <Shape
        d='M-9.4 -82.4L-7 -81.6L-7.4 -79.8L-9.8 -80.6Z'
        tone='gold'
        w={0.4}
      />
      <Shape
        d='M9.6 -82.4L7.2 -81.6L7.6 -79.8L10 -80.6Z'
        tone='gold'
        w={0.4}
      />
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

/* z is the depth, from -1 at the back to 1 at the front */
type Bloom = { x: number; z: number; r: number; tone: string; sway: boolean };
const OTHERS = ['bloom-0', 'bloom-3', 'bloom-0', 'bloom-2'];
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

const PETALS: [x: number, y: number, angle: number, tone: string][] = [
  [46, -12, 30, 'moonweed'],
  [62, -20, -20, 'bloom-1'],
  [78, -10, 60, 'moonweed'],
  [94, -24, -40, 'bloom-0'],
  [108, -12, 10, 'moonweed'],
  [122, -20, 20, 'moonweed'],
  [134, -8, -50, 'bloom-3'],
];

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

const SPROUTS: [
  x: number,
  z: number,
  size: number,
  tone: string,
  delay: number,
][] = [
  [118, -0.4, 3.6, 'moonweed', 0],
  [128, 0.5, 3.2, 'flamme', 1.6],
  [140, -0.1, 3.4, 'moonweed', 3.1],
  [108, 0.8, 3, 'flamme', 4.2],
];

const bloomRadius = (tone: string, r: number) =>
  tone === 'flamme' ? r * 1.15 : r;

function Flower({
  x,
  y,
  r,
  tone,
}: {
  x: number;
  y: number;
  r: number;
  tone: string;
}) {
  const hasOwnSymbol = tone === 'moonweed' || tone === 'flamme';
  const radius = bloomRadius(tone, r);
  return (
    <>
      <Line
        d={`M${x} ${y}L${x} ${r2(y - r * 1.2)}`}
        tone='stem'
        w={0.7}
      />
      <use
        href={hasOwnSymbol ? `#${tone}` : '#flower'}
        x={r2(x - radius)}
        y={r2(y - r * 1.2 - radius)}
        width={r2(radius * 2)}
        height={r2(radius * 2)}
        style={hasOwnSymbol ? undefined : fill(tone)}
      />
    </>
  );
}

function FlowerField({ slope }: { slope: number }) {
  return (
    <>
      {FIELD.map(({ x, z, r, tone, sway }) => {
        const y = r2(slope * x + 1.4 + z * 4.4);
        return (
          <g
            key={x}
            className={sway ? 'mage-bloom' : undefined}
            style={sway ? { animationDelay: `${-x * 0.07}s` } : undefined}
          >
            <Flower
              x={x}
              y={y}
              r={r}
              tone={tone}
            />
          </g>
        );
      })}
      {SPROUTS.map(([x, z, r, tone, delay]) => {
        const y = r2(slope * x + 1.4 + z * 4.4);
        return (
          <g
            key={x}
            className='mage-sprout'
            style={{ animationDelay: `${delay}s` }}
          >
            <Flower
              x={x}
              y={y}
              r={r}
              tone={tone}
            />
            <Glint
              x={x}
              y={r2(y - r * 1.2 - bloomRadius(tone, r) * 1.4)}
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
    </>
  );
}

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
        d='M-1.6 -34L-8.6 -18.4L-14.4 -4'
        w={3.2}
        tone='stocking'
      />
      <g transform='translate(-14.6 -3.6) rotate(150)'>
        <Shape
          d='M-1.4 -2L4 -2Q7.6 -1.4 8.4 0Q7.6 1.4 4 2L-1.4 2Z'
          tone='boot'
        />
      </g>
      <Limb
        d='M1.8 -34L8.4 -19.6L9.6 -4.6'
        w={3.2}
        tone='stocking'
      />
      <Shape
        d='M7.8 -7L11.4 -7L11.6 -2.8Q14.6 -1.8 14.2 0L9.6 0Q7.8 0 7.8 -1.6Z'
        tone='boot'
      />
    </>
  );
}

function Capelet() {
  return (
    <>
      <Shape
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
      <FlowerField slope={slope} />
      <Spell slope={slope} />
      <g className='mage-breathe'>
        <LungingLegs />
        <g transform='translate(0 14)'>
          <g transform='translate(0.6 0) rotate(14 0 -89)'>
            <TwinTails />
          </g>
          <Shape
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
          <Shape
            d='M-4.6 -74.6L4.6 -74.6L4.2 -59L-4.2 -59Z'
            tone='shirt'
          />
          <Shape
            d='M-4.4 -61.4L4.4 -61.4L4.3 -58.6L-4.3 -58.6Z'
            tone='gold'
            w={0.4}
          />
          <Capelet />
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
          <g transform='translate(0.6 0) rotate(4 0 -89)'>
            <Head wistful />
          </g>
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
      <g className='mage-breathe'>
        <Shape
          d='M-6 -36C-12 -36 -15 -32 -14.4 -26C-14 -18 -15 -10 -14 -2.5C-12.4 -5 -11.4 -7 -10.4 -8.4C-10.2 -5.6 -9.2 -3.6 -8 -1.8C-7 -10 -7 -18 -6 -26Z'
          tone='hair'
        />
        <Shape
          d='M18 -6L19 -1.5Q19.5 0 22 0L29.4 0Q29.8 -2.4 26.2 -3.2L24.6 -6.6Z'
          tone='boot'
        />
        <Shape
          d='M12 -7.4Q17 -9.4 22.6 -6.4L23.4 -3.4Q17.6 -5 12.4 -3.6Z'
          tone='dress'
          w={0.5}
        />
        <Line
          d='M12.4 -3.6Q17.6 -5 23.4 -3.4'
          tone='gold'
          w={0.8}
        />
        <Cloak />
        <Shape
          d='M-7.4 -31.4Q-2 -27.6 4.6 -31.6Q-1.4 -33.6 -7.4 -31.4Z'
          tone='dress'
          w={0.5}
        />
        <Line
          d='M-7 -31Q-2 -27.9 4.3 -31.3'
          tone='gold'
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
        <Shape
          d='M5.6 -35.4C8.6 -33.8 9.6 -29 9.4 -24C9.2 -20 10 -16.4 11.6 -13.4C9.4 -14 8.4 -15.2 7.6 -16.6C7.6 -14.8 7 -13.4 6 -12.2C5.6 -16 6.4 -20 6.4 -24C6.4 -28 5.6 -32 4.4 -34.4Z'
          tone='hair'
        />
        <Line
          d='M7.4 -30Q8 -24 8.2 -18'
          tone='hair-shade'
          w={0.45}
        />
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

/** `day` and `night` are the points on the ground where she stands in each theme. */
export function Mage({
  day,
  night,
  scale,
  slope,
}: {
  day: Pt;
  night: Pt;
  scale: number;
  /* how far the ground falls ahead of her, down per unit across */
  slope: number;
}) {
  return (
    <>
      <defs>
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
