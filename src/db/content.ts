import { env } from 'cloudflare:workers';
import { createServerFn } from '@tanstack/react-start';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '.';
import { SECTION_IDS } from '../content';
import type { Locale } from '../paraglide/runtime';
import {
  education,
  languages,
  profile,
  projects,
  sections,
  timeline,
  toolGroups,
  tools,
} from './schema';

export type Content = Awaited<ReturnType<typeof getContent>>[Locale];
export type Section = Content['sections'][number];
export type Project = Content['projects'][number];

/**
 * Everything on the page, in one round trip to the database. It comes in both
 * languages, so switching needs no request.
 */
export const getContent = createServerFn().handler(async () => {
  const db = getDb(env.DB);
  const [profiles, stops, events, schools, spoken, groups, used, built] =
    await db.batch([
      db.select().from(profile).limit(1),
      db.select().from(sections),
      db.select().from(timeline).orderBy(asc(timeline.position)),
      db.select().from(education).orderBy(asc(education.position)),
      db.select().from(languages).orderBy(asc(languages.position)),
      db.select().from(toolGroups).orderBy(asc(toolGroups.position)),
      db.select().from(tools).orderBy(asc(tools.position)),
      db
        .select()
        .from(projects)
        .where(eq(projects.visible, true))
        .orderBy(asc(projects.position), asc(projects.id)),
    ]);
  const [person] = profiles;
  if (!person) throw new Error('The profile table has no row');

  const written = (locale: Locale) => {
    const pick = <T extends string | null>(en: T, hu: string | null) =>
      locale === 'hu' && hu ? hu : en;
    return {
      profile: {
        headline: pick(person.headline, person.headlineHu),
        description: pick(person.description, person.descriptionHu),
        employer: person.employer,
        email: person.email,
        linkedinUrl: person.linkedinUrl,
        githubUrl: person.githubUrl,
      },
      sections: SECTION_IDS.map((id) => {
        const stop = stops.find((row) => row.id === id);
        if (!stop) throw new Error(`The sections table has no row "${id}"`);
        return {
          id,
          label: pick(stop.label, stop.labelHu),
          title: pick(stop.title, stop.titleHu),
          place: pick(stop.place, stop.placeHu),
          intro: pick(stop.intro, stop.introHu),
        };
      }),
      timeline: events.map((event) => ({
        id: event.id,
        kind: event.kind,
        date: event.date,
        ongoing: event.ongoing,
        title: pick(event.title, event.titleHu),
        note: pick(event.note, event.noteHu),
      })),
      education: schools.map(({ id, entry, entryHu }) => ({
        id,
        entry: pick(entry, entryHu),
      })),
      languages: spoken.map((language) => ({
        code: language.code,
        name: pick(language.name, language.nameHu),
        level: pick(language.level, language.levelHu),
      })),
      toolGroups: groups.map((group) => ({
        id: group.id,
        name: pick(group.name, group.nameHu),
        tools: used
          .filter(({ groupId }) => groupId === group.id)
          .map(({ id, name, nameHu, atWork }) => ({
            id,
            name: pick(name, nameHu),
            atWork,
          })),
      })),
      projects: built.map((project) => ({
        id: project.id,
        title: pick(project.title, project.titleHu),
        summary: pick(project.summary, project.summaryHu),
        detail: pick(project.detail, project.detailHu),
        tech: project.tech
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean),
        liveUrl: project.liveUrl,
        sourceUrl: project.sourceUrl,
      })),
    };
  };
  return { en: written('en'), hu: written('hu') };
});
