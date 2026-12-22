import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Flowers,
  Grad,
  H,
  THEMES,
  W,
  curve,
  flowers,
  line,
  paint,
  picture,
  r1,
  road,
  rng,
  sample,
  yAt,
  type PropName,
} from './draw';
import PROPS from './props.json';
import { CAMP, HILLS, reach, roadAt } from './road';
import { Walker } from './walker';

type Spot = [x: number, y: number, scale: number];

const css = (vars: Record<string, string | number>) => vars as CSSProperties;

const GROUND = HILLS.map(({ id, crest, road: way }, i) => {
  const ridge = sample(crest);
  const rand = rng(71 + i);
  const onRoad = (x: number, y: number, room: number) => {
    const at = roadAt(i, y);
    return Math.abs(x - at.x) < at.width / 2 + room;
  };

  const blades = ['', ''];
  for (let x = -80; x < W + 80; x += 3 + rand() * 4) {
    if (onRoad(x, 60, 2)) continue;
    const y = yAt(ridge, x) + 5;
    const h = 9 + rand() ** 2 * 26;
    const lean = (rand() - 0.35) * 14;
    blades[rand() < 0.4 ? 0 : 1] +=
      `M${r1(x - 1.7)} ${r1(y)}Q${r1(x)} ${r1(y - h * 0.6)} ${r1(x + lean)} ${r1(y - h)}Q${r1(x + 2)} ${r1(y - h * 0.5)} ${r1(x + 1.7)} ${r1(y)}Z`;
  }

  let tufts = '';
  for (let k = 0; k < 90; k++) {
    const x = rand() * W;
    const y = 120 + rand() * 1000;
    if (onRoad(x, y, 14)) continue;
    const s = 0.6 + y / 900;
    for (const [dx, h, lean] of [
      [-4, 9, -5],
      [0, 14, 1],
      [4, 10, 6],
    ])
      tufts += `M${r1(x + (dx - 1.4) * s)} ${r1(y)}L${r1(x + (dx + lean) * s)} ${r1(y - h * s)}L${r1(x + (dx + 1.4) * s)} ${r1(y)}Z`;
  }

  /* long flat shadows where the ground rolls */
  let folds = '';
  for (let k = 0; k < 9; k++) {
    const x = rand() * W;
    const y = 170 + k * 105 + rand() * 40;
    const w = 190 + rand() * 260;
    const h = 12 + rand() * 20;
    folds += `M${r1(x - w)} ${r1(y)}C${r1(x - w * 0.5)} ${r1(y - h * 1.5)} ${r1(x + w * 0.3)} ${r1(y - h * 1.2)} ${r1(x + w)} ${r1(y + h * 0.3)}C${r1(x + w * 0.4)} ${r1(y + h * 0.7)} ${r1(x - w * 0.5)} ${r1(y + h * 0.9)} ${r1(x - w)} ${r1(y)}Z`;
  }

  return {
    ridge: curve(crest),
    shape: `${line(ridge)}L${W + 80} ${H + 200}L-80 ${H + 200}Z`,
    way:
      road(way) +
      (id === 'contact'
        ? `M${CAMP.x - CAMP.rx} ${CAMP.y}a${CAMP.rx} ${CAMP.ry} 0 1 0 ${CAMP.rx * 2} 0a${CAMP.rx} ${CAMP.ry} 0 1 0 ${-CAMP.rx * 2} 0Z`
        : ''),
    blades,
    tufts,
    folds,
    flowers: flowers(83 + i, [70, 60, 34, 54][i], ridge, 880, 1.15).filter(
      (f) => !onRoad(f.cx, f.cy, 16),
    ),
  };
});

function Hill({ index, children }: { index: number; children: ReactNode }) {
  const { id } = HILLS[index];
  const g = GROUND[index];
  return (
    <section
      id={id}
      className={`hill hill-${id}`}
      aria-labelledby={`${id}-title`}
      style={css({ '--z': index * 10 })}
    >
      <svg
        className='ground'
        viewBox={`0 0 ${W} ${H}`}
        aria-hidden
      >
        <defs>
          <Grad
            id={`ground-${id}`}
            stops={[
              [0, 'ground-lit'],
              [0.5, 'ground'],
              [0.85, 'ground-low'],
            ]}
          />
          <clipPath id={`shape-${id}`}>
            <path d={g.shape} />
          </clipPath>
        </defs>
        <path
          d={g.blades[0]}
          style={paint('ground-crest')}
        />
        <path
          d={g.shape}
          fill={`url(#ground-${id})`}
        />
        <g clipPath={`url(#shape-${id})`}>
          <path
            d={g.ridge}
            fill='none'
            stroke='var(--ground-crest)'
            strokeWidth='34'
          />
          <path
            d={g.folds}
            style={paint('ground-fold')}
          />
          <path
            d={g.tufts}
            style={paint('ground-blade')}
          />
          {/* the outline first, so where the road and the camp meet stays open */}
          <path
            d={g.way}
            fill='none'
            stroke='var(--road-edge)'
            strokeWidth='4'
          />
          <path
            d={g.way}
            style={paint('road')}
          />
          <Flowers items={g.flowers} />
        </g>
        <path
          d={g.blades[1]}
          style={paint('ground-blade')}
        />
      </svg>
      {children}
    </section>
  );
}

/**
 * A sprite standing with its foot at a spot of the hill. `tall` is its spot on
 * portrait screens, which only show the middle of the hill (x 580 to 1020).
 */
function Sprite({
  name,
  at,
  tall = at,
  front,
  children,
  className = '',
  ...rest
}: {
  name: PropName;
  at: Spot;
  tall?: Spot | null;
  /* in front of the mage instead of behind her */
  front?: boolean;
  children?: ReactNode;
  className?: string;
  'data-lamp'?: number;
}) {
  const box = PROPS[name];
  const [x, y, k] = at;
  const [tx, ty, tk] = tall ?? at;
  return (
    <div
      className={`sprite ${front ? 'front' : ''} ${tall ? '' : 'wide-only'} ${className}`}
      style={css({
        '--wx': x,
        '--wy': y,
        '--wk': k,
        '--tx': tx,
        '--ty': ty,
        '--tk': tk,
        '--ox': r1(box.x - box.anchor[0]),
        '--oy': r1(box.y - box.anchor[1]),
        '--w': box.w,
        '--h': box.h,
      })}
      {...rest}
    >
      {THEMES.map((theme) => (
        <img
          key={theme}
          className={`${theme}-only`}
          src={picture(name, theme)}
          alt=''
          decoding='async'
          draggable={false}
        />
      ))}
      {children}
    </div>
  );
}

/** A place on a sprite, as CSS percentages of its box. */
function on(name: PropName, [px, py]: number[]) {
  const { x, y, w, h } = PROPS[name];
  return {
    left: `${r1(((px - x) / w) * 100)}%`,
    top: `${r1(((py - y) / h) * 100)}%`,
  };
}

/** A roadside lamp that lights once the mage has passed it. */
function Lamp({ hill, y }: { hill: number; y: number }) {
  const { x, width } = roadAt(hill, y);
  const scale = 0.8 + y / 900;
  const spot: Spot = [x - width / 2 - 46 * scale, y, scale];
  return (
    <Sprite
      name='lantern'
      at={spot}
      data-lamp={reach(hill, y)}
    >
      <Glow name='lantern' />
    </Sprite>
  );
}

function Glow({ name }: { name: 'lantern' | 'signpost' | 'camp' }) {
  return (
    <span
      className='glow'
      style={on(name, PROPS[name].lamp[0])}
      aria-hidden
    />
  );
}

function Paper({
  title,
  id,
  children,
}: {
  title: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div className='paper'>
      <h2
        id={`${id}-title`}
        className='font-serif'
      >
        {title}
      </h2>
      {children}
    </div>
  );
}

const SIGNS = [
  ['projects', 'Projects', -3],
  ['tools', 'Tools', 3],
  ['contact', 'Contact', -2],
] as const;

function About() {
  return (
    <Hill index={0}>
      <Sprite
        name='pine-short'
        at={[1440, 150, 1]}
        tall={null}
      />
      <Sprite
        name='pine-tall'
        at={[1290, 210, 0.95]}
        tall={null}
      />
      <Lamp
        hill={0}
        y={230}
      />
      <Paper
        id='about'
        title="Hi, I'm Adam."
      >
        <p>
          I'm a fullstack web developer. I build websites and apps, from the
          interface to the database behind it.
        </p>
      </Paper>
      <Sprite
        name='signpost'
        at={[1180, 760, 1.85]}
        tall={[800, 850, 1.6]}
        front
      >
        <nav aria-label='Along the road'>
          {SIGNS.map(([id, label, tilt], i) => (
            <a
              key={id}
              href={`#${id}`}
              className='sign font-serif'
              style={{
                ...on('signpost', PROPS.signpost.board[i]),
                rotate: `${tilt}deg`,
              }}
            >
              {label}
            </a>
          ))}
        </nav>
        <Glow name='signpost' />
      </Sprite>
      <Sprite
        name='tree'
        at={[270, 900, 1.7]}
        tall={null}
      />
      <Lamp
        hill={0}
        y={840}
      />
    </Hill>
  );
}

/* the notice board is taller on portrait screens, so its notices stay legible */
const BOARD = { wide: [1110, 800, 1.42], tall: [800, 640, 1.08] } as const;

/** The planks of a board, in units of the hill. */
function planks(name: 'board' | 'board-tall', [x, y, k]: readonly number[]) {
  const [[x0, y0], [x1, y1]] = PROPS[name].panel;
  return [x + x0 * k, y + y0 * k, (x1 - x0) * k, (y1 - y0) * k];
}
const NOTICES = (() => {
  const [wx, wy, ww, wh] = planks('board', BOARD.wide);
  const [tx, ty, tw, th] = planks('board-tall', BOARD.tall);
  return css({
    '--wx': wx,
    '--wy': wy,
    '--ww': ww,
    '--wh': wh,
    '--tx': tx,
    '--ty': ty,
    '--tw': tw,
    '--th': th,
  });
})();

function Projects() {
  return (
    <Hill index={1}>
      <Sprite
        name='house'
        at={[150, 190, 1.15]}
        tall={[640, 100, 0.72]}
      />
      <Sprite
        name='cottage'
        at={[420, 150, 0.95]}
        tall={[890, 96, 0.72]}
      />
      <Sprite
        name='board'
        at={[...BOARD.wide]}
        tall={null}
        front
      />
      <Sprite
        name='board-tall'
        at={[...BOARD.tall]}
        className='tall-only'
        front
      />
      <div
        className='notices'
        style={NOTICES}
      >
        <h2
          id='projects-title'
          className='font-serif'
        >
          Projects
        </h2>
        <ul>
          <li className='notice'>
            <h3 className='font-serif'>This website</h3>
            <p>
              Modelled in Blender, drawn with SVG and WebGL, built with TanStack
              Start.
            </p>
          </li>
          <li className='notice'>
            <h3 className='font-serif'>Coming soon</h3>
          </li>
          <li className='notice'>
            <h3 className='font-serif'>Coming soon</h3>
          </li>
        </ul>
      </div>
      <Lamp
        hill={1}
        y={300}
      />
      <Sprite
        name='cottage'
        at={[250, 800, 1.5]}
        tall={null}
      />
      <Lamp
        hill={1}
        y={800}
      />
    </Hill>
  );
}

const TOOLS = [
  'TypeScript',
  'React',
  'TanStack Start',
  'Tailwind CSS',
  'Cloudflare Workers',
  'Drizzle',
  'WebGL',
  'Blender',
];

function Chest() {
  const [open, setOpen] = useState(false);
  return (
    <Sprite
      name={open ? 'mimic' : 'chest'}
      at={[1190, 700, 1.7]}
      tall={[850, 900, 1.35]}
      className={open ? 'bite' : ''}
      front
    >
      <button
        type='button'
        className='chest'
        aria-label={open ? 'Close the chest' : 'Open the chest'}
        onClick={() => setOpen(!open)}
      />
      <output className='caption'>{open && 'It was a mimic.'}</output>
    </Sprite>
  );
}

function Tools() {
  return (
    <Hill index={2}>
      {(
        [
          ['pine-tall', [90, 130, 1.1], [612, 60, 0.8]],
          ['pine-short', [250, 170, 1.05], null],
          ['pine-tall', [430, 110, 0.85], null],
          ['pine-short', [560, 90, 0.7], [690, 66, 0.6]],
          ['pine-short', [960, 100, 0.8], [900, 84, 0.72]],
          ['pine-tall', [1090, 130, 1], [1000, 110, 0.85]],
          ['pine-short', [1270, 120, 1], null],
          ['pine-tall', [1480, 190, 1.25], null],
        ] as [PropName, Spot, Spot | null][]
      ).map(([name, at, tall], i) => (
        <Sprite
          key={i}
          name={name}
          at={at}
          tall={tall}
        />
      ))}
      <Sprite
        name='ruin'
        at={[1190, 620, 1.55]}
        tall={[830, 830, 1.05]}
      />
      <Lamp
        hill={2}
        y={260}
      />
      <Paper
        id='tools'
        title='What I work with'
      >
        <ul className='tools'>
          {TOOLS.map((tool) => (
            <li key={tool}>{tool}</li>
          ))}
        </ul>
      </Paper>
      <Chest />
      <Lamp
        hill={2}
        y={900}
      />
      <Sprite
        name='pine-tall'
        at={[60, 960, 1.9]}
        tall={null}
        front
      />
      <Sprite
        name='pine-short'
        at={[1560, 1000, 1.9]}
        tall={null}
        front
      />
    </Hill>
  );
}

const FLAMES = [
  [
    '#ff8f3f',
    'M0-74C10-52 30-40 26-14C24 4 12 10 0 10C-12 10-26 4-26-14C-26-32-12-38-8-52C-4-46-2-44 0-40C4-50 2-62 0-74Z',
  ],
  [
    '#ffc552',
    'M2-48C8-34 19-26 17-10C16 4 8 9 0 9C-8 9-17 4-17-10C-17-22-8-26-5-34C-2-30 0-28 1-26C4-34 3-40 2-48Z',
  ],
  ['#fff3c4', 'M0-24C5-16 10-12 9-4C8 5 4 8 0 8C-4 8-9 5-9-4C-9-11-3-14 0-24Z'],
];

function Fire() {
  return (
    <Sprite
      name='fire'
      at={[960, 740, 1.35]}
      tall={[880, 800, 1.15]}
      className='campfire'
    >
      <span
        className='glow'
        style={{ left: '50%', top: '30%' }}
      />
      <svg
        viewBox='-40 -80 80 100'
        aria-hidden
      >
        {FLAMES.map(([colour, d], i) => (
          <path
            key={colour}
            d={d}
            fill={colour}
            style={{ animationDelay: `${i * -0.37}s` }}
          />
        ))}
      </svg>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className='ember'
          style={css({
            left: `${36 + ((i * 37) % 30)}%`,
            animationDelay: `${i * -0.62}s`,
            '--dx': `${((i * 53) % 50) - 25}px`,
          })}
        />
      ))}
    </Sprite>
  );
}

function Contact() {
  return (
    <Hill index={3}>
      <Sprite
        name='pine-tall'
        at={[1500, 190, 1.2]}
        tall={null}
      />
      <Sprite
        name='pine-short'
        at={[1350, 130, 0.95]}
        tall={[985, 70, 0.62]}
      />
      <Sprite
        name='pine-short'
        at={[100, 160, 1]}
        tall={null}
      />
      <Lamp
        hill={3}
        y={260}
      />
      <Paper
        id='contact'
        title='Get in touch'
      >
        <p>
          You can find me on{' '}
          <a
            href='https://github.com/hrustinszkiadam'
            rel='me noopener'
          >
            GitHub
          </a>
          .
        </p>
      </Paper>
      <Sprite
        name='camp'
        at={[1200, 640, 1.9]}
        tall={[905, 690, 1.05]}
      >
        <Glow name='camp' />
      </Sprite>
      <Fire />
      <Sprite
        name='seat'
        at={[1130, 860, 1.35]}
        tall={[935, 880, 0.95]}
        front
      />
      <Sprite
        name='pine-tall'
        at={[70, 940, 1.7]}
        tall={null}
        front
      />
    </Hill>
  );
}

export function Journey() {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className='journey'
    >
      <Walker road={ref} />
      <About />
      <Projects />
      <Tools />
      <Contact />
    </div>
  );
}
