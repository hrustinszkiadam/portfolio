import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

export const Route = createFileRoute('/')({
  loader: () => ({ year: new Date().getFullYear() }),
  component: ComingSoon,
});

const linkClass =
  'inline-flex min-h-11 items-center rounded-md px-2 text-ink/60 transition-colors duration-150 hover:text-ink';

function ComingSoon() {
  const { year } = Route.useLoaderData();
  const [paused, setPaused] = useState(false);

  return (
    <div
      className='relative flex min-h-dvh flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
      data-paused={paused || undefined}
    >
      <a
        href='#main'
        className='sr-only z-50 rounded-md bg-ink px-4 py-2 text-void focus:not-sr-only focus:absolute focus:top-4 focus:left-4'
      >
        Skip to content
      </a>
      <div
        className='aurora'
        aria-hidden
      />
      <div
        className='floor'
        aria-hidden
      />

      <header className='enter relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5 md:px-10'>
        <a
          href='/'
          className='-ml-2 flex min-h-11 items-center gap-3 rounded-md px-2'
          aria-label='Adam Hrustinszki, home'
        >
          <img
            src='/logo.svg'
            alt=''
            width={32}
            height={32}
          />
          <span
            className='font-mono text-sm tracking-tight'
            translate='no'
          >
            hrustinszki
          </span>
        </a>
        <p className='flex items-center gap-2 rounded-full border border-ink/10 bg-ink/5 px-3 py-1.5 font-mono text-xs text-ink/70'>
          <span
            className='pulse size-2 animate-pulse rounded-full bg-violet'
            aria-hidden
          />
          Site in progress
        </p>
      </header>

      <main
        id='main'
        className='relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-6 px-6 pb-16 text-center md:px-10'
      >
        <div
          className='stage select-none'
          aria-hidden
        >
          <div className='key'>
            <div className='key-glow' />
            <div className='key-shadow' />
            <div className='key-body'>
              <div className='key-side'>
                <i />
              </div>
              <div className='key-side'>
                <i />
              </div>
              <div className='key-side'>
                <i />
              </div>
              <div className='key-side'>
                <i />
              </div>
              <div className='key-top'>
                <span className='legend'>h</span>
                <span className='sub'>a</span>
              </div>
            </div>
          </div>
        </div>

        <div className='enter max-w-2xl [animation-delay:150ms]'>
          <p className='mb-4 font-mono text-sm tracking-widest text-blue-soft uppercase'>
            Fullstack web developer
          </p>
          <h1
            className='text-[clamp(2.5rem,10vw,4.5rem)] font-semibold tracking-tighter text-balance'
            translate='no'
          >
            Adam Hrustinszki
          </h1>
          <p className='mx-auto mt-5 max-w-xl text-lg text-balance text-ink/70 md:text-xl'>
            A new portfolio is on its way: projects, work and a CV you can walk
            around in.
          </p>
        </div>
      </main>

      <footer className='relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-4 font-mono text-xs md:px-10'>
        <span className='text-ink/50'>© {year} Adam Hrustinszki</span>
        <div className='flex items-center gap-2'>
          <button
            type='button'
            className={linkClass}
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
          >
            {paused ? 'Play motion' : 'Pause motion'}
          </button>
          <a
            href='https://github.com/hrustinszkiadam'
            className={linkClass}
            rel='me noopener'
          >
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
