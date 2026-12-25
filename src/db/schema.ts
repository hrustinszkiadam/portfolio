import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The projects on the page. Edited by hand with `pnpm db:studio`. */
export const projects = sqliteTable('projects', {
  id: integer().primaryKey(),
  /** Lowest first; the first project gets the most room. */
  position: integer().notNull().default(0),
  visible: integer({ mode: 'boolean' }).notNull().default(true),
  title: text().notNull(),
  /** What it is, for anyone. */
  summary: text().notNull(),
  /** How it is built, for engineers. */
  detail: text(),
  /** Separated by commas. */
  tech: text().notNull().default(''),
  liveUrl: text('live_url'),
  sourceUrl: text('source_url'),
});
