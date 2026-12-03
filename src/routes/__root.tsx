/// <reference types="vite/client" />
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router';
import css from '../styles.css?url';
import { SITE_URL } from '../site';
import type { ReactNode } from 'react';

// English: given name first. The Hungarian locale uses 'Hrustinszki Ádám'.
const title = 'Adam Hrustinszki';
const description = 'Fullstack web developer. New site coming soon.';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title },
      { name: 'description', content: description },
      { name: 'theme-color', content: '#07080a' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: SITE_URL },
    ],
    links: [
      { rel: 'stylesheet', href: css },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      { rel: 'canonical', href: SITE_URL },
    ],
  }),
  component: () => (
    <RootDocument>
      <Outlet />
    </RootDocument>
  ),
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html
      lang='en'
      className='bg-void text-ink antialiased'
    >
      <head>
        <HeadContent />
      </head>
      <body className='font-sans'>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
