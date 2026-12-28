import { renderWithGameLabels as render } from '../helpers/render-with-game-labels';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import RelicPieceCard from '../../src/lib/components/relic/RelicPieceCard.svelte';
import { buildRelicDomain } from '../../scripts/data/domain/relic';
import { projectRelic } from '../../scripts/data/projection/relic';
import { createTextResolver, loadTextMap, type TextMap } from '../../scripts/data/localization';
import { getLocaleConfig, type Locale } from '../../scripts/data/locale-registry';
import { resolveDataRoot } from '../../scripts/data/paths';
import { readTable } from '../../scripts/data/raw';
import type { RelicSetDomain } from '../../src/lib/domain/neutral';
import type { RelicSet } from '../../src/lib/domain/types';
import { getLocale, overwriteGetLocale } from '../../src/lib/paraglide/runtime.js';

const originalGetLocale = getLocale;
afterEach(() => overwriteGetLocale(originalGetLocale));

const root = resolveDataRoot();

async function domainForSet101(): Promise<RelicSetDomain> {
  const names = [
    'RelicBaseType',
    'ItemComefrom',
    'RelicSetSkillConfig',
    'RelicDataInfo',
    'RelicSetConfig'
  ];
  const entries = await Promise.all(names.map(async (name) => [name, await readTable(root, name)]));
  return buildRelicDomain({ tables: Object.fromEntries(entries) }).find((set) => set.id === '101')!;
}

async function projectSet(
  domain: RelicSetDomain,
  locale: Locale,
  textMap: TextMap
): Promise<RelicSet> {
  const config = getLocaleConfig(locale);
  const resolver = await createTextResolver({ locale, textMapCode: config.textMapCode }, textMap);
  return projectRelic(domain, {
    slotLabels: {
      HEAD: 'Head fixture',
      HAND: 'Hands fixture',
      BODY: 'Body fixture',
      FOOT: 'Feet fixture',
      NECK: 'Sphere fixture',
      OBJECT: 'Rope fixture'
    },
    locale,
    resolver,
    categoryLabels: { cavern: 'cavern', planar: 'planar' },
    unavailableEffectDescription: 'Unavailable',
    formatEffectSummary: (required, description) => `${required}: ${description}`
  });
}

describe('relic set effect availability', () => {
  const build = (abilityName: string) =>
    buildRelicDomain({
      tables: {
        RelicSetConfig: [{ SetID: 999, SetName: { Hash: '100' } }],
        RelicSetSkillConfig: [
          {
            SetID: 999,
            RequireNum: 2,
            SkillDesc: { Hash: '101' },
            AbilityName: abilityName,
            PropertyList: [],
            AbilityParamList: []
          }
        ]
      }
    })[0];

  it('retains the effect slot and uses the fallback until upstream text is supplied', async () => {
    const domain = build('');
    const missing = await projectSet(domain, 'en', { '100': 'Set name' });
    expect(missing.effectRequirements).toEqual([2]);
    expect(missing.effects).toEqual([{ required: 2, description: '', descriptionTokens: [] }]);
    expect(missing.description).toBe('2: Unavailable');

    const available = await projectSet(domain, 'en', { '100': 'Set name', '101': 'Set effect' });
    expect(available.effects[0]?.description).toBe('Set effect');
    expect(available.description).toBe('2: Set effect');
  });

  it('fails when a configured gameplay effect is missing its text', async () => {
    await expect(
      projectSet(build('ConfiguredAbility'), 'en', { '100': 'Set name' })
    ).rejects.toThrow('[relic.999.effect.2] localization missing');
  });
});

describe('relic piece lore', () => {
  let domain: RelicSetDomain;
  let chineseText: TextMap;
  let englishText: TextMap;
  beforeAll(async () => {
    [domain, chineseText, englishText] = await Promise.all([
      domainForSet101(),
      loadTextMap(root, getLocaleConfig('zh-CN').textMapCode),
      loadTextMap(root, getLocaleConfig('en').textMapCode)
    ]);
  });

  it('projects the matching name, short description, and full story in each locale', async () => {
    expect(domain.pieces[0].loreSource).toMatchObject({
      kind: 'direct',
      ref: { kind: 'symbolic', key: 'RelicStoryContent_31011' }
    });

    const chinese = (await projectSet(domain, 'zh-CN', chineseText)).pieces[0];
    const english = (await projectSet(domain, 'en', englishText)).pieces[0];
    expect(chinese.name).toBe('过客的逢春木簪');
    expect(chinese.description).toContain('枯木曾作发簪');
    expect(chinese.lore).toContain('佚名之人自漫长的沉眠中醒来');
    expect(english.name).toBe("Passerby's Rejuvenated Wooden Hairstick");
    expect(english.description).toContain('A withered twig that was used as a hairstick');
    expect(english.lore).toContain('A distant and yet familiar feeling of nervousness');
    expect(chinese.lore.length).toBeGreaterThan(chinese.description.length);
    expect(english.lore.length).toBeGreaterThan(english.description.length);
  });

  it('omits the story region when upstream lore is absent', async () => {
    const withoutLore: RelicSetDomain = {
      ...domain,
      pieces: [{ ...domain.pieces[0], loreSource: undefined }, ...domain.pieces.slice(1)]
    };
    const piece = (await projectSet(withoutLore, 'zh-CN', chineseText)).pieces[0];
    expect(piece.lore).toBe('');
    const { body } = render(RelicPieceCard, { props: { piece } });
    expect(body).toContain('data-relic-slot="HEAD"');
    expect(body).not.toContain('data-relic-story-section');
    expect(body).not.toContain('data-relic-lore');
    expect(body).not.toContain('<details');
  });

  it('keeps summary information and never renders supplied story content', () => {
    const piece = {
      id: 'synthetic-piece',
      name: 'Synthetic name',
      slot: 'HEAD',
      description: 'Synthetic summary',
      lore: 'Synthetic hidden story'
    } as RelicSet['pieces'][number];
    const { body } = render(RelicPieceCard, { props: { piece } });
    expect(body).toContain(piece.name);
    expect(body).toContain(piece.description);
    expect(body).not.toContain(piece.lore);
    expect(body).not.toContain('<details');
    expect(body).not.toContain('data-relic-lore');
  });
});
