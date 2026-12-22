import { useEffect, type RefObject } from 'react';

/** Marks an element `resting` while it is off screen, which pauses its animations. */
export function useRest(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seen = new IntersectionObserver(([entry]) =>
      el.classList.toggle('resting', !entry.isIntersecting),
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [ref]);
}
