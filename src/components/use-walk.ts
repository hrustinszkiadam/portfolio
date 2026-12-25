import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { World } from '../world/world';
import type { AnchorName } from '../world/layout';

/*
 * Ties the page to the world behind it: native scroll decides how far she has
 * walked, `at` being a whole number where a section is in its reading position.
 * The world is loaded late, so it never holds up the first paint.
 */

/* how much of a screen's height the turn from the first screen takes */
const STEP = 1.3;
/* the shares of it at which the line between the two pictures, with the near
   tree on it, comes in on the left and is gone on the right */
const MEET = 0.03;
const PART = 0.66;
const HOLD = 0.12;

const clamp = (n: number, low: number, high: number) =>
  Math.min(Math.max(n, low), high);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function along(knots: [scroll: number, at: number][], scroll: number) {
  const next = knots.findIndex(([s]) => s >= scroll);
  if (next < 0) return knots[knots.length - 1][1];
  if (next === 0) return knots[0][1];
  const [s0, a0] = knots[next - 1];
  const [s1, a1] = knots[next];
  return a0 + ((scroll - s0) / (s1 - s0)) * (a1 - a0);
}

const smooth = (from: number, to: number, n: number) => {
  const t = clamp((n - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

const topOf = (element: Element) =>
  element.getBoundingClientRect().top + scrollY;

export function useWalk(journey: RefObject<HTMLDivElement | null>) {
  const world = useRef<World | null>(null);
  const [painted, setPainted] = useState(false);
  const [stop, setStop] = useState(0);
  const redraw = useCallback(() => world.current?.wake(), []);

  useEffect(() => {
    const root = journey.current!;
    const top = document.querySelector<HTMLElement>('.hero')!;
    const find = (selector: string) =>
      root.querySelector<HTMLElement>(selector)!;
    const stage = find('.stage');
    const view = find('.view');
    const near = find('.near');
    const tree = find('.near-tree');
    const compass = find('.compass');
    const walked = find('.walked');
    const bodies = [...root.querySelectorAll<HTMLElement>('.stop-body')];
    /* what on the first screen gets out of the way of the step */
    const chrome = [
      ...top.querySelectorAll<HTMLElement>(
        ':scope > header, :scope > div:not(.scenery), .cue',
      ),
    ];
    /* the painting's sheets, the nearer the faster as the camera turns */
    const sheets = [...top.querySelectorAll<HTMLElement>('.layer')].map(
      (element) => ({
        element,
        speed:
          0.12 + (0.3 * Number(element.style.getPropertyValue('--d'))) / 40,
      }),
    );
    const pins = [...root.querySelectorAll<HTMLElement>('[data-pin]')];
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const html = document.documentElement;
    const dark = () => html.dataset.theme === 'night';

    let knots: [number, number][] = [[0, 0]];
    let start = 0;
    let stepOver = 1;
    let wide = 0;
    let treeWide = 0;
    let turned = 0;
    let at = 0;
    let shown = false;
    let stood = 0;
    let dip = 0;
    let frame = 0;
    let gone = false;
    let asked = false;
    /* the world on the page, also while its context is lost */
    let live: World | null = null;
    let events = new AbortController();

    const measure = () => {
      const screen =
        -parseFloat(getComputedStyle(root).marginTop) || innerHeight;
      top.style.setProperty(
        '--hero-top',
        `${Math.min(0, screen - top.offsetHeight)}px`,
      );
      start = Math.max(0, root.getBoundingClientRect().top + scrollY);
      stepOver = screen * STEP;
      wide = stage.clientWidth;
      treeWide = tree.clientWidth;
      const under = compass.offsetHeight + 12;
      const end = html.scrollHeight - innerHeight;
      const portrait = innerHeight > innerWidth;
      /* she stays where she is until the camera has come round to her */
      knots = [
        [0, 0],
        [start + stepOver, 0],
      ];
      const hold = innerHeight * HOLD;
      const offsetOf = (card: Element) =>
        portrait
          ? under
          : Math.max(under, (innerHeight - card.clientHeight) / 2);
      const knot = (scroll: number, to: number) =>
        knots.push([clamp(scroll, knots.at(-1)![0], end), to]);
      bodies.forEach((body, i) => {
        /* the projects stop has a card each, and the walk creeps past them */
        const cards = [...body.children];
        const first = i === 1 ? cards[0] : body;
        const final = i === 1 ? cards.at(-1)! : body;
        const creep = i === 1 ? Math.min(0.06 * (cards.length - 1), 0.25) : 0;
        body.parentElement!.style.scrollMarginTop = `${offsetOf(first)}px`;
        const read = topOf(first) - offsetOf(first);
        const readLast = topOf(final) - offsetOf(final);
        /* on upright screens she holds until the page has moved up off the
           picture */
        const bottom = topOf(final) + final.clientHeight;
        const last = Math.max(
          readLast,
          bottom - (portrait ? innerHeight * 0.4 : innerHeight - 16),
        );
        knot(read - hold, i + 1);
        if (creep) {
          knot(read + hold, i + 1);
          knot(readLast - hold, i + 1 + creep);
        }
        knot(last + hold, i + 1 + creep);
      });
      /* what is left of the page walks her down to the lake */
      knot(end, 5);
    };

    const walk = () => {
      const made = world.current;
      if (!made) return;
      made.run(shown && !document.hidden);
      if (!still) return made.goTo(at);
      /* reduced motion: dip to the backdrop and stand at the next stop */
      const next = Math.round(at);
      if (next === stood) return;
      stood = next;
      clearTimeout(dip);
      view.dataset.dip = '';
      dip = window.setTimeout(() => {
        made.goTo(stood, true);
        delete view.dataset.dip;
      }, 180);
    };

    /* the road's picture follows the painting across the screen as if both were
       one; every sheet moves less than the line, so its own edge stays covered */
    const pan = (p: number) => {
      const passing = p > MEET && p < PART;
      near.style.visibility = passing ? 'visible' : '';
      const share = clamp((p - MEET) / (PART - MEET), 0, 1);
      const line = lerp(-treeWide / 2, wide + treeWide / 2, share);
      stage.style.clipPath = passing
        ? `inset(0 ${wide - clamp(line, 0, wide)}px 0 0)`
        : '';
      if (passing)
        tree.style.transform = `translate3d(${line - treeWide / 2}px, 0, 0)`;
      for (const { element, speed } of sheets)
        element.style.translate = line > 0 ? `${line * speed}px 0` : '';
    };

    /* p from 0 to 1 turns the visitor from the first screen round to the road */
    const step = (p: number) => {
      /* reduced motion: the two still pictures simply cross over */
      const seen = p >= (still ? 0.5 : PART);
      const faded = still ? 1 : 1 - smooth(0, 0.16, p);
      for (const element of chrome) {
        element.style.opacity = String(faded);
        /* faded out, it must not take clicks or focus either */
        element.style.visibility = faded === 0 ? 'hidden' : '';
      }
      stage.style.opacity = p > (still ? 0.5 : MEET) ? '1' : '0';
      if (!still) {
        pan(p);
        /* once covered the hero is moved off screen, so its sky stops */
        top.style.transform = seen ? 'translateY(-300vh)' : '';
      }
      top.style.visibility = seen ? 'hidden' : '';
      root.toggleAttribute('data-bar', seen);
      root.toggleAttribute('data-arrived', p === 1);
      turned = still ? 1 : p;
      world.current?.turn(turned);
      /* running before it is uncovered, so a frame is ready */
      shown = p > 0;
    };

    const update = () => {
      frame = 0;
      step(clamp((scrollY - start) / stepOver, 0, 1));
      at = along(knots, scrollY);
      walked.style.setProperty('--share', String(at / 5));
      /* the shore is still the last section's */
      root.toggleAttribute('data-onward', Math.abs(at - 4) < 0.15);
      setStop(at < 0.5 ? 0 : Math.min(Math.round(at), 4));
      walk();
    };
    const soon = () => {
      frame ||= requestAnimationFrame(update);
    };

    const paint = async () => {
      const canvas = document.createElement('canvas');
      view.replaceChildren(canvas);
      try {
        const { createWorld } = await import('../world/world');
        const made = await createWorld(canvas, { still });
        if (gone) return made.dispose();
        live = made;
        events = new AbortController();
        const { signal } = events;
        canvas.addEventListener(
          'webglcontextlost',
          (event) => {
            event.preventDefault();
            made.run(false);
            world.current = null;
            delete root.dataset.painted;
            setPainted(false);
          },
          { signal },
        );
        canvas.addEventListener(
          'webglcontextrestored',
          () => {
            /* disposing loses the context again, so stop listening first */
            events.abort();
            made.dispose();
            live = null;
            void paint();
          },
          { signal },
        );
        stood = Math.round(at);
        made.setDark(dark(), true);
        made.turn(turned);
        made.goTo(still ? stood : at, true);
        made.onFrame((f) => {
          root.dataset.painted = '';
          for (const pin of pins) {
            const { x, y, scale, seen } = made.place(
              pin.dataset.pin as AnchorName,
            );
            const on = seen && Math.abs(f.at - Number(pin.dataset.stop)) < 0.3;
            /* boards too far off to carry lettering get none */
            const readable = pin.dataset.pin !== 'signs' || 0.2 * scale >= 13;
            pin.toggleAttribute('data-on', on && readable);
            if (!on || !readable) continue;
            const button = pin.querySelector('button');
            const half = button ? button.offsetWidth / 2 + 8 : 0;
            /* whole pixels, so the breathing camera leaves a button steady */
            const left = button ? clamp(x, half, innerWidth - half) : x;
            pin.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(y)}px, 0)`;
            pin.style.setProperty('--m', `${Math.round(scale)}px`);
          }
        });
        world.current = made;
        setPainted(true);
        walk();
      } catch (error) {
        /* the painted backdrop stands in for the world */
        console.error(error);
        canvas.remove();
      }
    };
    const load = () => {
      if (asked) return;
      asked = true;
      void paint();
    };
    const later = window.setTimeout(load, 1500);
    const scrolled = () => {
      if (scrollY > 0) load();
      soon();
    };

    /* a cold load of /#contact scrolls before the sections know their places,
       so it is put right until the visitor takes over */
    const [entry] = performance.getEntriesByType('navigation');
    let named =
      (entry as PerformanceNavigationTiming | undefined)?.type === 'navigate'
        ? root.querySelector(
            `.stop[id="${CSS.escape(location.hash.slice(1))}"]`,
          )
        : null;
    const settle = () => named?.scrollIntoView({ behavior: 'instant' });
    const taken = () => {
      named = null;
    };
    const INPUTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    for (const type of INPUTS) addEventListener(type, taken, { passive: true });
    const settling = window.setTimeout(taken, 3000);

    const resized = new ResizeObserver(() => {
      measure();
      settle();
      soon();
    });
    resized.observe(root);
    resized.observe(top);
    const viewResized = new ResizeObserver(() => world.current?.resize());
    viewResized.observe(view);
    const themed = new MutationObserver(() =>
      world.current?.setDark(dark(), !shown),
    );
    themed.observe(html, { attributeFilter: ['data-theme'] });
    addEventListener('scroll', scrolled, { passive: true });
    addEventListener('resize', soon);
    document.addEventListener('visibilitychange', walk);
    measure();
    settle();
    void document.fonts.ready.then(() => {
      if (gone) return;
      measure();
      settle();
    });
    update();
    if (scrollY > 0) load();

    return () => {
      gone = true;
      clearTimeout(later);
      clearTimeout(settling);
      for (const type of INPUTS) removeEventListener(type, taken);
      clearTimeout(dip);
      cancelAnimationFrame(frame);
      resized.disconnect();
      viewResized.disconnect();
      themed.disconnect();
      removeEventListener('scroll', scrolled);
      removeEventListener('resize', soon);
      document.removeEventListener('visibilitychange', walk);
      top.style.transform = '';
      top.style.visibility = '';
      for (const element of chrome) {
        element.style.opacity = '';
        element.style.visibility = '';
      }
      for (const { element } of sheets) element.style.translate = '';
      events.abort();
      live?.dispose();
      world.current = null;
      view.replaceChildren();
    };
  }, [journey]);

  return { world, painted, stop, redraw };
}
