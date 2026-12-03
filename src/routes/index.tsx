import { createFileRoute } from '@tanstack/react-router';
import { useRef } from 'react';
import { Relic } from '../components/relic';
import { Scenery } from '../components/scenery';
import { ThemeToggle } from '../components/theme';
import { useParallax } from '../components/use-parallax';
import { SITE_URL } from '../site';

export const Route = createFileRoute('/')({
  loader: () => ({ year: new Date().getFullYear() }),
  component: ComingSoon,
});

function ComingSoon() {
  const { year } = Route.useLoaderData();
  const root = useRef<HTMLDivElement>(null);
  useParallax(root);

  return (
    <div
      ref={root}
      className='relative flex min-h-dvh flex-col overflow-x-clip pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
    >
      <a
        href='#main'
        className='sr-only z-50 rounded-md bg-night px-4 py-2 text-ink focus:not-sr-only focus:absolute focus:top-4 focus:left-4'
      >
        Skip to content
      </a>
      <Scenery />

      <header className='enter relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5 md:px-10'>
        <a
          href='/'
          className='-ml-2 flex min-h-11 items-center gap-3 rounded-md px-2'
          aria-label='Adam Hrustinszki, home'
        >
          <img
            src='/logo.svg'
            alt=''
            width={40}
            height={40}
          />
          <span
            className='halo font-mono text-[15px] font-medium tracking-tight'
            translate='no'
          >
            {new URL(SITE_URL).host}
          </span>
        </a>
        <ThemeToggle />
      </header>

      <main
        id='main'
        className='relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-6 text-center md:px-10'
      >
        <div className='pt-[clamp(1rem,7vh,4.5rem)] [@media(min-aspect-ratio:16/10)]:pt-[clamp(0.5rem,3vh,4.5rem)]'>
          <p className='enter halo font-mono text-base font-medium'>
            Fullstack web developer
          </p>
          <h1
            className='title halo mt-3 font-serif text-[clamp(2.75rem,min(11vw,10vh),6.75rem)] leading-[0.95] font-semibold tracking-[-0.01em]'
            translate='no'
          >
            Adam Hrustinszki
          </h1>
          <p className='enter halo mx-auto mt-6 max-w-lg font-serif text-[clamp(1.3rem,2.6vw,1.65rem)] leading-snug font-medium text-balance italic [animation-delay:600ms] [@media(min-aspect-ratio:16/10)]:mt-4'>
            A new portfolio is on its way: projects, work and a CV you can
            wander through.
          </p>
        </div>

        <div className='mt-auto pt-10 pb-[clamp(3.5rem,9vh,5.5rem)]'>
          <Relic />
        </div>
      </main>

      <footer className='relative z-10 mx-auto w-full max-w-6xl px-6 md:px-10'>
        <div className='flex items-center justify-between gap-4 border-t border-white/30 py-3 font-mono text-sm'>
          <span className='text-white'>© {year}</span>
          <a
            href='https://github.com/hrustinszkiadam'
            className='group -mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-white underline-offset-4 hover:underline'
            rel='me noopener'
          >
            <svg
              viewBox='0 0 16 16'
              className='size-4'
              fill='currentColor'
              aria-hidden
            >
              <path d='M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z' />
            </svg>
            GitHub
            <span
              className='transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5'
              aria-hidden
            >
              ↗
            </span>
          </a>
        </div>
      </footer>
    </div>
  );
}
