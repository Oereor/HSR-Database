import { describe, expect, it } from 'vitest';
import { compile } from 'mdsvex';
import {
  buildChangelogIndex,
  validateChangelogMetadata,
  type ChangelogLocale,
  type ChangelogSource
} from '../../src/lib/content/changelog/manifest';
import {
  acknowledgeChangelogEntries,
  nextUnreadChangelogId,
  readChangelogIds,
  saveChangelogIds
} from '../../src/lib/domain/changelog';

const source = (locale: ChangelogLocale, id: string): ChangelogSource => ({
  source: `./${locale}/${id}.svx`,
  title: locale === 'en' ? 'Synthetic entry' : '合成条目'
});
const pair = (id: string) => [source('zh-CN', id), source('en', id)];

describe('changelog index', () => {
  it('pairs localized titles under one shared identity and date', () => {
    expect(buildChangelogIndex(pair('2026-09-03-stable-entry'))).toEqual([
      {
        id: '2026-09-03-stable-entry',
        date: '2026-09-03',
        titles: { 'zh-CN': '合成条目', en: 'Synthetic entry' }
      }
    ]);
  });

  it('sorts by descending date then ascending id independently of input order', () => {
    const inputs = [...pair('2026-09-03-b'), ...pair('2026-09-04-newest'), ...pair('2026-09-03-a')];
    const expected = ['2026-09-04-newest', '2026-09-03-a', '2026-09-03-b'];
    expect(buildChangelogIndex(inputs).map(({ id }) => id)).toEqual(expected);
    expect(buildChangelogIndex(inputs.reverse()).map(({ id }) => id)).toEqual(expected);
  });

  it.each([
    ['missing EN counterpart', [source('zh-CN', '2026-09-03-entry')]],
    ['missing zh-CN counterpart', [source('en', '2026-09-03-entry')]],
    ['duplicate locale identity', [...pair('2026-09-03-entry'), source('en', '2026-09-03-entry')]],
    ['invalid calendar date', pair('2026-02-30-entry')],
    ['invalid filename', pair('entry-without-date')]
  ])('rejects %s', (_, sources) => {
    expect(() => buildChangelogIndex(sources)).toThrow(/\[changelog\]/);
  });

  it.each([undefined, { title: ' ' }, { title: 1 }])('rejects invalid metadata %j', (metadata) => {
    expect(() => validateChangelogMetadata(metadata, './en/2026-09-03-entry.svx')).toThrow(
      /\[changelog\]/
    );
  });

  it('requires YAML quoting for titles containing a colon', async () => {
    const broken = await compile('---\ntitle: Synthetic title: With colon\n---\n');
    const fixed = await compile("---\ntitle: 'Synthetic title: With colon'\n---\n");
    expect(() => validateChangelogMetadata(broken?.data?.fm, './en/broken.svx')).toThrow(
      /missing frontmatter metadata/
    );
    expect(validateChangelogMetadata(fixed?.data?.fm, './en/fixed.svx')).toEqual({
      title: 'Synthetic title: With colon'
    });
  });
});

describe('changelog read state', () => {
  const newest = '2026-09-04-a';
  const sameDay = '2026-09-04-b';
  const older = '2026-09-03-old';

  it('offers only the newest entry on first visit and baselines the existing history on close', () => {
    const index = [newest, older];
    expect(nextUnreadChangelogId([], null)).toBeUndefined();
    expect(nextUnreadChangelogId(index, null)).toBe(newest);
    expect(acknowledgeChangelogEntries(index, null, new Set())).toBeNull();
    const read = acknowledgeChangelogEntries(index, null, new Set([newest]));
    expect(read).toEqual(new Set([newest, older]));
    expect(nextUnreadChangelogId(index, read)).toBeUndefined();
  });

  it('tracks same-day updates individually and acknowledges only displayed entries', () => {
    const index = [newest, sameDay, older];
    const read = acknowledgeChangelogEntries(index, new Set([older]), new Set([newest]));
    expect(nextUnreadChangelogId(index, read)).toBe(sameDay);
    expect(acknowledgeChangelogEntries(index, read, new Set())).toBe(read);
    expect(nextUnreadChangelogId(index, new Set([newest, older]))).toBe(sameDay);
    expect(
      nextUnreadChangelogId(index, acknowledgeChangelogEntries(index, read, new Set([sameDay])))
    ).toBeUndefined();
  });

  it('round-trips shared IDs and tolerates malformed or unavailable storage', () => {
    const values = new Map<string, string>();
    const ids = new Set([newest, older]);
    expect(saveChangelogIds({ setItem: (key, value) => values.set(key, value) }, ids)).toBe(true);
    expect(readChangelogIds({ getItem: (key) => values.get(key) ?? null })).toEqual(ids);
    expect(readChangelogIds({ getItem: () => '[1]' })).toBeNull();
    expect(readChangelogIds({ getItem: () => '{' })).toBeNull();
    const blocked = () => {
      throw new Error('blocked');
    };
    expect(readChangelogIds({ getItem: blocked })).toBeNull();
    expect(saveChangelogIds({ setItem: blocked }, ids)).toBe(false);
  });
});
