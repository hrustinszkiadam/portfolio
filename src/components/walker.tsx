import { useEffect, useRef, type RefObject } from 'react';
import { THEMES, H, walkerSheet } from './draw';
import { END, HILLS, roadAt, walk } from './road';

/* the walk sheet: must match HEADINGS, STEPS and CELL in blender/props.py */
const STEPS = 8;
/* walks this far per step, in units at full size */
const STRIDE = 7;
/* how far down the screen the mage keeps */
const EYE = 0.62;

/** The mage, who walks the road as the page scrolls. */
export function Walker({ road }: { road: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    const track = road.current;
    if (!el || !track) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lamps = [...track.querySelectorAll<HTMLElement>('[data-lamp]')].map(
      (lamp) => ({ lamp, at: Number(lamp.dataset.lamp) }),
    );
    let unit = 1;
    let top = 0;
    let at: number | null = null;
    let step = 0;
    let stepped = 0;
    let row = 0;
    let frame = 0;

    const target = () =>
      still
        ? END
        : Math.min((scrollY + innerHeight * EYE - top) / unit / H, END);

    const draw = (now: number) => {
      frame = 0;
      const goal = target();
      const from = at ?? goal;
      at = from + (goal - from) * 0.14;
      const moving = Math.abs(goal - at) * H > 0.6;
      if (!moving) at = goal;

      const { hill, front, x, y, width } = walk(at);
      const scale = 0.62 + width / 230;
      const dy = (at - from) * H;
      if (moving) {
        const travelled = Math.abs(dy) / (STRIDE * scale);
        step += Math.min(travelled, (now - stepped) / 45);
        const right = roadAt(hill, y + 30).x > roadAt(hill, y - 30).x;
        /* on the way back up she turns round */
        row = dy >= 0 ? (right ? 0 : 1) : right ? 3 : 2;
      } else {
        step = 0;
        row %= 2;
      }
      stepped = now;

      el.style.transform = `translate(calc(${(x - 800).toFixed(2)} * var(--u)), calc(${(hill * H + y).toFixed(2)} * var(--u))) scale(${scale.toFixed(3)})`;
      el.style.zIndex = String(hill * 10 + (front ? 3 : 0));
      el.style.visibility = at > 0 ? 'visible' : 'hidden';
      el.style.setProperty('--step', String(Math.floor(step) % STEPS));
      el.style.setProperty('--row', String(row));
      for (const { lamp, at: post } of lamps)
        lamp.classList.toggle('lit', at >= post);
      document.documentElement.toggleAttribute(
        'data-walking',
        !still && scrollY > innerHeight * 0.12,
      );
      if (moving) frame = requestAnimationFrame(draw);
    };
    const wake = () => {
      frame ||= requestAnimationFrame(draw);
    };
    const size = new ResizeObserver(() => {
      const box = track.getBoundingClientRect();
      unit = box.height / (HILLS.length * H);
      top = box.top + scrollY;
      wake();
    });
    size.observe(track);
    size.observe(document.body);
    addEventListener('scroll', wake, { passive: true });
    return () => {
      size.disconnect();
      removeEventListener('scroll', wake);
      cancelAnimationFrame(frame);
      document.documentElement.removeAttribute('data-walking');
    };
  }, [road]);

  return (
    <div
      ref={ref}
      className='walker'
      aria-hidden
    >
      {THEMES.map((theme) => (
        <i
          key={theme}
          className={`${theme}-only`}
          style={{ backgroundImage: `url(${walkerSheet(theme)})` }}
        />
      ))}
    </div>
  );
}
