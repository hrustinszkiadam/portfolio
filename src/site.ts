import ogImage from './assets/og.png?url';

// Single source of truth for the domain; change here if it ever moves.
export const SITE_URL = 'https://hrustinszki.com';

// Imported through Vite so the built filename carries a content hash:
// link previews cache by URL, so a new image needs a new URL.
export const OG_IMAGE = `${SITE_URL}${ogImage}`;
