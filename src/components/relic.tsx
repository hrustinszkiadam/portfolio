import type { CSSProperties, ReactNode } from 'react';

/*
 * A grimoire written in code, floating open above a spell circle. Collecting
 * grimoires is the oldest hobby in the genre; this one's spells are programs.
 */

const ring = (r: number) =>
  `M200 200m-${r} 0a${r} ${r} 0 1 1 ${r * 2} 0a${r} ${r} 0 1 1 -${r * 2} 0`;

const triangle = (r: number, turn: number) =>
  [0, 1, 2]
    .map((i) => {
      const a = turn + (i * Math.PI * 2) / 3;
      return `${Math.round(200 + Math.cos(a) * r)},${Math.round(200 + Math.sin(a) * r)}`;
    })
    .join(' ');

const OUTER =
  'const journey = await build(ideas); for (const step of journey) ship(step); // ';
const INNER = 'frontend · backend · database · deploy · ';

/* tick marks around the foundation circle, longer every sixth */
const TICKS =
  'M376.0 200.0L384.0 200.0M378.3 215.6L383.3 216.0M376.3 231.1L381.2 232.0M372.9 246.3L377.7 247.6M368.2 261.2L372.9 262.9M362.2 275.6L366.8 277.8M352.4 288.0L359.3 292.0M346.6 302.7L350.7 305.5M337.1 315.1L341.0 318.3M326.6 326.6L330.1 330.1M315.1 337.1L318.3 341.0M302.7 346.6L305.5 350.7M288.0 352.4L292.0 359.3M275.6 362.2L277.8 366.8M261.2 368.2L262.9 372.9M246.3 372.9L247.6 377.7M231.1 376.3L232.0 381.2M215.6 378.3L216.0 383.3M200.0 376.0L200.0 384.0M184.4 378.3L184.0 383.3M168.9 376.3L168.0 381.2M153.7 372.9L152.4 377.7M138.8 368.2L137.1 372.9M124.4 362.2L122.2 366.8M112.0 352.4L108.0 359.3M97.3 346.6L94.5 350.7M84.9 337.1L81.7 341.0M73.4 326.6L69.9 330.1M62.9 315.1L59.0 318.3M53.4 302.7L49.3 305.5M47.6 288.0L40.7 292.0M37.8 275.6L33.2 277.8M31.8 261.2L27.1 262.9M27.1 246.3L22.3 247.6M23.7 231.1L18.8 232.0M21.7 215.6L16.7 216.0M24.0 200.0L16.0 200.0M21.7 184.4L16.7 184.0M23.7 168.9L18.8 168.0M27.1 153.7L22.3 152.4M31.8 138.8L27.1 137.1M37.8 124.4L33.2 122.2M47.6 112.0L40.7 108.0M53.4 97.3L49.3 94.5M62.9 84.9L59.0 81.7M73.4 73.4L69.9 69.9M84.9 62.9L81.7 59.0M97.3 53.4L94.5 49.3M112.0 47.6L108.0 40.7M124.4 37.8L122.2 33.2M138.8 31.8L137.1 27.1M153.7 27.1L152.4 22.3M168.9 23.7L168.0 18.8M184.4 21.7L184.0 16.7M200.0 24.0L200.0 16.0M215.6 21.7L216.0 16.7M231.1 23.7L232.0 18.8M246.3 27.1L247.6 22.3M261.2 31.8L262.9 27.1M275.6 37.8L277.8 33.2M288.0 47.6L292.0 40.7M302.7 53.4L305.5 49.3M315.1 62.9L318.3 59.0M326.6 73.4L330.1 69.9M337.1 84.9L341.0 81.7M346.6 97.3L350.7 94.5M352.4 112.0L359.3 108.0M362.2 124.4L366.8 122.2M368.2 138.8L372.9 137.1M372.9 153.7L377.7 152.4M376.3 168.9L381.2 168.0M378.3 184.4L383.3 184.0';

/* the foundation's runes are code */
const RUNES = ['{ }', '</>', '=>', 'λ', '[ ]', '&&', '( )', '#'];

/* concentric rings as [radius, stroke width, charge order]; the charge
   pulse now runs on each turning layer (see .rot-* in styles.css) */
function Rings({ rings }: { rings: [number, number, number][] }) {
  return (
    <g
      fill='none'
      stroke='currentColor'
    >
      {rings.map(([r, width]) => (
        <circle
          key={r}
          cx='200'
          cy='200'
          r={r}
          strokeWidth={width}
        />
      ))}
    </g>
  );
}

/**
 * The circle's glow, drawn as two soft, wide strokes under the lines rather
 * than a drop-shadow filter, which had to be re-rendered on a theme switch.
 */
function Glow({ children }: { children: ReactNode }) {
  return (
    <>
      <g className='glow-wide'>{children}</g>
      <g className='glow-near'>{children}</g>
      <g>{children}</g>
    </>
  );
}

/* code on the pages, as [indent, width %, token] lines */
type Ln = [number, number, 'k' | 's' | 'p'];
const LEFT: Ln[] = [
  [0, 46, 'k'],
  [1, 70, 'p'],
  [1, 54, 's'],
  [2, 62, 'p'],
  [2, 40, 'k'],
  [1, 30, 'p'],
  [0, 18, 'k'],
  [0, 0, 'p'],
  [0, 58, 'k'],
  [1, 44, 's'],
];
const RIGHT: Ln[] = [
  [0, 52, 'k'],
  [1, 38, 'p'],
  [1, 64, 's'],
  [2, 48, 'p'],
  [2, 56, 'k'],
  [1, 24, 'p'],
  [0, 0, 'p'],
  [0, 66, 'k'],
  [1, 42, 'p'],
  [0, 20, 'k'],
];

/* one page of the book; `half` shows only one half of it, for the two
   hinged halves of the turning page */
function Sheet({ side, half }: { side: 'l' | 'r'; half?: 'a' | 'b' }) {
  return (
    <div className={`sheet sheet-${side}${half ? ` half-${half}` : ''}`}>
      {side === 'l' && <span className='sigil' />}
      {(side === 'l' ? LEFT : RIGHT).map(([indent, width, token], i) => (
        <i
          key={i}
          className={`tok-${token}`}
          style={
            {
              marginLeft: `${indent * 10}%`,
              width: `${width}%`,
              '--i': i + (side === 'r' ? LEFT.length + 1 : 1),
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function Relic() {
  return (
    <div
      className='relic select-none'
      aria-hidden
    >
      {/* the foundation circle on the ground */}
      {/* each turning part is an svg of its own, so it spins and pulses on
          the compositor and its glow is drawn once, not every frame */}
      <div className='circle circle-base'>
        <svg viewBox='0 0 400 400'>
          <defs>
            <radialGradient id='spell-core'>
              <stop
                offset='0'
                style={{ stopColor: 'var(--magic-core)', stopOpacity: 0.28 }}
              />
              <stop
                offset='1'
                style={{ stopColor: 'var(--magic-core)', stopOpacity: 0 }}
              />
            </radialGradient>
          </defs>
          <circle
            cx='200'
            cy='200'
            r='196'
            fill='url(#spell-core)'
          />
        </svg>
        <svg
          viewBox='0 0 400 400'
          className='rot rot-base'
        >
          <defs>
            <path
              id='spell-outer'
              d={ring(170)}
            />
          </defs>
          <Glow>
            <Rings
              rings={[
                [196, 1.75, 4],
                [186, 0.75, 4],
                [154, 1, 3],
              ]}
            />
            <path
              d={TICKS}
              stroke='currentColor'
              strokeWidth='1'
            />
            <text
              className='spell-text'
              fill='currentColor'
              fontSize='12'
            >
              <textPath
                href='#spell-outer'
                textLength={Math.round(2 * Math.PI * 170) - 6}
                lengthAdjust='spacing'
              >
                {OUTER}
              </textPath>
            </text>
          </Glow>
        </svg>
        <svg
          viewBox='0 0 400 400'
          className='rot rot-runes'
        >
          <Glow>
            <Rings rings={[[118, 0.75, 3]]} />
            {RUNES.map((rune, k) => (
              <text
                key={k}
                className='spell-text'
                fill='currentColor'
                fontSize='15'
                textAnchor='middle'
                transform={`rotate(${k * 45} 200 200)`}
                x='200'
                y='65'
              >
                {rune}
              </text>
            ))}
          </Glow>
        </svg>
      </div>

      {/* light lifting the upper circle */}
      <div className='lift' />

      {/* the raised circle the book floats over */}
      <div className='circle circle-top'>
        <svg viewBox='0 0 400 400'>
          <defs>
            <radialGradient id='spell-heart'>
              <stop
                offset='0'
                style={{ stopColor: 'var(--magic-core)', stopOpacity: 0.7 }}
              />
              <stop
                offset='1'
                style={{ stopColor: 'var(--magic-core)', stopOpacity: 0 }}
              />
            </radialGradient>
          </defs>
          <circle
            cx='200'
            cy='200'
            r='190'
            fill='url(#spell-heart)'
          />
        </svg>
        <svg
          viewBox='0 0 400 400'
          className='rot rot-top'
        >
          <Glow>
            <Rings
              rings={[
                [194, 2, 0],
                [180, 1, 0],
              ]}
            />
            <g
              fill='none'
              stroke='currentColor'
              strokeWidth='1.5'
            >
              <polygon points={triangle(180, -Math.PI / 2)} />
              <polygon points={triangle(180, Math.PI / 2)} />
            </g>
          </Glow>
        </svg>
        <svg
          viewBox='0 0 400 400'
          className='rot rot-inner'
        >
          <defs>
            <path
              id='spell-inner'
              d={ring(128)}
            />
          </defs>
          <Glow>
            <Rings
              rings={[
                [146, 1, 1],
                [110, 1, 1],
              ]}
            />
            <text
              className='spell-text'
              fill='currentColor'
              fontSize='15'
            >
              <textPath
                href='#spell-inner'
                textLength={Math.round(2 * Math.PI * 128) - 6}
                lengthAdjust='spacing'
              >
                {INNER.repeat(2)}
              </textPath>
            </text>
          </Glow>
        </svg>
        <svg
          viewBox='0 0 400 400'
          className='rot rot-core'
        >
          <Glow>
            <Rings rings={[[52, 1.5, 0]]} />
            <g
              fill='none'
              stroke='currentColor'
              strokeWidth='1.25'
            >
              <rect
                x='164'
                y='164'
                width='72'
                height='72'
              />
              <rect
                x='164'
                y='164'
                width='72'
                height='72'
                transform='rotate(45 200 200)'
              />
            </g>
          </Glow>
        </svg>
      </div>

      <div className='float'>
        <div className='book'>
          <div className='cover cover-l' />
          <div className='cover cover-r' />
          <div className='stack stack-l' />
          <div className='stack stack-r' />
          <div className='ribbon' />
          <div className='page page-l'>
            <Sheet side='l' />
          </div>
          <div className='page page-r'>
            <Sheet side='r' />
          </div>
          {/* the turning page, hinged in the middle so it can bend. Its
              front is the right page and its back the left one, so at rest
              it matches the page beneath it and the loop never pops. */}
          <div className='leaf'>
            <div className='leaf-in'>
              <div className='face front'>
                <Sheet
                  side='r'
                  half='a'
                />
              </div>
              <div className='face back'>
                <Sheet
                  side='l'
                  half='b'
                />
              </div>
            </div>
            <div className='leaf-out'>
              <div className='face front'>
                <Sheet
                  side='r'
                  half='b'
                />
              </div>
              <div className='face back'>
                <Sheet
                  side='l'
                  half='a'
                />
              </div>
            </div>
          </div>
        </div>
        <span className='sun-glint day-only' />
        <span className='sun-glint day-only' />
        <span className='sun-glint day-only' />
        <span className='twinkle-a' />
        <span className='twinkle-b' />
        <span className='twinkle-c' />
      </div>

      <span className='spark' />
      <span className='spark' />
      <span className='spark' />
      <span className='spark' />
      <span className='spark' />
    </div>
  );
}
