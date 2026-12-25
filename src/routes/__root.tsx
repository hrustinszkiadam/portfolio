/// <reference types="vite/client" />
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router';
import css from '../styles.css?url';
import serif from '@fontsource-variable/cormorant-garamond/files/cormorant-garamond-latin-wght-normal.woff2?url';
import mono from '@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url';
import appleTouchIcon from '../assets/apple-touch-icon.png?url';
import peaks from '../assets/props/peaks-day.webp?url';
import favicon from '../assets/favicon.svg?no-inline';
import { SITE_URL } from '../site';
import type { ReactNode } from 'react';
import { useLanguagePulse } from '../components/language';
import { NotFound } from '../components/not-found';
import { THEME_COLORS, THEME_SCRIPT, useThemeClock } from '../components/theme';
import { m } from '../paraglide/messages';
import { getLocale } from '../paraglide/runtime';

export const Route = createRootRoute({
  beforeLoad: () => ({ locale: getLocale() }),
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: m.name() },
      { name: 'theme-color', content: THEME_COLORS.day },
      { name: 'author', content: m.name() },
    ],
    links: [
      { rel: 'stylesheet', href: css },
      /* only the fonts the first paint needs: the title and the eyebrow */
      {
        rel: 'preload',
        href: serif,
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'preload',
        href: mono,
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous',
      },
      /* the largest picture on the first screen, ahead of the smaller ones */
      { rel: 'preload', href: peaks, as: 'image', fetchPriority: 'high' },
      { rel: 'icon', href: favicon, type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: appleTouchIcon },
      { rel: 'canonical', href: SITE_URL },
    ],
  }),
  component: () => (
    <RootDocument>
      <Outlet />
    </RootDocument>
  ),
  notFoundComponent: NotFound,
});

function RootDocument({ children }: { children: ReactNode }) {
  const { locale } = Route.useRouteContext();
  useLanguagePulse(locale);
  useThemeClock();
  return (
    <html
      lang={locale}
      className='antialiased'
      data-theme='day'
      // the inline script below may switch this to night before hydration
      suppressHydrationWarning
    >
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className='font-sans'>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
