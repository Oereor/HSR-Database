export const CHANGELOG_LOCALES = ['zh-CN', 'en'] as const;

export type ChangelogLocale = (typeof CHANGELOG_LOCALES)[number];

export interface ChangelogMetadata {
  title: string;
}

export interface ChangelogSource {
  source: string;
  title: string;
}

export interface ChangelogIndexEntry {
  id: string;
  date: string;
  titles: Record<ChangelogLocale, string>;
}

const sourcePattern = /^\.\/(zh-CN|en)\/(\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*)\.svx$/;

function fail(source: string, message: string): never {
  throw new Error(`[changelog] ${source}: ${message}`);
}

function validateDate(value: string, source: string): string {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return fail(source, `entry id contains invalid date ${value}`);
  return value;
}

export function validateChangelogMetadata(metadata: unknown, source: string): ChangelogMetadata {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata))
    return fail(source, 'missing frontmatter metadata');
  const title = (metadata as Record<string, unknown>).title;
  if (typeof title !== 'string' || !title.trim())
    return fail(source, 'title must be a non-empty string');
  return { title: title.trim() };
}

export function buildChangelogIndex(sources: readonly ChangelogSource[]): ChangelogIndexEntry[] {
  const entries = new Map<
    string,
    {
      date: string;
      titles: Partial<Record<ChangelogLocale, string>>;
    }
  >();

  for (const { source, title } of sources) {
    const match = source.match(sourcePattern);
    if (!match) fail(source, 'path must match ./<zh-CN|en>/YYYY-MM-DD-lowercase-kebab-slug.svx');
    const [, localeValue, id] = match;
    const locale = localeValue as ChangelogLocale;
    const date = validateDate(id.slice(0, 10), source);
    const entry = entries.get(id) ?? { date, titles: {} };
    if (entry.titles[locale] !== undefined)
      fail(source, `duplicate ${locale} source for entry ${id}`);
    entry.titles[locale] = title;
    entries.set(id, entry);
  }

  return [...entries.entries()]
    .map(([id, entry]) => {
      const missing = CHANGELOG_LOCALES.filter((locale) => entry.titles[locale] === undefined);
      if (missing.length) fail(id, `missing locale counterpart: ${missing.join(', ')}`);
      return {
        id,
        date: entry.date,
        titles: entry.titles as Record<ChangelogLocale, string>
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
