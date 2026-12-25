import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';
import { m } from '../paraglide/messages';
import {
  assertIsLocale,
  getLocale,
  overwriteGetLocale,
  setLocale,
  type Locale,
} from '../paraglide/runtime';

/*
 * The server picks the language (server.ts) and writes it on <html lang>. The
 * browser goes by that and not by its own list of languages, which can differ
 * from the header it sent and would break hydration. Paraglide's own switch
 * reloads the page; this one keeps it, so the world need not be built again.
 */

let shown: Locale;

export function adoptServerLocale() {
  shown = assertIsLocale(document.documentElement.lang);
  overwriteGetLocale(() => shown);
}

const TEXTS =
  '.hero-text > *, .cue, .compass-home, .compass nav a, .signs a, .chest button, .sheet > *, .peek-card > *, .privacy main > *';

/** Moves the texts on screen out or in; the rest can change unseen. */
function pulse(way: 'out' | 'in') {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = still ? {} : { scale: 0.96 };
  const seen = [...document.querySelectorAll(TEXTS)].filter((text) => {
    const { top, bottom } = text.getBoundingClientRect();
    return bottom > 0 && top < innerHeight;
  });
  return seen.map((text) =>
    way === 'out'
      ? text.animate(
          { opacity: 0, ...small },
          { duration: 180, easing: 'ease-in', fill: 'forwards' },
        )
      : text.animate(
          [
            { opacity: 0, ...small, offset: 0 },
            ...(still ? [] : [{ scale: 1.02, offset: 0.55 }]),
          ],
          { duration: 420, easing: 'ease-out' },
        ),
  );
}

let leaving: Animation[] = [];

/** Brings the texts back once those of the new language are on the page. */
export function useLanguagePulse(locale: Locale) {
  const last = useRef(locale);
  useLayoutEffect(() => {
    if (last.current === locale) return;
    last.current = locale;
    pulse('in');
    for (const animation of leaving) animation.cancel();
    leaving = [];
  }, [locale]);
}

export function LanguageToggle() {
  const router = useRouter();
  const next = getLocale() === 'en' ? 'hu' : 'en';
  const label = m.switch_language({}, { locale: next });

  const toggle = async () => {
    if (leaving.length) return;
    leaving = pulse('out');
    await Promise.all(leaving.map(({ finished }) => finished));
    /* only remembers the choice: `shown` is what the page goes by */
    setLocale(next, { reload: false });
    shown = next;
    await router.load();
  };

  return (
    <button
      type='button'
      onClick={toggle}
      aria-label={label}
      title={label}
      lang={next}
      className='theme-toggle language-toggle'
    >
      {/* like the theme's icon, it shows where the button takes you */}
      <span aria-hidden>{next.toUpperCase()}</span>
    </button>
  );
}
