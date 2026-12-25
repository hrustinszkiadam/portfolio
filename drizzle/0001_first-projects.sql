INSERT INTO `projects` (`position`, `title`, `summary`, `detail`, `tech`, `live_url`, `source_url`) VALUES
(
  1,
  'Multiplayer Sudoku',
  'Solve one board together, race on separate ones, or play the daily puzzle.',
  'One Cloudflare Worker serves the app and its API, and every room is a Durable Object that talks to its players over WebSockets. The solution never leaves the server: a test checks every type of message for leaks.',
  'TypeScript, React, Hono, WebSockets, Durable Objects, D1, Drizzle, Zod, Vitest, Playwright',
  'https://sudoku.hrustinszki.com',
  'https://github.com/hrustinszkiadam/sudoku'
),
(
  2,
  'This website',
  'A walk through a painted landscape, from the first hill to the campfire.',
  'The road is a three.js scene with its own cel shaders, instanced grass and shadows. The models are built in Blender by Python scripts.',
  'TypeScript, React, TanStack Start, Tailwind CSS, three.js, Blender, Cloudflare Workers, D1, Drizzle',
  NULL,
  'https://github.com/hrustinszkiadam/portfolio'
);
