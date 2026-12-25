import type { Section } from '../db/content';
import { Emblem } from './emblem';
import { m } from '../paraglide/messages';
import { LanguageToggle } from './language';
import { ThemeToggle } from './theme';

/* the progress road, one bend per stretch between stops */
const ROAD = 'M0 6Q12.5 1 25 6T50 6T75 6T100 6';

/** The bar that stays with you on the road: where you are, and where to go. */
export function Compass({
  stop,
  sections,
}: {
  stop: number;
  sections: Section[];
}) {
  return (
    <div className='compass'>
      <a
        href='#main'
        className='compass-home font-serif'
        aria-label={m.back_to_top({ name: m.name() })}
      >
        <span aria-hidden>{m.initials()}</span>
        <span
          className='compass-name'
          aria-hidden
          translate='no'
        >
          {m.name()}
        </span>
      </a>
      <nav aria-label={m.sections()}>
        {sections.map(({ id, label }, i) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={stop === i + 1 ? 'true' : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
      <div className='toggles'>
        <LanguageToggle />
        <ThemeToggle />
      </div>
      <div
        className='walked'
        aria-hidden
      >
        <svg
          viewBox='0 0 100 12'
          preserveAspectRatio='none'
        >
          <path d={ROAD} />
        </svg>
        {sections.map(({ id }, i) => (
          <b
            key={id}
            className='waypoint'
            style={{ left: `${(i + 1) * 20}%` }}
            data-reached={stop > i || undefined}
          >
            <Emblem place={id} />
          </b>
        ))}
        <i />
      </div>
    </div>
  );
}
