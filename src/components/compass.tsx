import { SECTIONS } from '../content';
import { ThemeToggle } from './theme';

/* the progress road, one bend per stretch between stops */
const ROAD = 'M0 6Q12.5 1 25 6T50 6T75 6T100 6';

/** The bar that stays with you on the road: where you are, and where to go. */
export function Compass({ stop }: { stop: number }) {
  return (
    <div className='compass'>
      <a
        href='#main'
        className='compass-home font-serif'
        aria-label='Adam Hrustinszki, back to the top'
      >
        <span aria-hidden>AH</span>
        <span
          className='compass-name'
          aria-hidden
          translate='no'
        >
          Adam Hrustinszki
        </span>
      </a>
      <nav aria-label='Sections'>
        {SECTIONS.map(({ id, label }, i) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={stop === i + 1 ? 'true' : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
      <ThemeToggle />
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
        <i />
      </div>
    </div>
  );
}
