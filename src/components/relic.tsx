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
          style={{ marginLeft: `${indent * 10}%`, width: `${width}%` }}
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
      <div className='circle'>
        <svg viewBox='0 0 400 400'>
          <defs>
            <path
              id='spell-outer'
              d={ring(172)}
            />
            <path
              id='spell-inner'
              d={ring(94)}
            />
            <radialGradient id='spell-core'>
              <stop
                offset='0'
                style={{ stopColor: 'var(--magic-core)', stopOpacity: 0.6 }}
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
            fill='url(#spell-core)'
          />
          <g
            fill='none'
            stroke='currentColor'
          >
            <circle
              cx='200'
              cy='200'
              r='194'
              strokeWidth='1.5'
            />
            <circle
              cx='200'
              cy='200'
              r='184'
              strokeWidth='0.75'
            />
            <circle
              cx='200'
              cy='200'
              r='158'
              strokeWidth='1.25'
            />
            <polygon
              points={triangle(158, -Math.PI / 2)}
              strokeWidth='1'
            />
            <polygon
              points={triangle(158, Math.PI / 2)}
              strokeWidth='1'
            />
            <circle
              cx='200'
              cy='200'
              r='106'
              strokeWidth='1'
            />
            <circle
              cx='200'
              cy='200'
              r='82'
              strokeWidth='0.75'
            />
            <circle
              cx='200'
              cy='200'
              r='36'
              strokeWidth='1.25'
            />
          </g>
          <text
            className='spell-text'
            fill='currentColor'
            fontSize='12.5'
          >
            <textPath
              href='#spell-outer'
              textLength={Math.round(2 * Math.PI * 172) - 6}
              lengthAdjust='spacing'
            >
              {OUTER}
            </textPath>
          </text>
          <g className='spell-counter'>
            <text
              className='spell-text'
              fill='currentColor'
              fontSize='10.5'
            >
              <textPath
                href='#spell-inner'
                textLength={Math.round(2 * Math.PI * 94) - 6}
                lengthAdjust='spacing'
              >
                {INNER.repeat(2)}
              </textPath>
            </text>
          </g>
        </svg>
      </div>

      <div className='float'>
        <div className='book'>
          <div className='cover cover-l' />
          <div className='cover cover-r' />
          <div className='stack stack-l' />
          <div className='stack stack-r' />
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
