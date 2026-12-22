import { createFileRoute } from '@tanstack/react-router';
import { useRef } from 'react';
import logo from '../assets/logo.svg?no-inline';
import { Journey } from '../components/journey';
import { Relic } from '../components/relic';
import { Scenery } from '../components/scenery';
import { ThemeToggle } from '../components/theme';
import { useParallax } from '../components/use-parallax';
import { useRest } from '../components/use-rest';
import { SITE_URL } from '../site';

export const Route = createFileRoute('/')({
  loader: () => ({ year: new Date().getFullYear() }),
  component: Home,
});

function Home() {
  const { year } = Route.useLoaderData();
  const root = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLDivElement>(null);
  useParallax(root);
  useRest(hero);

  return (
    <div
      ref={root}
      className='relative overflow-x-clip'
    >
      <a
        href='#main'
        className='sr-only z-50 rounded-md bg-night px-4 py-2 text-ink focus:not-sr-only focus:absolute focus:top-4 focus:left-4'
      >
        Skip to content
      </a>
      <main id='main'>
        <div
          ref={hero}
          className='hero relative flex min-h-svh flex-col pt-[env(safe-area-inset-top)]'
        >
          <Scenery />
          <header className='chrome enter relative z-10 mx-auto flex w-full max-w-[72em] items-center justify-between px-[1.5em] py-[1.25em] md:px-[2.5em]'>
            <a
              href='/'
              className='-ml-[0.5em] flex min-h-[2.75em] items-center gap-[0.75em] rounded-md px-[0.5em]'
              aria-label='Adam Hrustinszki, home'
            >
              <img
                src={logo}
                alt=''
                width={40}
                height={40}
                className='size-[2.5em]'
              />
              <span
                className='halo font-mono text-[0.9375em] font-medium tracking-tight'
                translate='no'
              >
                {new URL(SITE_URL).host}
              </span>
            </a>
            <ThemeToggle />
          </header>

          <div className='relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-6 text-center md:px-10'>
            <div className='pt-[clamp(1rem,7vh,4.5rem)] [@media(min-aspect-ratio:16/10)]:pt-[clamp(0.5rem,3vh,4.5rem)]'>
              <p className='chrome enter halo mb-[0.75em] font-mono font-medium'>
                Fullstack web developer
              </p>
              <h1
                className='title halo font-serif text-[clamp(2.75rem,min(11vw,10vh),6.75rem)] leading-[0.95] font-semibold tracking-[-0.01em]'
                translate='no'
              >
                Adam Hrustinszki
              </h1>
            </div>

            <div className='mt-auto pt-10 pb-[clamp(3.5rem,9vh,5.5rem)]'>
              <Relic />
            </div>
          </div>

          <a
            href='#about'
            className='cue chrome relative z-10 mx-auto mb-[7svh] flex min-h-[3.143em] items-center gap-[0.5em] rounded-full px-[1.25em] font-mono text-[0.875em] font-medium'
          >
            Follow the road
            <span aria-hidden>↓</span>
          </a>
        </div>
        <Journey />
      </main>
      <footer className='chrome absolute inset-x-0 bottom-0 z-20 mx-auto w-full max-w-[72em] px-[1.5em] pb-[env(safe-area-inset-bottom)] md:px-[2.5em]'>
        <div className='flex items-center justify-between gap-[1em] border-t border-white/30 py-[0.75em] font-mono text-[0.875em]'>
          <span className='text-white'>© {year}</span>
          <span className='status'>
            Coming soon
            <span aria-hidden>
              <span>.</span>
              <span>.</span>
              <span>.</span>
            </span>
          </span>
          <a
            href='https://github.com/hrustinszkiadam'
            className='group -mr-[0.5em] inline-flex min-h-[3.143em] items-center gap-[0.375em] rounded-md px-[0.5em] text-white underline-offset-4 hover:underline'
            rel='me noopener'
          >
            <svg
              viewBox='0 0 16 16'
              className='size-[1.143em]'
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
