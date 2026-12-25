/* What the code itself depends on. The page's words live in the database: see src/db. */

export const SITE_SOURCE = 'https://github.com/hrustinszkiadam/portfolio';
export const RENDERER_SOURCE = `${SITE_SOURCE}/tree/main/src/world`;

/** The stops in the order the road passes them. */
export const SECTION_IDS = ['about', 'projects', 'tools', 'contact'] as const;
export type SectionId = (typeof SECTION_IDS)[number];
