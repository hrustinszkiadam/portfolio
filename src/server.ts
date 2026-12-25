import handler from '@tanstack/react-start/server-entry';
import { paraglideMiddleware } from './paraglide/server';

/** Settles the language of each request: the cookie first, then the browser's own. */
export default {
  fetch: (request: Request) =>
    paraglideMiddleware(request, () => handler.fetch(request)),
};
