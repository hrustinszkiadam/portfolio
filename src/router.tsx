import { createRouter } from '@tanstack/react-router';
import { adoptServerLocale } from './components/language';
import { routeTree } from './routeTree.gen';

export function getRouter() {
  if (typeof document !== 'undefined') adoptServerLocale();
  return createRouter({ routeTree, scrollRestoration: true });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
