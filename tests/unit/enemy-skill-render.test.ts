import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithGameLabels as render } from '../helpers/render-with-game-labels';
import EnemySkillDetail from '../../src/lib/components/enemy/EnemySkillDetail.svelte';
import EnemySkillSelector from '../../src/lib/components/enemy/EnemySkillSelector.svelte';
import type { EnemySkillView } from '../../src/lib/domain/enemy-view';
import { parseDecimal } from '../../scripts/data/decimal';
import { getLocale, overwriteGetLocale } from '../../src/lib/paraglide/runtime.js';
vi.mock('../../src/lib/paraglide/messages.js', async (importOriginal) => {
  const messages = await importOriginal<typeof import('../../src/lib/paraglide/messages.js')>();
  const runtime = await import('../../src/lib/paraglide/runtime.js');
  return {
    ...messages,
    enemy_skill_numeric_information: () =>
      runtime.getLocale() === 'zh-CN' ? 'fixture-heading-zh' : 'fixture-heading-en',
    enemy_skill_target_primary: () => 'fixture-primary',
    enemy_skill_qualified_fact: ({
      qualifier,
      value
    }: Parameters<typeof messages.enemy_skill_qualified_fact>[0]) =>
      runtime.getLocale() === 'zh-CN' ? `[${qualifier}] ${value}` : `${value} [${qualifier}]`
  };
});

const originalGetLocale = getLocale;
afterEach(() => overwriteGetLocale(originalGetLocale));

const skill: EnemySkillView = {
  id: 'synthetic',
  name: 'Synthetic Skill',
  description: 'Synthetic official description',
  kind: 'skill',
  tag: { code: 'synthetic', label: 'Synthetic tag', known: false },
  phases: [1],
  extraEffects: []
};
const renderSkill = (value: EnemySkillView) =>
  render(EnemySkillDetail, { props: { skill: value } }).body;
const facts = (html: string) =>
  [...html.matchAll(/<li[^>]*data-enemy-fact="[^"]+"[^>]*>[\s\S]*?<\/li>/g)].map(([fact]) => fact);
function fact(html: string, attribute: string) {
  const matches = facts(html).filter((row) => row.includes(attribute));
  expect(matches, attribute).toHaveLength(1);
  return matches[0];
}

const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

describe('enemy skill fact flow', () => {
  it.each(['zh-CN', 'en'] as const)(
    'renders branch-specific per-impact damage, a shared count and separate energy in %s',
    (locale) => {
      overwriteGetLocale(() => locale);
      const html = renderSkill({
        ...skill,
        detail: {
          bounce: [
            {
              attackCount: 5,
              condition: 'standard',
              damage: { initial: { scaling: 'attack', ratio: parseDecimal('1.2') } }
            },
            {
              attackCount: 5,
              condition: 'special-action',
              damage: { initial: { scaling: 'attack', ratio: parseDecimal('0.6') } }
            }
          ],
          hitEnergy: { kind: 'per-hit', value: parseDecimal('5') }
        }
      });
      const damage = fact(html, 'data-enemy-fact="bounce-damage"');
      const count = fact(html, 'data-enemy-fact="bounce-count"');
      const energy = fact(html, 'data-enemy-fact="hit-energy"');
      expect(damage).toContain('data-bounce-condition="standard"');
      expect(damage).toContain('data-bounce-condition="special-action"');
      expect(textOf(damage)).toContain('120%');
      expect(textOf(damage)).toContain('60%');
      expect(count).toContain('data-enemy-fact="bounce-count"');
      expect(textOf(count.match(/<strong\b[^>]*>([\s\S]*?)<\/strong>/)?.[1] ?? '')).toBe('5');
      expect(energy).toContain('data-enemy-skill-hit-energy="per-hit"');
    }
  );

  it.each(['zh-CN', 'en'] as const)(
    'renders localized atomic values and qualifiers in %s',
    (locale) => {
      overwriteGetLocale(() => locale);
      const html = renderSkill({
        ...skill,
        detail: {
          damage: [
            { target: 'primary', multipliers: [parseDecimal('1.3')], scaling: 'attack' },
            { target: 'adjacent', multipliers: [parseDecimal('1')], scaling: 'attack' },
            {
              multipliers: ['0.9', '1.1', '1.8', '2.2'].map((value) => parseDecimal(value)),
              scaling: 'attack'
            }
          ],
          hitEnergy: {
            kind: 'cast',
            rows: [
              { target: 'primary', value: parseDecimal('4.4') },
              { target: 'adjacent', value: parseDecimal('4.40') }
            ]
          },
          energyChanges: [
            { kind: 'recovery', target: 'primary', unit: 'points', value: parseDecimal('5') },
            {
              kind: 'reduction',
              target: 'all',
              unit: 'max-energy-ratio',
              value: parseDecimal('0.2')
            }
          ],
          actionShifts: [
            { kind: 'delay', ratio: parseDecimal('0.5') },
            { kind: 'advance', ratio: parseDecimal('1') }
          ]
        }
      });
      const title = locale === 'zh-CN' ? 'fixture-heading-zh' : 'fixture-heading-en';
      expect(textOf(html.match(/<h4\b[^>]*>[\s\S]*?<\/h4>/)?.[0] ?? '')).toBe(title);
      const blast = fact(html, 'data-damage-target="primary"');
      const candidates = fact(html, '90% / 110% / 180% / 220%');
      const hit = fact(html, 'data-enemy-fact="hit-energy"');
      const recovery = fact(html, 'data-enemy-skill-energy-change="recovery"');
      const reduction = fact(html, 'data-enemy-skill-energy-change="reduction"');
      const delay = fact(html, 'data-action-shift="delay"');
      const advance = fact(html, 'data-action-shift="advance"');
      expect(blast).toContain('data-damage-target="adjacent"');
      expect(blast).toContain('data-fact-scaling="attack"');
      expect(textOf(blast)).toContain('100%');
      expect(textOf(blast)).toMatch(
        locale === 'zh-CN' ? /fixture-primary.*130%/ : /130%.*fixture-primary/
      );
      expect(candidates).not.toContain('data-damage-target');
      expect(candidates).not.toContain('data-fact-qualifier');
      expect(hit).toContain('data-hit-energy-target="primary-and-adjacent"');
      expect(hit).not.toContain('data-fact-qualifier');
      expect(textOf(hit)).toContain('4.4');
      expect(recovery).toContain('data-energy-unit="points"');
      expect(textOf(recovery)).toContain('5');
      expect(reduction).toContain('data-energy-unit="max-energy-ratio"');
      expect(textOf(reduction)).toContain('20%');
      expect(textOf(reduction)).not.toContain('-20%');
      expect(delay).toContain('data-action-shift="delay"');
      expect(textOf(delay)).toContain('50%');
      expect(advance).toContain('data-action-shift="advance"');
      expect(textOf(advance)).toContain('100%');
    }
  );

  it.each(['zh-CN', 'en'] as const)(
    'preserves periodic status alternatives and units in %s',
    (locale) => {
      overwriteGetLocale(() => locale);
      const periodic = {
        element: 'Wind' as const,
        scaling: 'applier-attack' as const,
        ratio: parseDecimal('0.9'),
        granularity: 'per-layer' as const
      };
      const status = facts(
        renderSkill({
          ...skill,
          detail: {
            statusEffects: [
              {
                key: 's1',
                alternative: 'r1',
                name: 'Synthetic wind',
                target: 'primary',
                duration: { turns: 2 },
                periodicDamage: [periodic],
                layers: { max: 5 }
              },
              {
                key: 's2',
                alternative: 'r1',
                name: 'Synthetic shock',
                target: 'adjacent',
                condition: { kind: 'conditional' },
                layers: { max: 1 },
                periodicDamage: [{ ...periodic, element: 'Lightning' }]
              }
            ]
          }
        })
      ).join('');
      expect(status).toContain('data-enemy-fact="status-effect"');
      expect(status).toContain('data-status-target="primary"');
      expect(status).toContain('data-status-target="adjacent"');
      expect(status).toContain('data-status-condition="conditional"');
      expect(status.match(/data-status-granularity="per-layer"/g)).toHaveLength(2);
      expect(status).toContain('data-status-fact="duration"');
      expect(status).toContain('data-fact-scaling="applier-attack"');
      expect(textOf(status)).toContain('90%');
      expect(status.match(/data-status-fact="max"/g)).toHaveLength(1);
      expect(status.match(/data-status-alternative="r1"/g)).toHaveLength(2);
    }
  );

  it('renders named statuses with GameText and retains overlapping chance associations', () => {
    overwriteGetLocale(() => 'en');
    const html = renderSkill({
      ...skill,
      detail: {
        applications: [
          {
            statusId: 'a',
            name: '<i>Synthetic A</i>',
            target: 'primary',
            baseChance: parseDecimal('1')
          },
          {
            statusId: 'a',
            name: '<i>Synthetic A</i>',
            target: 'adjacent',
            baseChance: parseDecimal('1')
          },
          { statusId: 'b', name: 'Synthetic B', target: 'primary', baseChance: parseDecimal('1') },
          { target: 'all', baseChance: parseDecimal('0.8') }
        ]
      }
    });
    const a = fact(html, 'data-status-id="a"');
    const b = fact(html, 'data-status-id="b"');
    const anonymous = fact(html, 'data-chance-target="all"');
    expect(a).toContain('data-status-id="a"');
    expect(a).toContain('data-chance-target="primary-and-adjacent"');
    expect(a).toContain('<em>Synthetic A</em>');
    expect(textOf(a)).toContain('100%');
    expect(b).toContain('data-status-id="b"');
    expect(b).toContain('data-chance-target="primary"');
    expect(textOf(b)).toContain('100%');
    expect(anonymous).not.toContain('data-status-id');
    expect(anonymous).toContain('data-chance-target="all"');
    expect(textOf(anonymous)).toContain('80%');
  });

  it.each(['zh-CN', 'en'] as const)(
    'groups action ratios and displays healing scale in %s',
    (locale) => {
      overwriteGetLocale(() => locale);
      const n = parseDecimal;
      const [action, healing] = facts(
        renderSkill({
          ...skill,
          detail: {
            actionShifts: [
              { kind: 'delay', ratio: n('0.2'), target: 'player-team' },
              { kind: 'delay', ratio: n('0.3'), target: 'other-enemies' },
              { kind: 'delay', ratio: n('0.4'), target: 'player-team' }
            ],
            healing: [{ target: 'enemy-team', scaling: 'caster-max-hp', ratio: n('0.25') }]
          }
        })
      );
      expect(action).toContain('data-action-target="player-team"');
      expect(action).toContain('data-action-target="other-enemies"');
      expect(textOf(action)).toContain('20% / 40%');
      expect(textOf(action)).toContain('30%');
      expect(healing).toContain('data-healing-target="enemy-team"');
      expect(healing).toContain('data-fact-scaling="caster-max-hp"');
      expect(textOf(healing)).toContain('25%');
    }
  );

  it('keeps a standalone independent effect and labels different hit phases', () => {
    overwriteGetLocale(() => 'zh-CN');
    const onlyRecovery = renderSkill({
      ...skill,
      detail: {
        energyChanges: [
          { kind: 'recovery', target: 'all', unit: 'max-energy-ratio', value: parseDecimal('0.5') }
        ]
      }
    });
    expect(facts(onlyRecovery)).toHaveLength(1);
    const recovery = fact(onlyRecovery, 'data-enemy-skill-energy-change="recovery"');
    expect(recovery).toContain('data-energy-unit="max-energy-ratio"');
    expect(textOf(recovery)).toContain('50%');
    const bounce = renderSkill({
      ...skill,
      detail: {
        hitEnergy: { kind: 'per-hit', initial: parseDecimal('10'), subsequent: parseDecimal('5') }
      }
    });
    expect(facts(bounce)).toHaveLength(1);
    const hit = fact(bounce, 'data-enemy-skill-hit-energy="per-hit"');
    for (const [timing, value] of [
      ['initial', '10'],
      ['subsequent', '5']
    ]) {
      const part = hit.split('data-hit-energy-target="' + timing + '"')[1].split('</strong>')[0];
      expect(textOf(part)).toContain(value);
    }
    expect(textOf(hit)).not.toContain('·');
  });

  it('renders full healing formulas and keeps status resources attached to their owners', () => {
    const html = renderSkill({
      ...skill,
      detail: {
        healing: [
          {
            target: 'self',
            scaling: 'caster-max-hp',
            ratio: parseDecimal('0.2'),
            fixed: parseDecimal('500')
          }
        ],
        energyChanges: [
          { kind: 'set', target: 'primary', unit: 'points', value: parseDecimal('0') }
        ],
        statusEffects: [
          {
            key: 's1',
            target: 'self',
            duration: { turns: 2 },
            layers: { max: 1 },
            resources: [
              {
                target: 'self',
                kind: 'healing',
                trigger: 'per-turn',
                amount: { fixed: parseDecimal('75') }
              }
            ]
          }
        ]
      }
    });
    const rendered = facts(html);
    expect(rendered).toHaveLength(3);
    expect(rendered.find((row) => row.includes('data-enemy-skill-energy-change="set"'))).toContain(
      '>0</strong>'
    );
    const healing = rendered.find((row) => row.includes('data-enemy-fact="healing"'))!;
    expect(textOf(healing)).toMatch(/20%.*500/);
    expect(healing.match(/data-fact-part/g)).toHaveLength(1);
    const status = rendered.find((row) => row.includes('data-status-effect="s1"'))!;
    expect(status).toContain('data-resource-trigger="per-turn"');
    expect(status).toContain('data-status-fact="duration"');
    expect(status).not.toContain('data-status-fact="max"');
  });

  it('preserves the fixed addend while showing compound healing alternatives', () => {
    const reading = {
      target: 'self',
      scaling: 'caster-max-hp',
      fixed: parseDecimal('500'),
      conditional: true,
      alternativeGroup: 1
    } as const;
    const html = renderSkill({
      ...skill,
      detail: {
        healing: [
          { ...reading, ratio: parseDecimal('0.2') },
          { ...reading, ratio: parseDecimal('0.3') },
          {
            ...reading,
            alternativeGroup: undefined,
            fixed: parseDecimal('400'),
            ratio: parseDecimal('0.1')
          }
        ]
      }
    });
    const [healing] = facts(html);
    expect(textOf(healing)).toMatch(/20% \/ 30%.*500/);
    expect(textOf(healing)).toMatch(/10%.*400/);
    expect(healing.match(/data-healing-target=/g)).toHaveLength(2);
  });

  it('renders identical periodic readings for the same localized status once', () => {
    const tick = {
      statusId: '280150203',
      target: 'self',
      condition: { kind: 'conditional' },
      resources: [
        {
          target: 'self',
          kind: 'healing',
          trigger: 'per-turn',
          amount: { fixed: parseDecimal('75') }
        }
      ]
    } as const;
    const html = renderSkill({
      ...skill,
      detail: {
        statusEffects: [
          { ...tick, equivalentApplication: 1, key: 's1', resources: [...tick.resources] },
          { ...tick, equivalentApplication: 1, key: 's2', resources: [...tick.resources] }
        ]
      }
    });
    const unrelated = renderSkill({
      ...skill,
      detail: {
        statusEffects: [
          { ...tick, key: 's1', resources: [...tick.resources] },
          { ...tick, key: 's2', resources: [...tick.resources] }
        ]
      }
    });
    expect(facts(unrelated)).toHaveLength(2);
    expect(facts(html)).toHaveLength(1);
    expect(html).toContain('data-resource-trigger="per-turn"');
  });

  it.each([
    undefined,
    { damage: [], applications: [], actionShifts: [] },
    {
      applications: [
        { target: 'primary' as const, baseChance: parseDecimal('0.5') },
        { target: 'primary' as const, baseChance: parseDecimal('0.8') }
      ]
    }
  ])('omits the numeric title and flow when facts have no visible association (%j)', (detail) => {
    const html = renderSkill({ ...skill, detail });
    expect(html).not.toContain('data-enemy-skill-facts');
    expect(html).not.toContain('<h4');
    expect(html).toContain(skill.description);
  });
});

describe('enemy skill selector and header', () => {
  const damageType = { element: 'Wind', name: 'Synthetic element' };

  it('keeps an aria-hidden icon slot in every native button', () => {
    const body = render(EnemySkillSelector, {
      props: {
        skills: [
          { ...skill, damageType },
          { ...skill, id: 'unlabelled', name: 'Long synthetic skill name' }
        ],
        selectedSkillId: skill.id,
        onSelect: () => undefined
      }
    }).body;
    const buttons = [...body.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button[0]).toContain('type="button"');
      expect(button[1]).toMatch(/class="enemy-skill-selector__icon[^"]*" aria-hidden="true"/);
    }
    expect(buttons[0][0]).toContain('aria-checked="true"');
    expect(buttons[0][1]).toContain('data-icon-kind="element"');
    expect(buttons[1][0]).toContain('aria-checked="false"');
    expect(buttons[1][1]).not.toContain('data-icon-kind');
  });

  it('places the type and element metadata after the skill name', () => {
    const body = renderSkill({ ...skill, damageType });
    const header = body.match(/<header[^>]*>([\s\S]*?)<\/header>/)![1];
    expect(header).toContain(damageType.name);
    expect(header.indexOf('</h3>')).toBeLessThan(header.indexOf('data-skill-effect='));
    expect(header.indexOf('data-skill-effect=')).toBeLessThan(
      header.indexOf('data-icon-kind="element"')
    );
    expect(body.match(/data-icon-kind="element"/g)).toHaveLength(1);
  });

  it('renders a type without an attribute placeholder', () => {
    const header = renderSkill(skill).match(/<header[^>]*>([\s\S]*?)<\/header>/)![1];
    expect(header).toContain('data-skill-effect="synthetic"');
    expect(header).not.toContain('data-icon-kind');
  });
});
