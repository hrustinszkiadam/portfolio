import { useEffect, useSyncExternalStore } from 'react';

export type Theme = 'day' | 'night';

export const THEME_COLOURS: Record<Theme, string> = {
  day: '#4b8ce6',
  night: '#0b1838',
};

/**
 * Runs in <head> before first paint: a stored choice wins, otherwise the
 * system preference picks day or night. Keeps the page from flashing.
 */
export const THEME_SCRIPT = `(function(){var d=document.documentElement,t;try{t=localStorage.getItem('theme')}catch(e){}if(t!=='day'&&t!=='night')t=matchMedia('(prefers-color-scheme: dark)').matches?'night':'day';d.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=t==='night'?'${THEME_COLOURS.night}':'${THEME_COLOURS.day}'})()`;

function apply(theme: Theme, remember: boolean) {
  const root = document.documentElement;
  const commit = () => {
    root.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLOURS[theme]);
  };
  if (remember) {
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
  }
  if (
    'startViewTransition' in document &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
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

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, current, () => null);

  /* follow the system until the visitor picks a side */
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const follow = (e: MediaQueryListEvent) => {
      try {
        if (localStorage.getItem('theme')) return;
      } catch {
        /* storage blocked: keep following */
      }
      apply(e.matches ? 'night' : 'day', false);
    };
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, []);

  const toggle = () => apply(current() === 'night' ? 'day' : 'night', true);

  const label =
    theme === null
      ? 'Switch between day and night'
      : theme === 'night'
        ? 'Switch to day'
        : 'Switch to night';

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
