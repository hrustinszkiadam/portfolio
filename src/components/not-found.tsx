import { m } from '../paraglide/messages';
import { Scenery } from './scenery';

export function NotFound() {
  return (
    <div className='relative flex min-h-dvh flex-col overflow-clip'>
      <Scenery />
      <main className='relative z-10 mx-auto flex flex-col items-center px-6 pt-[14vh] text-center'>
        <p className='chrome enter halo mb-[0.75em] font-mono font-medium'>
          404
        </p>
        <h1 className='title halo font-serif text-[clamp(2.75rem,min(11vw,10vh),6.75rem)] leading-[0.95] font-semibold tracking-[-0.01em]'>
          {m.page_not_found()}
        </h1>
        <a
          href='/'
          className='chrome enter halo mt-[1em] inline-flex min-h-[2.75em] items-center rounded-md px-[0.5em] font-mono font-medium underline underline-offset-4'
        >
          {m.go_home()}
        </a>
      </main>
    </div>
  );
}
