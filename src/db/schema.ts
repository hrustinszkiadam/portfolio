import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/*
 * Everything the page says about Adam, edited by hand with `pnpm db:studio`.
 * Lists are shown by position, lowest first. A `_hu` column is the Hungarian
 * for the one before it; left empty, both languages show the same text.
 */

const listed = {
  id: integer().primaryKey(),
  position: integer().notNull().default(0),
};

/** A single row. */
export const profile = sqliteTable('profile', {
  id: integer().primaryKey(),
  /** Over the name on the first screen. */
  headline: text().notNull(),
  headlineHu: text('headline_hu'),
  /** For search results and link previews. */
  description: text().notNull(),
  descriptionHu: text('description_hu'),
  employer: text().notNull(),
  email: text().notNull(),
  linkedinUrl: text('linkedin_url').notNull(),
  githubUrl: text('github_url').notNull(),
});

/** One row per stop on the road; the ids are fixed by `SECTION_IDS`. */
export const sections = sqliteTable('sections', {
  id: text().primaryKey(),
  /** In the navigation and on the signpost. */
  label: text().notNull(),
  labelHu: text('label_hu'),
  title: text().notNull(),
  titleHu: text('title_hu'),
  place: text().notNull(),
  placeHu: text('place_hu'),
  intro: text(),
  introHu: text('intro_hu'),
});

export const timeline = sqliteTable('timeline', {
  ...listed,
  kind: text({ enum: ['work', 'qualification', 'award'] }).notNull(),
  /** Year and month, as in 2026-04. */
  date: text().notNull(),
  /** Shown as "Since April 2026". */
  ongoing: integer({ mode: 'boolean' }).notNull().default(false),
  title: text().notNull(),
  titleHu: text('title_hu'),
  note: text().notNull(),
  noteHu: text('note_hu'),
});

export const education = sqliteTable('education', {
  ...listed,
  entry: text().notNull(),
  entryHu: text('entry_hu'),
});

export const languages = sqliteTable('languages', {
  ...listed,
  /** As in hu or en. */
  code: text().notNull(),
  name: text().notNull(),
  nameHu: text('name_hu'),
  level: text().notNull(),
  levelHu: text('level_hu'),
});

export const toolGroups = sqliteTable('tool_groups', {
  ...listed,
  name: text().notNull(),
  nameHu: text('name_hu'),
});

export const tools = sqliteTable('tools', {
  ...listed,
  groupId: integer('group_id')
    .notNull()
    .references(() => toolGroups.id),
  name: text().notNull(),
  nameHu: text('name_hu'),
  atWork: integer('at_work', { mode: 'boolean' }).notNull().default(false),
});

export const projects = sqliteTable('projects', {
  ...listed,
  visible: integer({ mode: 'boolean' }).notNull().default(true),
  title: text().notNull(),
  titleHu: text('title_hu'),
  /** What it is, for anyone. */
  summary: text().notNull(),
  summaryHu: text('summary_hu'),
  /** How it is built, for engineers. */
  detail: text(),
  detailHu: text('detail_hu'),
  /** Separated by commas. */
  tech: text().notNull().default(''),
  liveUrl: text('live_url'),
  sourceUrl: text('source_url'),
});
