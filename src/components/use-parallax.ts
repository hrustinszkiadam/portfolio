import { useEffect, type RefObject } from 'react';

/**
 * Eases the pointer position into --px / --py (-1…1) on the scenery's
 * layers inside the element, so each shifts by its depth. Off for touch and
 * reduced motion. The properties are registered as not inherited and set on
 * the layers alone: set on the page, every element under it would restyle
 * on each frame of pointer movement (thousands of them, in the painting).
 */
export function useParallax(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (
      !el ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !matchMedia('(pointer: fine)').matches
    )
      return;

    const layers = [...el.querySelectorAll<HTMLElement>('.layer')];
    let tx = 0;
    let ty = 0;
    let x = 0;
    let y = 0;
    let frame = 0;

    const tick = () => {
      x += (tx - x) * 0.05;
      y += (ty - y) * 0.05;
      const px = x.toFixed(4);
      const py = y.toFixed(4);
      for (const layer of layers) {
        layer.style.setProperty('--px', px);
        layer.style.setProperty('--py', py);
      }
      frame =
        Math.abs(tx - x) + Math.abs(ty - y) > 0.001
          ? requestAnimationFrame(tick)
          : 0;
    };
    const move = (e: PointerEvent) => {
      tx = (e.clientX / innerWidth) * 2 - 1;
      ty = (e.clientY / innerHeight) * 2 - 1;
      if (!frame) frame = requestAnimationFrame(tick);
    };

    addEventListener('pointermove', move, { passive: true });
    return () => {
      removeEventListener('pointermove', move);
      cancelAnimationFrame(frame);
    };
  }, [ref]);
}
