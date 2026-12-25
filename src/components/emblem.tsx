import type { SectionId } from '../content';

/** The small drawing that stands for a place on the road. */
export function Emblem({ place }: { place: SectionId }) {
  return (
    <i
      className='emblem'
      data-place={place}
      aria-hidden
    />
  );
}
