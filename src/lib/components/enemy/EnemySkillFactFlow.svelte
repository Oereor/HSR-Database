<script lang="ts">
  import GameText from '$lib/components/shared/GameText.svelte';
  import type { DecimalString } from '$lib/domain/endgame';
  import { formatExactDecimal } from '$lib/domain/decimal';
  import {
    buildEnemySkillFacts,
    groupEnemySkillFacts,
    type EnemySkillFactGroup
  } from '$lib/domain/enemy-skill-facts';
  import {
    formatEnemySkillMultipliers,
    formatEnemySkillPercent
  } from '$lib/domain/enemy-skill-format';
  import type {
    EnemySkillBounceCandidate,
    EnemySkillDamageTarget,
    EnemySkillDamageScaling,
    EnemySkillDetail,
    EnemyStatusEffect,
    EnemyStatusProperty,
    EnemyStatusTarget
  } from '$lib/domain/types';
  import type { ElementType } from '$lib/domain/elements';
  import * as m from '$lib/paraglide/messages.js';

  export let detail: EnemySkillDetail | undefined;

  const SLOT = '\uE000';
  type Target = EnemySkillDamageTarget | EnemyStatusTarget;
  interface Reading {
    value: string;
    target?: Target;
    qualifier?: string;
    timing?: 'initial' | 'subsequent';
    unitBefore?: string;
    unitAfter?: string;
    scaling?: EnemySkillDamageScaling;
    granularity?: 'per-hit';
    bounceCondition?: EnemySkillBounceCandidate['condition'];
  }
  interface FactView {
    label: string;
    statusName?: string;
    readings: Reading[];
  }

  const targetLabels = {
    primary: m.enemy_skill_target_primary,
    adjacent: m.enemy_skill_target_adjacent,
    all: m.enemy_skill_target_all,
    'each-swept': m.enemy_skill_target_each_swept,
    'enemy-side': m.enemy_skill_target_enemy_side,
    marked: m.enemy_skill_target_marked,
    'other-marked': m.enemy_skill_target_other_marked,
    'primary-and-adjacent': m.enemy_skill_target_primary_and_adjacent,
    self: m.enemy_skill_target_self,
    selected: m.enemy_skill_target_selected,
    'player-team': m.enemy_skill_target_player_team,
    'enemy-team': m.enemy_skill_target_enemy_team,
    'other-enemies': m.enemy_skill_target_other_enemies,
    summons: m.enemy_skill_target_summons,
    'selected-enemies': m.enemy_skill_target_selected_enemies,
    'selected-players': m.enemy_status_selected_players
  } satisfies Record<Target, () => string>;

  const scalingLabels = {
    attack: m.enemy_skill_attack_ratio,
    'caster-max-hp': m.enemy_skill_caster_hp_ratio,
    'target-max-hp': m.enemy_skill_target_hp_ratio
  } satisfies Record<EnemySkillDamageScaling, (args: { percent: string }) => string>;

  const bounceConditions = {
    standard: m.enemy_skill_bounce_standard,
    'special-action': m.enemy_skill_bounce_special,
    conditional: m.enemy_skill_bounce_conditional
  };

  function bounceQualifier(
    condition?: EnemySkillBounceCandidate['condition'],
    timing?: Reading['timing'],
    attackCount?: number
  ): string | undefined {
    const parts: (string | undefined)[] = [
      condition && bounceConditions[condition](),
      timing === 'initial'
        ? m.enemy_skill_bounce_initial()
        : timing === 'subsequent'
          ? m.enemy_skill_bounce_subsequent()
          : undefined,
      attackCount === undefined
        ? undefined
        : m.enemy_skill_bounce_configured_count({ count: String(attackCount) })
    ];
    return (
      parts
        .filter((part): part is string => part !== undefined)
        .reduce(
          (combined, part) =>
            combined ? m.enemy_skill_bounce_qualifier_pair({ left: combined, right: part }) : part,
          ''
        ) || undefined
    );
  }

  const elementLabels = {
    Physical: m.enemy_status_element_physical,
    Fire: m.enemy_status_element_fire,
    Ice: m.enemy_status_element_ice,
    Lightning: m.enemy_status_element_lightning,
    Wind: m.enemy_status_element_wind,
    Quantum: m.enemy_status_element_quantum,
    Imaginary: m.enemy_status_element_imaginary
  } satisfies Record<ElementType, () => string>;
  const propertyLabels = {
    attack: m.enemy_status_attack,
    defence: m.enemy_status_defence,
    speed: m.enemy_status_speed,
    'max-hp': m.enemy_status_max_hp,
    'damage-dealt': m.enemy_status_damage_dealt,
    'damage-taken': m.enemy_status_damage_taken,
    'damage-reduction': m.enemy_status_damage_reduction,
    resistance: m.enemy_status_resistance,
    'critical-rate': m.enemy_status_critical_rate,
    'critical-damage': m.enemy_status_critical_damage,
    'effect-resistance': m.enemy_status_effect_resistance
  } satisfies Record<EnemyStatusProperty['property'], () => string>;

  const periodicNames: Partial<Record<ElementType, () => string>> = {
    Lightning: m.enemy_status_shock,
    Wind: m.enemy_status_wind_shear,
    Fire: m.enemy_status_burn,
    Physical: m.enemy_status_bleed
  };

  function statusPresentation(effect: EnemyStatusEffect) {
    const name =
      effect.name ??
      (effect.kind === 'mind-control'
        ? m.enemy_status_mind_control()
        : effect.periodicDamage?.[0] && periodicNames[effect.periodicDamage[0].element]?.());
    const target =
      effect.selectionLimit === undefined
        ? targetLabels[effect.target]()
        : m.enemy_status_selection_limit({ count: String(effect.selectionLimit) });
    const condition =
      effect.condition === 'primary-shocked'
        ? m.enemy_status_primary_shocked()
        : effect.condition === 'conditional'
          ? m.enemy_skill_bounce_conditional()
          : undefined;
    const qualifier = condition
      ? m.enemy_skill_bounce_qualifier_pair({ left: target, right: condition })
      : target;
    const readings = (effect.properties ?? []).map((property) => {
      const { element, unit, value } = property;
      const noun = element
        ? m.enemy_status_element_resistance({ element: elementLabels[element]() })
        : propertyLabels[property.property]();
      const lower = value.startsWith('-');
      let label = lower
        ? m.enemy_status_property_decrease({ property: noun })
        : m.enemy_status_property_increase({ property: noun });
      if (property.granularity === 'per-layer')
        label = m.enemy_status_property_per_layer({ property: label });
      const magnitude = value.replace(/^-/, '');
      return {
        kind: 'property',
        property: property.property,
        label,
        value:
          unit === 'ratio'
            ? formatEnemySkillPercent(magnitude)
            : m.enemy_status_points({ value: formatExactDecimal(magnitude as DecimalString) })
      };
    });
    const periodic = (effect.periodicDamage ?? []).map(
      ({ ratio, fixed, completeness, granularity }) => {
        const perLayer = granularity === 'per-layer';
        const label =
          completeness === 'attack-component'
            ? perLayer
              ? m.enemy_status_periodic_layer_component()
              : m.enemy_status_periodic_component()
            : perLayer
              ? m.enemy_status_periodic_per_layer()
              : m.enemy_status_periodic();
        const scaled = m.enemy_status_damage_basis({ percent: formatEnemySkillPercent(ratio) });
        const value =
          fixed === undefined
            ? scaled
            : m.enemy_status_damage_with_fixed({ scaled, fixed: formatExactDecimal(fixed) });
        return {
          kind: 'periodic',
          label,
          value,
          completeness,
          granularity,
          scaling: 'applier-attack'
        };
      }
    );
    const layers = effect.layers;
    return {
      name,
      qualifier,
      readings: [
        ...readings,
        ...periodic,
        ...(effect.baseChance === undefined
          ? []
          : [
              {
                kind: 'chance',
                label: m.enemy_skill_base_chance(),
                value: formatEnemySkillPercent(effect.baseChance)
              }
            ]),
        ...(effect.duration
          ? [
              {
                kind: 'duration',
                label: m.enemy_status_duration(),
                value: m.enemy_status_turns({ count: String(effect.duration.turns) })
              }
            ]
          : []),
        ...(
          [
            ['initial', m.enemy_status_layer_initial],
            ['max', m.enemy_status_layer_max],
            ['perStack', m.enemy_status_layer_increment],
            ['definitionMax', m.enemy_status_layer_definition_max],
            ['applicationMax', m.enemy_status_layer_application_max]
          ] as const
        ).flatMap(([key, label]) =>
          layers?.[key] === undefined
            ? []
            : [{ kind: key, label: label(), value: String(layers[key]) }]
        )
      ]
    };
  }

  function view(group: Exclude<EnemySkillFactGroup, { kind: 'status-effect' }>): FactView {
    switch (group.kind) {
      case 'damage':
        return {
          label: m.enemy_skill_damage_multiplier(),
          readings: group.facts.map(({ target, values, scaling, granularity }) => ({
            target,
            scaling,
            granularity,
            qualifier:
              granularity === 'per-hit'
                ? target
                  ? m.enemy_skill_per_hit_target({ target: targetLabels[target]() })
                  : m.enemy_skill_per_hit()
                : target && targetLabels[target](),
            value: scalingLabels[scaling]({ percent: formatEnemySkillMultipliers(values) })
          }))
        };
      case 'bounce-damage':
        return {
          label: m.enemy_skill_bounce_damage_per_hit(),
          readings: group.facts.map(({ ratio, scaling, timing, condition, attackCount }) => ({
            value: scalingLabels[scaling]({ percent: formatEnemySkillPercent(ratio) }),
            scaling,
            timing,
            bounceCondition: condition,
            qualifier: bounceQualifier(condition, timing, attackCount)
          }))
        };
      case 'bounce-count':
        return {
          label: m.enemy_skill_bounce_attack_count(),
          readings: group.facts.map(({ attackCount, condition }) => ({
            value: String(attackCount),
            bounceCondition: condition,
            qualifier: bounceQualifier(condition)
          }))
        };
      case 'hit-energy': {
        const first = group.facts[0];
        const label =
          first.granularity === 'cast'
            ? m.enemy_skill_hit_energy()
            : m.enemy_skill_energy_per_hit();
        if (group.compact)
          return {
            label,
            readings: [
              {
                value: formatExactDecimal(first.value),
                target:
                  first.granularity === 'cast'
                    ? group.facts.length === 2
                      ? 'primary-and-adjacent'
                      : first.target
                    : undefined
              }
            ]
          };
        return {
          label,
          readings: group.facts.map((fact) => {
            const value = formatExactDecimal(fact.value);
            if (fact.granularity === 'cast')
              return {
                value,
                target: fact.target,
                qualifier: targetLabels[fact.target]()
              };
            const qualifier =
              fact.timing === 'initial'
                ? m.enemy_skill_energy_initial_hit()
                : fact.timing === 'subsequent'
                  ? m.enemy_skill_energy_subsequent_hit()
                  : undefined;
            return { value, timing: fact.timing, qualifier };
          })
        };
      }
      case 'base-chance': {
        const first = group.facts[0];
        const target = group.facts.length === 2 ? 'primary-and-adjacent' : first.target;
        return {
          label: first.statusName
            ? m.enemy_skill_named_chance({ status: SLOT })
            : m.enemy_skill_base_chance(),
          statusName: first.statusName,
          readings: [
            {
              target,
              qualifier: target && targetLabels[target](),
              value: formatEnemySkillPercent(first.value)
            }
          ]
        };
      }
      case 'energy-change': {
        const ratio = group.unit === 'max-energy-ratio';
        const [unitBefore, unitAfter] = ratio
          ? m.enemy_skill_energy_max_ratio({ percent: SLOT }).split(SLOT)
          : [];
        return {
          label:
            group.operation === 'recovery'
              ? m.enemy_skill_energy_recovery()
              : m.enemy_skill_energy_reduction(),
          readings: [
            {
              target: group.target,
              qualifier: targetLabels[group.target](),
              value: ratio ? formatEnemySkillPercent(group.value) : formatExactDecimal(group.value),
              unitBefore,
              unitAfter
            }
          ]
        };
      }
      case 'action-shift': {
        const valuesByTarget = new Map<Target | undefined, string[]>();
        for (const fact of group.facts) {
          const values = valuesByTarget.get(fact.target) ?? [];
          values.push(fact.value);
          valuesByTarget.set(fact.target, values);
        }
        return {
          label:
            group.direction === 'advance'
              ? m.enemy_skill_action_advance()
              : m.enemy_skill_action_delay(),
          readings: [...valuesByTarget].map(([target, values]) => ({
            target,
            qualifier: target && targetLabels[target](),
            value: formatEnemySkillMultipliers(values)
          }))
        };
      }
      case 'healing': {
        const candidates = new Map<
          string,
          { fact: (typeof group.facts)[number]; values: string[] }
        >();
        for (const fact of group.facts) {
          const key = JSON.stringify([fact.target, fact.scaling, fact.conditional]);
          const existing = candidates.get(key);
          if (existing) existing.values.push(fact.ratio);
          else candidates.set(key, { fact, values: [fact.ratio] });
        }
        return {
          label: m.enemy_skill_healing(),
          readings: [...candidates.values()].map(
            ({ fact: { target, scaling, conditional }, values }) => ({
              target,
              scaling,
              qualifier: conditional
                ? m.enemy_skill_conditional_target({ target: targetLabels[target]() })
                : targetLabels[target](),
              value: scalingLabels[scaling]({ percent: formatEnemySkillMultipliers(values) })
            })
          )
        };
      }
    }
  }

  $: groups = groupEnemySkillFacts(buildEnemySkillFacts(detail));
</script>

{#if groups.length}
  <div class="skill-facts" data-enemy-skill-facts>
    <h4>{m.enemy_skill_numeric_information()}</h4>
    <ul class="skill-facts__flow" role="list" data-enemy-fact-flow>
      {#each groups as group}
        {#if group.kind === 'status-effect'}
          <li class="skill-facts__group skill-facts__status" data-enemy-fact="status-effect">
            {#each group.facts as { effect }, index (effect.key)}
              {@const status = statusPresentation(effect)}
              {#if index > 0}
                <span class="skill-facts__separator">{m.enemy_status_alternative()}</span>
              {/if}
              <span
                class="skill-facts__status-instance"
                data-status-effect={effect.key}
                data-status-id={effect.statusId}
                data-status-target={effect.target}
                data-status-condition={effect.condition}
                data-status-alternative={effect.alternative}
              >
                {#if status.name}
                  <span class="skill-facts__status-name"><GameText text={status.name} /></span>
                {/if}
                <span data-fact-qualifier>{status.qualifier}</span>
                {#each status.readings as reading}
                  <span
                    class="skill-facts__part"
                    data-status-fact={reading.kind}
                    data-status-property={'property' in reading ? reading.property : undefined}
                    data-status-completeness={'completeness' in reading
                      ? reading.completeness
                      : undefined}
                    data-status-granularity={'granularity' in reading
                      ? reading.granularity
                      : undefined}
                    data-fact-scaling={'scaling' in reading ? reading.scaling : undefined}
                  >
                    <span class="skill-facts__label" data-fact-label>{reading.label}</span>
                    <strong data-fact-reading>{reading.value}</strong>
                  </span>
                {/each}
              </span>
            {/each}
          </li>
        {:else}
          {@const presentation = view(group)}
          <li
            class="skill-facts__group"
            data-enemy-fact={group.kind}
            data-enemy-skill-damage={group.kind === 'damage' ? '' : undefined}
            data-enemy-skill-hit-energy={group.kind === 'hit-energy'
              ? group.facts[0].granularity
              : undefined}
            data-enemy-skill-energy-change={group.kind === 'energy-change'
              ? group.operation
              : undefined}
            data-status-id={group.kind === 'base-chance' ? group.facts[0].statusId : undefined}
            data-base-chance={group.kind === 'base-chance' ? '' : undefined}
            data-action-shift={group.kind === 'action-shift' ? group.direction : undefined}
          >
            {#each presentation.readings as reading, index}
              {@const [before, after] = reading.qualifier
                ? m
                    .enemy_skill_qualified_fact({ value: SLOT, qualifier: reading.qualifier })
                    .split(SLOT)
                : []}
              <span
                class="skill-facts__part"
                data-fact-part
                data-damage-target={group.kind === 'damage' ? reading.target : undefined}
                data-damage-granularity={group.kind === 'damage' ? reading.granularity : undefined}
                data-fact-scaling={reading.scaling}
                data-bounce-condition={reading.bounceCondition}
                data-bounce-timing={group.kind === 'bounce-damage' ? reading.timing : undefined}
                data-action-target={group.kind === 'action-shift' ? reading.target : undefined}
                data-healing-target={group.kind === 'healing' ? reading.target : undefined}
                data-hit-energy-target={group.kind === 'hit-energy'
                  ? (reading.target ?? reading.timing)
                  : undefined}
                data-energy-target={group.kind === 'energy-change' ? reading.target : undefined}
                data-energy-unit={group.kind === 'energy-change' ? group.unit : undefined}
                data-chance-target={group.kind === 'base-chance' ? reading.target : undefined}
              >
                {#if index === 0}
                  <span class="skill-facts__label" data-fact-label>
                    {#if presentation.statusName}
                      {@const [prefix, suffix] = presentation.label.split(SLOT)}
                      {prefix}<GameText text={presentation.statusName} />{suffix}
                    {:else}
                      {presentation.label}
                    {/if}
                  </span>
                {:else if group.kind === 'hit-energy' || group.kind === 'base-chance'}
                  <span class="skill-facts__separator" aria-hidden="true"
                    >{m.enemy_skill_fact_separator()}</span
                  >
                {/if}
                <span class="skill-facts__reading" data-fact-reading>
                  {#if before}<span data-fact-qualifier>{before}</span
                    >{/if}{reading.unitBefore}<strong>{reading.value}</strong
                  >{reading.unitAfter}{#if after}<span data-fact-qualifier>{after}</span>{/if}
                </span>
              </span>
            {/each}
          </li>
        {/if}
      {/each}
    </ul>
  </div>
{/if}

<style>
  .skill-facts {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-4);
    padding-top: var(--space-4);
    border-top: 1px solid var(--border);
  }
  h4 {
    margin: 0;
    color: var(--text-primary);
    font-size: var(--font-meta-value);
    font-weight: 600;
  }
  .skill-facts__flow,
  .skill-facts__group {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    min-width: 0;
    max-width: 100%;
  }
  .skill-facts__flow {
    gap: var(--space-2) var(--space-6);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--text-secondary);
    font-size: var(--font-body);
    line-height: 1.55;
  }
  .skill-facts__group {
    gap: var(--space-1);
  }
  .skill-facts__status,
  .skill-facts__status-instance {
    gap: var(--space-1) var(--space-3);
    max-width: 100%;
    min-width: 0;
  }
  .skill-facts__status-instance {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
  }
  .skill-facts__status-name {
    color: var(--text-body);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .skill-facts__part {
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .skill-facts__label {
    color: var(--text-body);
    margin-inline-end: var(--space-1);
  }
  [data-fact-qualifier] {
    display: inline-block;
    max-width: 100%;
    font-size: var(--font-meta-value);
    white-space: break-spaces;
  }
  strong {
    color: var(--text-primary);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
</style>
