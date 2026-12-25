/* Every word below the hero. Claim nothing here that the code or the repos don't show. */

export const EMAIL = 'adam@hrustinszki.com';
export const LINKEDIN = 'https://www.linkedin.com/in/hrustinszkiadam';
export const GITHUB = 'https://github.com/hrustinszkiadam';
export const SITE_SOURCE = `${GITHUB}/portfolio`;
export const RENDERER_SOURCE = `${SITE_SOURCE}/tree/main/src/world`;

export const SECTIONS = [
  { id: 'about', label: 'About', title: 'Hi, I’m Adam.', place: 'The meadow' },
  {
    id: 'projects',
    label: 'Projects',
    title: 'Projects',
    place: 'The village',
  },
  {
    id: 'tools',
    label: 'Tools',
    title: 'What I work with',
    place: 'The pine wood',
  },
  {
    id: 'contact',
    label: 'Contact',
    title: 'Get in touch',
    place: 'The hilltop',
  },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export const ABOUT = [
  'I’m a fullstack web developer based in Hungary.',
  'I build websites and web apps, from the screen you click on to the server and database behind it.',
];

export const EMPLOYER = { name: 'HTTP Alapítvány', english: 'HTTP Foundation' };

export const AWARDS = {
  euroSkills:
    'Winner of the Hungarian selection for EuroSkills Düsseldorf 2027',
  worldSkills: '4th place, WorldSkills 2026 Hungarian qualifiers',
};

/* newest work first, then competitions: what a recruiter looks for */
export const RECORD = [
  {
    date: '2026-04',
    when: 'Since April 2026',
    title: `Full Stack Engineer, ${EMPLOYER.name}`,
    note: `${EMPLOYER.english}, Budapest. Web development, design and REST APIs.`,
  },
  {
    date: '2026-03',
    when: 'March 2026',
    title: AWARDS.euroSkills,
    note: 'Represents Hungary in web development.',
  },
  {
    date: '2025-04',
    when: 'April 2025',
    title: AWARDS.worldSkills,
    note: 'Web technologies.',
  },
];

export const EDUCATION =
  'BSc Computer Engineering, Óbuda University, since September 2026. Software engineer and tester, Petrik Lajos Technikum, 2020 to 2026.';

export const LANGUAGES = [
  { code: 'hu', name: 'Hungarian', level: 'native' },
  { code: 'en', name: 'English', level: 'full professional' },
];

export const NO_PROJECTS = 'No projects are listed here at the moment.';

export const TOOL_GROUPS = [
  {
    name: 'Interface',
    tools: ['TypeScript', 'React', 'TanStack Start', 'Tailwind CSS'],
  },
  {
    name: 'Server and data',
    tools: [
      'Cloudflare Workers',
      'Hono',
      'Durable Objects',
      'WebSockets',
      'D1',
      'Drizzle',
      'Zod',
      'Laravel',
      'REST APIs',
      'GraphQL',
      'AWS',
    ],
  },
  { name: 'Design', tools: ['Figma', 'UX', 'Web design'] },
  {
    name: 'Drawing and testing',
    tools: ['three.js', 'WebGL', 'Blender', 'Vitest', 'Playwright'],
  },
];

export const AT_WORK = new Set([
  'Laravel',
  'REST APIs',
  'GraphQL',
  'AWS',
  'Figma',
  'UX',
  'Web design',
]);

export const CONTACT_INTRO =
  'Write to me by email, or find me on LinkedIn and GitHub.';

/* the email is the main action; these follow it */
export const CONTACT_LINKS = [
  {
    label: 'LinkedIn',
    href: LINKEDIN,
    note: 'linkedin.com/in/hrustinszkiadam',
  },
  { label: 'GitHub', href: GITHUB, note: 'github.com/hrustinszkiadam' },
  {
    label: 'Source of this site',
    href: SITE_SOURCE,
    note: 'github.com/hrustinszkiadam/portfolio',
  },
];
