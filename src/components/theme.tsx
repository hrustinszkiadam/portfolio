import { useEffect, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages';

export type Theme = 'day' | 'night';

export const THEME_COLORS: Record<Theme, string> = {
  day: '#3f7fd6',
  night: '#0b1838',
};

/* it is day from the first of these hours to the second, by the visitor's clock */
const DAY = [7, 19];

/* seconds; /privacy says so too */
const HALF_YEAR = 60 * 60 * 24 * 180;

/** Runs in <head> before first paint, so the page never flashes the wrong theme. */
export const THEME_SCRIPT = `(function(){var h=new Date().getHours(),c=/(?:^|; )theme=(day|night)/.exec(document.cookie),t=c?c[1]:h>=${DAY[0]}&&h<${DAY[1]}?'day':'night';document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=t==='night'?'${THEME_COLORS.night}':'${THEME_COLORS.day}'})()`;

const byClock = (): Theme => {
  const hour = new Date().getHours();
  return hour >= DAY[0] && hour < DAY[1] ? 'day' : 'night';
};

function apply(theme: Theme) {
  const root = document.documentElement;
  const commit = () => {
    root.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLORS[theme]);
  };
  /* a crossfade is not motion, so reduced motion keeps it */
  if ('startViewTransition' in document) {
    document.startViewTransition(commit);
  } else {
    commit();
  }
}

/* the <html data-theme> attribute is the single source of truth */
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  return () => observer.disconnect();
}
const current = (): Theme =>
  document.documentElement.dataset.theme === 'night' ? 'night' : 'day';

/** Turns day into night on time while the page is open, unless a theme was chosen. */
export function useThemeClock() {
  useEffect(() => {
    const every = setInterval(() => {
      const chosen = /(?:^|; )theme=/.test(document.cookie);
      if (!chosen && current() !== byClock()) apply(byClock());
    }, 60_000);
    return () => clearInterval(every);
  }, []);
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, current, () => null);

  const toggle = () => {
    const chosen = current() === 'night' ? 'day' : 'night';
    document.cookie = `theme=${chosen}; path=/; max-age=${HALF_YEAR}; samesite=lax`;
    apply(chosen);
  };

  const label =
    theme === null
      ? m.switch_theme()
      : theme === 'night'
        ? m.switch_to_day()
        : m.switch_to_night();

  return (
    <button
      type='button'
      onClick={toggle}
      aria-label={label}
      title={label}
      className='theme-toggle'
    >
      {/* the icon shows where the button takes you */}
      <svg
        className='icon-moon'
        viewBox='0 0 24 24'
        aria-hidden
      >
        <path
          d='M20 14.6A8.5 8.5 0 0 1 9.4 4a8.5 8.5 0 1 0 10.6 10.6Z'
          fill='currentColor'
        />
        <path
          d='M17 3.5l.6 1.5 1.5.6-1.5.6L17 7.7l-.6-1.5-1.5-.6 1.5-.6Z'
          fill='currentColor'
        />
      </svg>
      <svg
        className='icon-sun'
        viewBox='0 0 24 24'
        aria-hidden
      >
        <circle
          cx='12'
          cy='12'
          r='4.5'
          fill='currentColor'
        />
        <g
          stroke='currentColor'
          strokeWidth='2'
          strokeLinecap='round'
        >
          <path d='M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4' />
        </g>
      </svg>
    </button>
  );
}
