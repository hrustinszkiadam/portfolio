import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  loader: () => ({ year: new Date().getFullYear() }),
  component: ComingSoon,
});

function ComingSoon() {
  const { year } = Route.useLoaderData();
  return (
    <main className='relative flex min-h-dvh flex-col overflow-hidden'>
      <div
        className='floor'
        aria-hidden
      />

      <header className='enter relative z-10 flex items-center justify-between px-6 py-6 md:px-12'>
        <a
          href='/'
          className='flex items-center gap-3'
          aria-label='Home'
        >
          <img
            src='/logo.svg'
            alt=''
            width={32}
            height={32}
          />
          <span className='font-mono text-sm tracking-tight'>
            hrustinszki.adam
          </span>
        </a>
        <span className='flex items-center gap-2 font-mono text-xs text-ink/60'>
          <span className='size-2 animate-pulse rounded-full bg-violet' />
          building
        </span>
      </header>

      <section className='relative z-10 flex flex-1 flex-col items-center justify-center gap-14 px-6 pb-24 text-center'>
        <div
          className='scene relative grid place-items-center select-none'
          aria-hidden
        >
          <div className='glow' />
          <div className='cube'>
            <div className='f1'>h</div>
            <div className='f2'>a</div>
            <div className='f3'>h</div>
            <div className='f4'>a</div>
            <div className='f5' />
            <div className='f6' />
          </div>
        </div>

        <div className='enter max-w-2xl [animation-delay:150ms]'>
          <p className='mb-4 font-mono text-sm tracking-wide text-blue uppercase md:text-base'>
            Fullstack web developer
          </p>
          <h1 className='text-5xl font-semibold tracking-tighter text-balance md:text-7xl'>
            Adam Hrustinszki
          </h1>
          <p className='mt-5 text-lg text-pretty text-ink/65 md:text-xl'>
            A new portfolio is under construction. Projects, work and a CV you
            can walk around in.
          </p>
        </div>
      </section>

      <footer className='relative z-10 flex justify-between px-6 py-6 font-mono text-xs text-ink/40 md:px-12'>
        <span>© {year}</span>
        <span>v0 / coming soon</span>
      </footer>
    </main>
  );
}
