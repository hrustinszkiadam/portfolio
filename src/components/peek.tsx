import { useEffect, useState, type CSSProperties, type RefObject } from 'react';
import { RENDERER_SOURCE } from '../content';
import { m } from '../paraglide/messages';
import type { World } from '../world/world';

/* half the thumb of the range input, which its center never passes */
const EDGE = 22;

/** A divider that takes the paint off the world, with what the frame cost. */
export function Peek({
  world,
  onClose,
}: {
  world: RefObject<World | null>;
  onClose: () => void;
}) {
  const [share, setShare] = useState(0.5);
  const [stats, setStats] = useState<ReturnType<World['stats']>>();

  useEffect(() => {
    const made = world.current;
    const cut = () =>
      made?.peek((EDGE + share * (innerWidth - 2 * EDGE)) / innerWidth);
    cut();
    addEventListener('resize', cut);
    return () => {
      removeEventListener('resize', cut);
      made?.peek(0);
    };
  }, [world, share]);

  useEffect(() => {
    const read = () => setStats(world.current?.stats());
    const every = setInterval(read, 500);
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', escape);
    return () => {
      clearInterval(every);
      removeEventListener('keydown', escape);
    };
  }, [world, onClose]);

  return (
    <section
      className='peek'
      aria-label={m.peek_title()}
    >
      <div
        className='peek-line'
        style={{ '--share': share } as CSSProperties}
        aria-hidden
      >
        <i />
      </div>
      <input
        type='range'
        min={0}
        max={1000}
        value={Math.round(share * 1000)}
        onChange={(e) => setShare(Number(e.target.value) / 1000)}
        aria-label={m.peek_divider()}
        aria-valuetext={m.peek_share({ percent: Math.round(share * 100) })}
        ref={(input) => input?.focus({ preventScroll: true })}
      />
      <div className='peek-card'>
        <p>{m.peek_help()}</p>
        {stats && (
          <dl>
            <div>
              <dt>{m.draw_calls()}</dt>
              <dd>{stats.calls}</dd>
            </div>
            <div>
              <dt>{m.triangles()}</dt>
              <dd>
                {m.thousands({ count: Math.round(stats.triangles / 1000) })}
              </dd>
            </div>
            <div>
              <dt>{m.cpu_per_frame()}</dt>
              <dd>{stats.ms.toFixed(1)} ms</dd>
            </div>
          </dl>
        )}
        <p>
          {m.made_with()}{' '}
          <a
            href={RENDERER_SOURCE}
            target='_blank'
            rel='noopener'
          >
            {m.view_the_code()}
          </a>
        </p>
        <button
          type='button'
          className='action'
          onClick={onClose}
        >
          {m.close()}
        </button>
      </div>
    </section>
  );
}
