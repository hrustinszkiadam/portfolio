import { createFileRoute } from '@tanstack/react-router';
import { SITE_URL } from '../site';

export const Route = createFileRoute('/')({
  loader: () => ({ year: new Date().getFullYear() }),
  component: ComingSoon,
});

function ComingSoon() {
  const { year } = Route.useLoaderData();

  return (
    <div className='relative flex min-h-dvh flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'>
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
            {new URL(SITE_URL).host}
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

      <footer className='relative z-10 mx-auto w-full max-w-6xl px-6 md:px-10'>
        <div className='flex items-center justify-between gap-4 border-t border-ink/10 py-3 font-mono text-xs'>
          <span className='text-ink/50'>© {year}</span>
          <a
            href='https://github.com/hrustinszkiadam'
            className='group -mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-ink/60 transition-colors duration-150 hover:text-ink'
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
