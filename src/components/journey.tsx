import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { SECTION_IDS, SITE_SOURCE } from '../content';
import type { Content, Project, Section } from '../db/content';
import { m } from '../paraglide/messages';
import { getLocale } from '../paraglide/runtime';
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
 * it (or still pictures of it without WebGL2), and four sections of plain
 * text that scroll over it.
 */

function Stop({ index, children }: { index: number; children: ReactNode }) {
  const id = SECTION_IDS[index];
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

function Heading({ section: { id, title, place } }: { section: Section }) {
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

function ProjectPage({
  project,
  heading,
}: {
  project: Project;
  heading?: Section;
}) {
  const { title, summary, detail, tech, liveUrl, sourceUrl } = project;
  return (
    <article className='page project'>
      <div className='sheet'>
        {heading && <Heading section={heading} />}
        <h3>{title}</h3>
        <p>{summary}</p>
        {(liveUrl || sourceUrl) && (
          <div className='actions'>
            {liveUrl && (
              <Out
                href={liveUrl}
                label={`${m.try_it_live()}: ${title}`}
                primary
              >
                {m.try_it_live()}
              </Out>
            )}
            {sourceUrl && (
              <Out
                href={sourceUrl}
                label={`${m.view_the_code()}: ${title}`}
              >
                {m.view_the_code()}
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
              aria-label={m.built_with({ title })}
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

const month = (date: string) =>
  new Date(date).toLocaleDateString(getLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

function About({ content }: { content: Content }) {
  const { profile, sections, timeline, education, languages } = content;
  return (
    <div className='page about'>
      <div className='sheet'>
        <Heading section={sections[0]} />
        <p>{sections[0].intro}</p>
        <div className='actions'>
          <a
            className='action primary'
            href='#projects'
          >
            {m.see_my_projects()}
            <span aria-hidden>↓</span>
          </a>
          <Out href={profile.githubUrl}>GitHub</Out>
        </div>
      </div>
      <div className='sheet'>
        <ol className='record'>
          {timeline.map(({ id, date, ongoing, title, note }) => (
            <li key={id}>
              <time dateTime={date}>
                {ongoing ? m.since({ date: month(date) }) : month(date)}
              </time>
              <b>{title}</b>
              <span>{note}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className='sheet'>
        <dl className='facts'>
          <div>
            <dt>{m.education()}</dt>
            {education.map(({ id, entry }) => (
              <dd key={id}>{entry}</dd>
            ))}
          </div>
          <div>
            <dt>{m.languages()}</dt>
            <dd>
              {languages
                .map(({ name, level }) => `${name} (${level})`)
                .join(', ')}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function ToolGroup({
  name,
  tools,
}: Pick<Content['toolGroups'][number], 'name' | 'tools'>) {
  return (
    <div className='tool-group'>
      <h3>{name}</h3>
      <ul translate='no'>
        {tools.map((tool) => (
          <li key={tool.id}>
            {tool.name}
            {tool.atWork && (
              <i className='at-work'>
                <span className='sr-only'>, {m.used_at_work()}</span>
              </i>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tools({ content }: { content: Content }) {
  const { sections, toolGroups } = content;
  return (
    <>
      <div className='sheet'>
        <Heading section={sections[2]} />
        <p className='key'>
          <span>
            <i
              className='at-work'
              aria-hidden
            />{' '}
            {m.used_at_work()}
          </span>
        </p>
        {toolGroups.slice(0, 2).map((group) => (
          <ToolGroup
            key={group.id}
            name={group.name}
            tools={group.tools}
          />
        ))}
      </div>
      <div className='sheet'>
        {toolGroups.slice(2).map((group) => (
          <ToolGroup
            key={group.id}
            name={group.name}
            tools={group.tools}
          />
        ))}
      </div>
    </>
  );
}

/* the signpost's boards as CSS places them: meters from the pin, and tilt */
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

/* pictures of the world, for while it loads and where it cannot run;
   use-walk.ts keeps data-still on the stop reached */
function Backdrop() {
  const [near, setNear] = useState(false);
  /* none on the first screen, and a world already loaded gets a moment to
     paint first, so that nothing is fetched for it */
  useEffect(() => {
    let wait = 0;
    const onScroll = () => {
      if (scrollY > 0) wait ||= window.setTimeout(() => setNear(true), 200);
    };
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(wait);
      removeEventListener('scroll', onScroll);
    };
  }, []);
  return (
    <div
      className='backdrop'
      data-still='0'
      data-near={near || undefined}
      aria-hidden
    >
      {Array.from({ length: 6 }, (_, stop) => (
        <i key={stop} />
      ))}
    </div>
  );
}

const HAS_CHEST = 'chest' in meshes.models;

export function Journey({ content }: { content: Content }) {
  const { profile, sections, projects } = content;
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
  const lid = chest ? m.close_the_chest() : m.open_the_chest();

  return (
    <div
      ref={root}
      className='journey'
      data-peek={peeking || undefined}
    >
      <Compass
        stop={stop}
        sections={sections}
      />
      <div className='stage'>
        <div className='stage-inner'>
          <Backdrop />
          <div
            className='view'
            aria-hidden
          />
          <nav
            className='pin signs'
            data-pin='signs'
            data-stop='1'
            aria-label={m.signpost()}
          >
            {sections.slice(1).map(({ id, label }, i) => (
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
      </div>
      <NearTree />

      {/* the room under the last page is the walk down to the lake */}
      <div className='stops pb-[120svh]'>
        <Stop index={0}>
          <About content={content} />
        </Stop>

        <Stop index={1}>
          {projects.length === 0 && (
            <div className='page'>
              <div className='sheet'>
                <Heading section={sections[1]} />
                <p>{m.no_projects()}</p>
              </div>
            </div>
          )}
          {projects.map((project, i) => (
            <ProjectPage
              key={project.id}
              project={project}
              heading={i === 0 ? sections[1] : undefined}
            />
          ))}
        </Stop>

        <Stop index={2}>
          <div className='page'>
            <Tools content={content} />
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
                  {m.peek_at_the_3d()}
                </button>
                <button
                  type='button'
                  className='action cast'
                  onClick={cast}
                >
                  {m.cast_a_spell()}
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
                <output>{told && m.it_was_a_mimic()}</output>
              </div>
            </div>
          </div>
        </Stop>

        <Stop index={3}>
          <div className='page'>
            <div className='sheet'>
              <Heading section={sections[3]} />
              <p>{sections[3].intro}</p>
              <div className='actions'>
                <a
                  className='action primary email'
                  href={`mailto:${profile.email}`}
                >
                  {profile.email}
                </a>
              </div>
              <ul className='contact'>
                {[
                  { label: 'LinkedIn', href: profile.linkedinUrl },
                  { label: 'GitHub', href: profile.githubUrl },
                  { label: m.code_for_this_site(), href: SITE_SOURCE },
                ].map(({ label, href }) => (
                  <li key={href}>
                    <a
                      href={href}
                      target='_blank'
                      rel='me noopener'
                    >
                      <span>{label}</span>
                      <small>{href.replace(/^https:\/\/(www\.)?/, '')}</small>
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
        {m.road_goes_on()}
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
