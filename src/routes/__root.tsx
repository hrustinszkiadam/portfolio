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
import { OG_IMAGE, SITE_URL } from '../site';
import type { ReactNode } from 'react';
import { NotFound } from '../components/not-found';
import { THEME_COLOURS, THEME_SCRIPT } from '../components/theme';
import {
  AWARDS,
  EMPLOYER,
  GITHUB,
  LANGUAGES,
  LINKEDIN,
  TOOL_GROUPS,
} from '../content';

const title = 'Adam Hrustinszki';
const description =
  'Adam Hrustinszki, fullstack web developer in Hungary, representing Hungary in web development at EuroSkills Düsseldorf 2027.';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title },
      { name: 'description', content: description },
      { name: 'theme-color', content: THEME_COLOURS.day },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: SITE_URL },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: title },
      { property: 'og:locale', content: 'en_US' },
      { property: 'og:image', content: OG_IMAGE },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      {
        property: 'og:image:alt',
        content: `${title}, fullstack web developer`,
      },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: OG_IMAGE },
      { name: 'author', content: title },
      {
        'script:ld+json': {
          '@context': 'https://schema.org',
          '@type': 'Person',
          name: title,
          alternateName: 'Hrustinszki Ádám',
          jobTitle: 'Fullstack web developer',
          url: SITE_URL,
          image: OG_IMAGE,
          address: { '@type': 'PostalAddress', addressCountry: 'HU' },
          sameAs: [GITHUB, LINKEDIN],
          worksFor: {
            '@type': 'Organization',
            name: EMPLOYER.name,
            alternateName: EMPLOYER.english,
          },
          knowsLanguage: LANGUAGES.map(({ code }) => code),
          award: Object.values(AWARDS),
          knowsAbout: TOOL_GROUPS.flatMap(({ tools }) => tools),
        },
      },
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
  return (
    <html
      lang='en'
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
