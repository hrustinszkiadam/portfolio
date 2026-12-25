import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  ABOUT,
  AT_WORK,
  CONTACT_INTRO,
  CONTACT_LINKS,
  EDUCATION,
  EMAIL,
  GITHUB,
  LANGUAGES,
  NO_PROJECTS,
  RECORD,
  SECTIONS,
  TOOL_GROUPS,
} from '../content';
import type { Project } from '../db/projects';
import meshes from '../world/models.json';
import { PLACES } from '../world/layout';
import { headingAt } from '../world/route';
import { Compass } from './compass';
import { Emblem } from './emblem';
import { NearTree } from './near-tree';
import { Peek } from './peek';
import { useWalk } from './use-walk';

/*
 * The road below the landscape: a stage that stays on screen with the world on
 * it (or a flat painted backdrop without WebGL2), and four sections of plain
 * text that scroll over it.
 */

function Stop({ index, children }: { index: number; children: ReactNode }) {
  const { id } = SECTIONS[index];
  return (
    <section
      id={id}
      className='stop'
      aria-labelledby={`${id}-title`}
    >
      <div className='stop-body'>{children}</div>
    </section>
  );
}

function Heading({ index }: { index: number }) {
  const { id, title, place } = SECTIONS[index];
  return (
    <header>
      <p className='place'>
        <Emblem place={id} />
        {place}
      </p>
      <h2 id={`${id}-title`}>{title}</h2>
    </header>
  );
}

function Out({
  href,
  primary,
  label,
  children,
}: {
  href: string;
  primary?: boolean;
  label?: string;
  children: ReactNode;
}) {
  return (
    <a
      className={primary ? 'action primary' : 'action'}
      href={href}
      target='_blank'
      rel='noopener'
      aria-label={label}
    >
      {children}
      <span aria-hidden>↗</span>
    </a>
  );
}

function ProjectPage({ project, first }: { project: Project; first: boolean }) {
  const { title, summary, detail, tech, liveUrl, sourceUrl } = project;
  return (
    <article className='page project'>
      <div className='sheet'>
        {first && <Heading index={1} />}
        <h3>{title}</h3>
        <p>{summary}</p>
        {(liveUrl || sourceUrl) && (
          <div className='actions'>
            {liveUrl && (
              <Out
                href={liveUrl}
                label={`Live: ${title}`}
                primary
              >
                Live
              </Out>
            )}
            {sourceUrl && (
              <Out
                href={sourceUrl}
                label={`Source of ${title}`}
              >
                Source
              </Out>
            )}
          </div>
        )}
      </div>
      {(detail || tech.length > 0) && (
        <div className='sheet'>
          {detail && <p className='build'>{detail}</p>}
          {tech.length > 0 && (
            <ul
              className='chips'
              aria-label={`${title} is built with`}
              translate='no'
            >
              {tech.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}

function About() {
  return (
    <div className='page about'>
      <div className='sheet'>
        <Heading index={0} />
        <p>{ABOUT[0]}</p>
        <p>{ABOUT[1]}</p>
        <div className='actions'>
          <a
            className='action primary'
            href='#projects'
          >
            See the projects
            <span aria-hidden>↓</span>
          </a>
          <Out href={GITHUB}>GitHub</Out>
        </div>
      </div>
      <div className='sheet'>
        <ol className='record'>
          {RECORD.map(({ date, when, title, note }) => (
            <li key={date}>
              <time dateTime={date}>{when}</time>
              <b>{title}</b>
              <span>{note}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className='sheet'>
        <dl className='facts'>
          <div>
            <dt>Education</dt>
            <dd>{EDUCATION}</dd>
          </div>
          <div>
            <dt>Languages</dt>
            <dd>
              {LANGUAGES.map(({ name, level }) => `${name} (${level})`).join(
                ', ',
              )}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

/** The tools, each marked with the numbers of the projects that list it. */
function Tools({ projects }: { projects: Project[] }) {
  const listed = projects.map(({ tech }) =>
    tech.map((name) => name.toLowerCase()),
  );
  const usedIn = (tool: string) =>
    projects.flatMap(({ title }, i) =>
      listed[i].includes(tool.toLowerCase()) ? [{ number: i + 1, title }] : [],
    );
  const shown = new Set(
    TOOL_GROUPS.flatMap(({ tools }) => tools)
      .flatMap(usedIn)
      .map(({ number }) => number),
  );
  const group = ({ name, tools }: (typeof TOOL_GROUPS)[number]) => (
    <div
      key={name}
      className='tool-group'
    >
      <h3>{name}</h3>
      <ul translate='no'>
        {tools.map((tool) => (
          <li key={tool}>
            {tool}
            {AT_WORK.has(tool) && (
              <i className='at-work'>
                <span className='sr-only'>, used at work</span>
              </i>
            )}
            {usedIn(tool).map(({ number, title }) => (
              <b
                key={number}
                className='mark'
              >
                <span aria-hidden>{number}</span>
                <span className='sr-only'>, used in {title}</span>
              </b>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <>
      <div className='sheet'>
        <Heading index={2} />
        <p className='key'>
          {shown.size > 0 && 'Used in'}
          {projects.map(
            ({ id, title }, i) =>
              shown.has(i + 1) && (
                <span key={id}>
                  <b className='mark'>{i + 1}</b> {title}
                </span>
              ),
          )}
          <span>
            <i
              className='at-work'
              aria-hidden
            />{' '}
            Used at work
          </span>
        </p>
        {TOOL_GROUPS.slice(0, 2).map(group)}
      </div>
      <div className='sheet'>{TOOL_GROUPS.slice(2).map(group)}</div>
    </>
  );
}

/* the signpost's boards as CSS places them: metres from the pin, and tilt */
const POST = PLACES.find(({ model }) => model === 'signpost')!;
const TURN = headingAt(POST.d) + ((POST.turn ?? 0) * Math.PI) / 180;
const BOARDS = meshes.models.signpost.anchors.boards.map(
  ({ at: [x, y, z], tilt }) =>
    ({
      '--x': x * Math.cos(TURN) - z * Math.sin(TURN),
      /* the pin stands 2.2 m up the post */
      '--y': 2.2 - y,
      rotate: `${tilt}deg`,
    }) as CSSProperties,
);

const HAS_CHEST = 'chest' in meshes.models;

export function Journey({ projects }: { projects: Project[] }) {
  const root = useRef<HTMLDivElement>(null);
  const peekButton = useRef<HTMLButtonElement>(null);
  const { world, painted, stop, redraw } = useWalk(root);
  const [peeking, setPeeking] = useState(false);
  const [chest, setChest] = useState(false);
  const [told, setTold] = useState(false);

  const close = useCallback(() => setPeeking(false), []);
  const wasPeeking = useRef(false);
  useEffect(() => {
    if (wasPeeking.current && !peeking)
      peekButton.current?.focus({ preventScroll: true });
    wasPeeking.current = peeking;
  }, [peeking]);
  if (peeking && (stop !== 3 || !painted)) setPeeking(false);
  /* a new world starts with the lid shut */
  if (chest && !painted) setChest(false);

  /* what it was is told once the lid is up */
  useEffect(() => {
    if (!chest) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setTold(true), still ? 0 : 800);
    return () => {
      clearTimeout(timer);
      setTold(false);
    };
  }, [chest]);

  const toggleChest = async () => {
    const { openChest } = await import('../world/models');
    openChest(!chest);
    setChest(!chest);
    redraw();
  };
  const cast = async () => {
    const [air, mage] = await Promise.all([
      import('../world/air'),
      import('../world/mage'),
    ]);
    air.castSpell();
    mage.castSpell();
    redraw();
  };
  const lid = chest ? 'Shut the lid' : 'Open the chest';

  return (
    <div
      ref={root}
      className='journey'
      data-peek={peeking || undefined}
    >
      <Compass stop={stop} />
      <div className='stage'>
        <div
          className='backdrop'
          aria-hidden
        >
          <b />
          <b />
          <i />
          <i />
          <i />
          <svg
            viewBox='0 0 100 100'
            preserveAspectRatio='none'
          >
            <path d='M49 0C48 14 56 24 54 40C52 58 32 70 30 100H70C66 74 66 56 63 40C60 24 51 12 52 0Z' />
            <path d='M49.4 0C48.6 14 57.2 24 55.4 40C53.6 58 35 70 33.5 100H66.5C63 74 63.5 56 61.2 40C58.6 24 50.6 12 51.6 0Z' />
          </svg>
        </div>
        <div
          className='view'
          aria-hidden
        />
        <nav
          className='pin signs'
          data-pin='signs'
          data-stop='1'
          aria-label='Signpost'
        >
          {SECTIONS.slice(1).map(({ id, label }, i) => (
            <a
              key={id}
              href={`#${id}`}
              style={BOARDS[i]}
            >
              {label}
            </a>
          ))}
        </nav>
        {HAS_CHEST && (
          /* a shortcut for the mouse; the button in the text is the real one */
          <div
            className='pin chest'
            data-pin='chest'
            data-stop='3'
            aria-hidden
          >
            <button
              type='button'
              tabIndex={-1}
              onClick={toggleChest}
            >
              {lid}
            </button>
          </div>
        )}
      </div>
      <NearTree />

      {/* the room under the last page is the walk down to the lake */}
      <div className='stops pb-[120svh]'>
        <Stop index={0}>
          <About />
        </Stop>

        <Stop index={1}>
          {projects.length === 0 && (
            <div className='page'>
              <div className='sheet'>
                <Heading index={1} />
                <p>{NO_PROJECTS}</p>
              </div>
            </div>
          )}
          {projects.map((project, i) => (
            <ProjectPage
              key={project.id}
              project={project}
              first={i === 0}
            />
          ))}
        </Stop>

        <Stop index={2}>
          <div className='page'>
            <Tools projects={projects} />
            <div
              className='sheet toys'
              data-idle={!painted || undefined}
            >
              <div className='actions'>
                <button
                  ref={peekButton}
                  type='button'
                  className='action'
                  onClick={() => setPeeking(true)}
                >
                  Look behind the paint
                </button>
                <button
                  type='button'
                  className='action cast'
                  onClick={cast}
                >
                  Cast a spell
                </button>
                {HAS_CHEST && (
                  <button
                    type='button'
                    className='action'
                    onClick={toggleChest}
                  >
                    {lid}
                  </button>
                )}
                <output>{told && 'It was a mimic.'}</output>
              </div>
            </div>
          </div>
        </Stop>

        <Stop index={3}>
          <div className='page'>
            <div className='sheet'>
              <Heading index={3} />
              <p>{CONTACT_INTRO}</p>
              <div className='actions'>
                <a
                  className='action primary email'
                  href={`mailto:${EMAIL}`}
                >
                  {EMAIL}
                </a>
              </div>
              <ul className='contact'>
                {CONTACT_LINKS.map(({ label, href, note }) => (
                  <li key={href}>
                    <a
                      href={href}
                      target='_blank'
                      rel='me noopener'
                    >
                      <span>{label}</span>
                      <small>{note}</small>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Stop>
      </div>
      <button
        type='button'
        className='cue onward'
        onClick={() => scrollTo({ top: document.documentElement.scrollHeight })}
      >
        The road goes on
        <span aria-hidden>↓</span>
      </button>
      {peeking && (
        <Peek
          world={world}
          onClose={close}
        />
      )}
    </div>
  );
}
