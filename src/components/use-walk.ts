import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { isSoftware, rendererName } from '../world/quality';
import type { World } from '../world/world';
import type { AnchorName } from '../world/layout';

/*
 * Ties the page to the world behind it: native scroll decides how far he has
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

function along(knots: [from: number, to: number][], n: number) {
  const next = knots.findIndex(([s]) => s >= n);
  if (next < 0) return knots[knots.length - 1][1];
  if (next === 0) return knots[0][1];
  const [s0, a0] = knots[next - 1];
  const [s1, a1] = knots[next];
  return a0 + ((n - s0) / (s1 - s0)) * (a1 - a0);
}

const smooth = (from: number, to: number, n: number) => {
  const t = clamp((n - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

function drawsInSoftware() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const name = rendererName(gl);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return isSoftware(name);
}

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
    const find = (selector: string, within: HTMLElement = root) =>
      within.querySelector<HTMLElement>(selector)!;
    const stage = find('.stage');
    const view = find('.view');
    const near = find('.near');
    const tree = find('.near-tree');
    const compass = find('.compass');
    const walked = find('.walked');
    const stops = find('.stops');
    const onward = find('.onward');
    const bodies = [...root.querySelectorAll<HTMLElement>('.stop-body')];
    /* what on the first screen gets out of the way of the step */
    const chrome = [
      ...top.querySelectorAll<HTMLElement>(
        ':scope > header, :scope > div:not(.scenery), .cue',
      ),
    ];
    /* the painting's sheets, the nearer the faster as the camera turns; on touch
       screens they are one, see styles.css */
    const sheets = matchMedia('(pointer: coarse)').matches
      ? [{ element: find('.scenery', top), speed: 0.3 }]
      : [...top.querySelectorAll<HTMLElement>('.layer')].map((element) => ({
          element,
          speed:
            0.12 + (0.3 * Number(element.style.getPropertyValue('--d'))) / 40,
        }));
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
    let uncovered = 1;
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
      const portrait = innerHeight >= innerWidth;
      /* how far above the bottom edge a sheet rests, safe area included */
      const foot = parseFloat(getComputedStyle(stops).scrollMarginBottom);
      /* he stays where he is until the camera has come round to him */
      knots = [
        [0, 0],
        [start + stepOver, 0],
      ];
      const hold = innerHeight * HOLD;
      const knot = (scroll: number, to: number) =>
        knots.push([clamp(scroll, knots.at(-1)![0], end), to]);
      bodies.forEach((body, i) => {
        /* upright screens read one sheet at a time, from the bottom up; wide
           ones read the whole page, or one project at a time */
        const cards = portrait
          ? [...body.querySelectorAll('.sheet')]
          : i === 1
            ? [...body.children]
            : [body];
        /* the last sheet rests above the button that leads on */
        const room =
          portrait && i === bodies.length - 1 ? onward.offsetHeight + 12 : 0;
        const offsetOf = (card: Element) =>
          Math.max(
            under,
            portrait
              ? innerHeight - card.clientHeight - foot - room
              : (innerHeight - card.clientHeight) / 2,
          );
        /* he creeps on from card to card, but not away from the chest */
        const creep = i === 2 ? 0 : Math.min(0.06, 0.2 / (cards.length - 1));
        body.parentElement!.style.scrollMarginTop = `${offsetOf(cards[0])}px`;
        cards.forEach((card, j) => {
          const read = topOf(card) - offsetOf(card);
          /* he holds until the sheet is on its way out */
          const last = portrait
            ? read + innerHeight * 0.2
            : Math.max(
                read,
                topOf(card) + card.clientHeight - innerHeight + 16,
              );
          const to = i + 1 + (j && j * creep);
          knot(read - hold, to);
          knot(last + hold, to);
        });
      });
      /* what is left of the page walks him down to the lake */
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
      uncovered = passing ? clamp(line / wide, 0, 1) : Number(p > MEET);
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
      world.current?.turn(turned, uncovered);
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

    /* a click on the map walks him there. It is for pointers only: the links
       above it lead the keyboard to the same places */
    const travel = ({ clientX }: MouseEvent) => {
      const { left, width } = walked.getBoundingClientRect();
      const to = clamp((clientX - left) / width, 0, 1) * 5;
      const place = Math.round(to);
      const section = bodies[place - 1]?.parentElement;
      if (section && Math.abs(to - place) < 0.15) section.scrollIntoView();
      else {
        /* from the end of the turn on, or 0 would lead back to the painting */
        const road = knots.slice(1).map(([s, a]): [number, number] => [a, s]);
        scrollTo({ top: Math.ceil(along(road, to)) });
      }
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
        made.turn(turned, uncovered);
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
    /* ahead of the first scroll, but not where the processor would do the drawing:
       there it would freeze the first screen */
    const later = window.setTimeout(() => {
      if (!drawsInSoftware()) load();
    }, 1500);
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
    walked.addEventListener('click', travel);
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
      walked.removeEventListener('click', travel);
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
