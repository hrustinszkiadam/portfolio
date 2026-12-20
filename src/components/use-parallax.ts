import { useEffect, type RefObject } from 'react';

/**
 * Eases the pointer position into --px / --py (-1…1) on every `.layer`. Set on
 * the layers, not the page: that restyled every element on each frame.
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
