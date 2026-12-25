import { env } from 'cloudflare:workers';
import { createServerFn } from '@tanstack/react-start';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '.';
import { projects } from './schema';

export type Project = Awaited<ReturnType<typeof listProjects>>[number];

export const listProjects = createServerFn().handler(async () => {
  const rows = await getDb(env.DB)
    .select()
    .from(projects)
    .where(eq(projects.visible, true))
    .orderBy(asc(projects.position), asc(projects.id));
  return rows.map(
    ({ id, title, summary, detail, tech, liveUrl, sourceUrl }) => ({
      id,
      title,
      summary,
      detail,
      tech: tech
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean),
      liveUrl,
      sourceUrl,
    }),
  );
});
