INSERT INTO `profile` (`id`, `headline`, `headline_hu`, `description`, `description_hu`, `employer`, `email`, `linkedin_url`, `github_url`) VALUES
(
  1,
  'Fullstack web developer',
  'Fullstack webfejlesztő',
  'Fullstack web developer in Hungary. Full Stack Engineer at HTTP Alapítvány, competing for Hungary at EuroSkills 2027.',
  'Magyar fullstack webfejlesztő. A HTTP Alapítvány full stack fejlesztője, Magyarország versenyzője az EuroSkills 2027-en.',
  'HTTP Alapítvány',
  'adam@hrustinszki.com',
  'https://www.linkedin.com/in/hrustinszkiadam',
  'https://github.com/hrustinszkiadam'
);
--> statement-breakpoint
INSERT INTO `sections` (`id`, `label`, `label_hu`, `title`, `title_hu`, `place`, `place_hu`, `intro`, `intro_hu`) VALUES
(
  'about', 'About', 'Rólam', 'Hi, I’m Adam.', 'Szia, Ádám vagyok.', 'The meadow', 'A rét',
  'I’m a fullstack web developer in Hungary. I build the whole thing: the interface, the API and the database.',
  'Fullstack webfejlesztő vagyok. Az egészet én építem: a felületet, az API-t és az adatbázist is.'
),
('projects', 'Projects', 'Projektek', 'Projects', 'Projektek', 'The village', 'A falu', NULL, NULL),
('tools', 'Tools', 'Eszközök', 'What I work with', 'Amikkel dolgozom', 'The pine wood', 'A fenyves', NULL, NULL),
(
  'contact', 'Contact', 'Kapcsolat', 'Get in touch', 'Írj nekem', 'The hilltop', 'A dombtető',
  'Send me an email, or find me on LinkedIn and GitHub.',
  'E-mailben is elérsz, de LinkedInen és GitHubon is megtalálsz.'
);
--> statement-breakpoint
INSERT INTO `timeline` (`position`, `kind`, `date`, `ongoing`, `title`, `title_hu`, `note`, `note_hu`) VALUES
(
  1, 'work', '2026-04', true,
  'Full Stack Engineer at HTTP Alapítvány', 'Full stack fejlesztő, HTTP Alapítvány',
  'Web development, design and REST APIs.', 'Webfejlesztés, design és REST API-k.'
),
(
  2, 'qualification', '2026-05', false,
  'Qualified Software Engineer and Tester', 'Végzett szoftverfejlesztő és -tesztelő',
  'Professional qualification from Petrik Lajos Technikum, a technical school in Budapest.', 'A szakmát a budapesti Petrik Lajos Technikumban szereztem.'
),
(
  3, 'award', '2026-03', false,
  'Won Hungary’s selection for EuroSkills 2027', 'Megnyertem az EuroSkills 2027 hazai válogatóját',
  'I’ll compete for Hungary in web development, in Düsseldorf.', 'Webfejlesztésben fogom képviselni Magyarországot Düsseldorfban.'
);
--> statement-breakpoint
INSERT INTO `education` (`position`, `entry`, `entry_hu`) VALUES
(1, 'Computer Engineering BSc, Óbuda University, since 2026', 'Mérnökinformatikus BSc, Óbudai Egyetem, 2026 óta'),
(2, 'Software Engineer and Tester, Petrik Lajos Technikum, 2020–2026', 'Szoftverfejlesztő és -tesztelő, Petrik Lajos Technikum, 2020–2026');
--> statement-breakpoint
INSERT INTO `languages` (`position`, `code`, `name`, `name_hu`, `level`, `level_hu`) VALUES
(1, 'hu', 'Hungarian', 'Magyar', 'native', 'anyanyelv'),
(2, 'en', 'English', 'angol', 'fluent', 'folyékony');
--> statement-breakpoint
INSERT INTO `tool_groups` (`id`, `position`, `name`, `name_hu`) VALUES
(1, 1, 'Frontend', NULL),
(2, 2, 'Backend', NULL),
(3, 3, 'Databases', 'Adatbázisok'),
(4, 4, 'Cloud and testing', 'Felhő és tesztelés'),
(5, 5, 'Design and 3D', 'Design és 3D');
--> statement-breakpoint
INSERT INTO `tools` (`group_id`, `position`, `name`, `name_hu`, `at_work`) VALUES
(1, 1, 'TypeScript', NULL, true),
(1, 2, 'JavaScript', NULL, true),
(1, 3, 'React', NULL, true),
(1, 4, 'Next.js', NULL, true),
(1, 5, 'Tailwind CSS', NULL, true),
(1, 6, 'TanStack Start', NULL, false),
(2, 1, 'NestJS', NULL, true),
(2, 2, 'Laravel', NULL, true),
(2, 3, 'Express', NULL, true),
(2, 4, 'REST APIs', 'REST API-k', true),
(2, 5, 'GraphQL', NULL, true),
(2, 6, 'Node.js', NULL, false),
(2, 7, 'Hono', NULL, false),
(2, 8, 'WebSockets', NULL, false),
(3, 1, 'Prisma', NULL, true),
(3, 2, 'MySQL', NULL, true),
(3, 3, 'PostgreSQL', NULL, false),
(3, 4, 'Drizzle', NULL, false),
(3, 5, 'D1', NULL, false),
(4, 1, 'AWS', NULL, true),
(4, 2, 'Docker', NULL, true),
(4, 3, 'Cloudflare Workers', NULL, false),
(4, 4, 'Durable Objects', NULL, false),
(4, 5, 'Vitest', NULL, false),
(4, 6, 'Playwright', NULL, false),
(5, 1, 'Figma', NULL, true),
(5, 2, 'UX', NULL, true),
(5, 3, 'Web design', 'Webdesign', true),
(5, 4, 'three.js', NULL, false),
(5, 5, 'Blender', NULL, false);
--> statement-breakpoint
UPDATE `projects` SET
  `summary` = 'Play sudoku with others: fill one board together, race each other, or do the daily puzzle.',
  `summary_hu` = 'Sudokuzz másokkal: töltsetek ki közösen egy táblát, versenyezzetek, vagy oldd meg a napi feladványt.',
  `detail` = 'It runs on one Cloudflare Worker. Each room is a Durable Object that keeps players in sync over WebSockets. The solution never leaves the server, and a test checks every message type for leaks.',
  `detail_hu` = 'Egyetlen Cloudflare Workeren fut. Minden szoba egy Durable Object, amely WebSocketen tartja szinkronban a játékosokat. A megoldás soha nem hagyja el a szervert, és ezt teszt ellenőrzi minden üzenettípusra.'
WHERE `title` = 'Multiplayer Sudoku';
--> statement-breakpoint
UPDATE `projects` SET
  `title_hu` = 'Ez a weboldal',
  `summary` = 'The page you’re on: a walk through a painted 3D landscape.',
  `summary_hu` = 'Az oldal, amin épp jársz: séta egy festett 3D-s tájban.',
  `detail` = 'The scene runs on three.js with custom cel shaders. I build the models in Blender with Python scripts.',
  `detail_hu` = 'A jelenet three.js-szel fut, saját cel shaderekkel. A modelleket Blenderben, Python-szkriptekkel készítem.'
WHERE `title` = 'This website';
