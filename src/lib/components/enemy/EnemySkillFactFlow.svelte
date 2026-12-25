<script lang="ts">
  import type { GameLabels } from '$lib/domain/game-labels';
  import { useGameLabels } from '$lib/i18n/game-labels';
  import GameText from '$lib/components/shared/GameText.svelte';
  import type { DecimalString } from '$lib/domain/endgame';
  import { formatExactDecimal } from '$lib/domain/decimal';
  import {
    buildEnemySkillFacts,
    groupEnemySkillFacts,
    presentEnemySkillResources,
    type EnemyResourceDisplayTarget,
    type EnemyResourceReading,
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
    EnemyResourceAmount,
    EnemySkillResourceFact,
    EnemyStatusEffect,
    EnemyStatusProperty,
    EnemyStatusPeriodicDamage
  } from '$lib/domain/types';
  import type { ElementType } from '$lib/domain/elements';
  import * as m from '$lib/paraglide/messages.js';

  const gameLabels = useGameLabels();

  export let detail: EnemySkillDetail | undefined;

  const SLOT = '\uE000';
  type Target = EnemySkillDamageTarget | EnemyResourceDisplayTarget;
  interface Reading {
    value: string;
    target?: Target;
    qualifier?: string;
    timing?: 'initial' | 'subsequent';
    unitBefore?: string;
    unitAfter?: string;
    scaling?: EnemySkillDamageScaling | EnemyResourceAmount['scaling'];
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
    'self-and-summons': m.enemy_skill_target_self_and_summons,
    'selected-enemies': m.enemy_skill_target_selected_enemies,
    'selected-players': m.enemy_status_selected_players
  } satisfies Record<Target, () => string>;

  const scalingLabels = {
    attack: m.enemy_skill_attack_ratio,
    'caster-max-hp': m.enemy_skill_caster_hp_ratio,
    'target-max-hp': m.enemy_skill_target_hp_ratio
  } satisfies Record<EnemySkillDamageScaling, (args: { percent: string }) => string>;

  const resourceScalings = {
    ...scalingLabels,
    'target-current-hp': m.enemy_resource_current_hp,
    'target-lost-hp': m.enemy_resource_lost_hp,
    'caster-defence': m.enemy_resource_caster_defence,
    'target-defence': m.enemy_resource_target_defence
  };

  function amountText(amount: EnemyResourceAmount, ratios?: string): string {
    if (!amount.scaling) return formatExactDecimal(amount.fixed);
    const scaled = resourceScalings[amount.scaling]({
      percent: ratios ?? formatEnemySkillPercent(amount.ratio)
    });
    if (amount.fixed === undefined) return scaled;
    const subtract = amount.fixed.startsWith('-');
    const fixed = formatExactDecimal(amount.fixed.replace(/^-/, '') as DecimalString);
    return (subtract ? m.enemy_resource_compound_minus : m.enemy_resource_compound_plus)({
      scaled,
      fixed
    });
  }

  function energyLabel(operation: 'recovery' | 'reduction' | 'set') {
    return {
      recovery: m.enemy_skill_energy_recovery,
      reduction: m.enemy_skill_energy_reduction,
      set: m.enemy_resource_energy_set
    }[operation]();
  }

  const triggerLabels = {
    'on-apply': m.enemy_resource_on_apply,
    'on-stack': m.enemy_resource_on_stack,
    'on-expire': m.enemy_resource_on_expire,
    'when-hit': m.enemy_resource_when_hit,
    'per-turn': m.enemy_resource_per_turn
  };
  const protectionLabels = {
    blocks: m.enemy_resource_blocks,
    consumption: m.enemy_resource_consumption,
    threshold: m.enemy_resource_threshold
  };
  const shieldLabels = {
    initialize: m.enemy_resource_shield_initialize,
    increase: m.enemy_resource_shield_increase,
    reduce: m.enemy_resource_shield_reduce,
    set: m.enemy_resource_shield_set,
    'set-max': m.enemy_resource_shield_set_max
  };
  const toughnessLabels = {
    reduce: m.enemy_resource_toughness_reduce,
    restore: m.enemy_resource_toughness_restore,
    set: m.enemy_resource_toughness_set
  };
  const skillPointLabels = {
    recovery: m.enemy_resource_skill_points_recovery,
    reduction: m.enemy_resource_skill_points_reduction,
    set: m.enemy_resource_skill_points_set,
    'increase-max': m.enemy_resource_skill_points_increase_max,
    'reduce-max': m.enemy_resource_skill_points_reduce_max,
    'set-max': m.enemy_resource_skill_points_set_max
  };

  function joinQualifier(left: string | undefined, right: string): string {
    return left ? m.enemy_skill_bounce_qualifier_pair({ left, right }) : right;
  }

  const officialProperties = {
    attack: 'Attack',
    defence: 'Defence',
    speed: 'Speed',
    'critical-rate': 'CriticalChance',
    'critical-damage': 'CriticalDamage',
    'effect-resistance': 'StatusResistance'
  } as const satisfies Partial<
    Record<EnemyStatusProperty['property'], keyof GameLabels['properties']>
  >;
  type Labels = GameLabels | undefined;

  function resourcePresentation(
    fact: EnemySkillResourceFact,
    display: EnemyResourceReading = { fact, target: fact.target },
    showTarget = true,
    labels?: GameLabels
  ) {
    let qualifier: string | undefined =
      showTarget && fact.kind !== 'skill-points' ? targetLabels[display.target]() : undefined;
    if (display.timing) qualifier = joinQualifier(qualifier, triggerLabels[display.timing]());
    let label: string;
    let value: string;
    switch (fact.kind) {
      case 'toughness':
        label = toughnessLabels[fact.operation]();
        value =
          fact.unit === 'points'
            ? formatExactDecimal(fact.value)
            : (fact.unit === 'max-toughness-ratio'
                ? m.enemy_resource_toughness_max_ratio
                : m.enemy_resource_toughness_current_ratio)({
                percent: formatEnemySkillPercent(fact.value)
              });
        break;
      case 'shield':
        label = shieldLabels[fact.operation]();
        value = amountText(fact.amount);
        break;
      case 'hp':
        label = fact.operation === 'set' ? m.enemy_resource_hp_set() : m.enemy_resource_hp_lose();
        value = amountText(fact.amount);
        if (fact.floor !== undefined)
          qualifier = joinQualifier(
            qualifier,
            m.enemy_resource_hp_floor({ value: formatExactDecimal(fact.floor) })
          );
        if (fact.consumesShield)
          qualifier = joinQualifier(qualifier, m.enemy_resource_consumes_shield());
        break;
      case 'healing':
        label =
          fact.trigger === 'per-turn'
            ? fact.perLayer
              ? m.enemy_resource_healing_per_layer()
              : m.enemy_resource_healing_per_turn()
            : m.enemy_skill_healing();
        value = amountText(fact.amount);
        break;
      case 'energy':
        label = energyLabel(fact.operation);
        value =
          fact.unit === 'points'
            ? formatExactDecimal(fact.value)
            : m.enemy_skill_energy_max_ratio({ percent: formatEnemySkillPercent(fact.value) });
        break;
      case 'skill-points':
        label = skillPointLabels[fact.operation]();
        value = formatExactDecimal(fact.value);
        break;
      case 'protection':
        label = protectionLabels[fact.operation]();
        value = String(fact.count);
        break;
      case 'triggered-damage':
        label = m.enemy_skill_damage_multiplier();
        value = (
          fact.scaling === 'caster-max-hp'
            ? m.enemy_resource_source_hp_ratio
            : scalingLabels[fact.scaling]
        )({
          percent: formatEnemySkillPercent(fact.ratio)
        });
        break;
      case 'dot-trigger':
        label = m.enemy_skill_dot_trigger();
        value = formatEnemySkillPercent(fact.ratio);
        qualifier = fact.element
          ? m.enemy_skill_dot_element_target({
              element: labels?.elements[fact.element] ?? elementLabels[fact.element]()
            })
          : m.enemy_skill_dot_target();
        break;
      case 'shared-damage':
        label = m.enemy_resource_shared_damage();
        value = scalingLabels.attack({ percent: formatEnemySkillPercent(fact.totalRatio) });
        qualifier = joinQualifier(qualifier, m.enemy_resource_share_per_target());
        break;
      case 'damage-transfer':
        label = m.enemy_resource_damage_transfer();
        value = formatEnemySkillPercent(fact.ratio);
        qualifier = joinQualifier(
          qualifier,
          m.enemy_resource_transfer_recipient({ target: targetLabels[fact.recipient]() })
        );
        break;
    }
    const scaling =
      'amount' in fact ? fact.amount.scaling : 'scaling' in fact ? fact.scaling : undefined;
    if (display.alternatives) {
      value = [
        ...new Set([
          value,
          ...display.alternatives.map(
            (other) => resourcePresentation(other, undefined, true, labels).value
          )
        ])
      ].join(' / ');
    }
    return { label, value, target: display.target, qualifier, scaling };
  }

  const bounceConditions = {
    standard: m.enemy_skill_bounce_standard,
    'special-action': m.enemy_skill_bounce_special
  };

  function bounceQualifier(
    condition?: EnemySkillBounceCandidate['condition'],
    timing?: Reading['timing'],
    attackCount?: number
  ): string | undefined {
    const parts: (string | undefined)[] = [
      condition && condition !== 'conditional' ? bounceConditions[condition]() : undefined,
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

  const periodicScalings = {
    'applier-attack': m.enemy_status_damage_basis,
    'applier-defence': m.enemy_status_defence_basis,
    'applier-max-hp': m.enemy_status_applier_hp_basis,
    'target-max-hp': m.enemy_skill_target_hp_ratio
  };

  function periodicPresentation(tick: EnemyStatusPeriodicDamage) {
    const { ratio, scaling, fixed, extra, cap, granularity, fixedGranularity } = tick;
    const mixed =
      fixedGranularity !== undefined || (extra !== undefined && extra.granularity !== granularity);
    const layerTerm = (value: string, layer: boolean) =>
      mixed && layer ? m.enemy_status_periodic_layer_term({ value }) : value;
    const parts: string[] = [];
    if (ratio !== undefined && scaling !== undefined)
      parts.push(
        layerTerm(
          periodicScalings[scaling]({ percent: formatEnemySkillPercent(ratio) }),
          granularity === 'per-layer'
        )
      );
    if (extra)
      parts.push(
        layerTerm(
          periodicScalings[extra.scaling]({ percent: formatEnemySkillPercent(extra.ratio) }),
          extra.granularity === 'per-layer'
        )
      );
    if (fixed !== undefined)
      parts.push(
        layerTerm(formatExactDecimal(fixed), (fixedGranularity ?? granularity) === 'per-layer')
      );
    const amount = parts.reduce(
      (scaled, value) =>
        scaled ? m.enemy_status_damage_with_fixed({ scaled, fixed: value }) : value,
      ''
    );
    return {
      kind: 'periodic',
      label:
        granularity === 'per-layer' && !mixed
          ? m.enemy_status_periodic_per_layer()
          : m.enemy_status_periodic(),
      value: cap
        ? m.enemy_status_periodic_cap({
            value: amount,
            cap: periodicScalings[cap.scaling]({ percent: formatEnemySkillPercent(cap.ratio) })
          })
        : amount,
      granularity: mixed ? 'mixed' : granularity,
      scaling
    };
  }

  function statusPresentation(
    effect: EnemyStatusEffect,
    showConditionName: boolean,
    labels: Labels
  ) {
    const name =
      effect.name ??
      (effect.kind === 'mind-control'
        ? m.enemy_status_mind_control()
        : effect.periodicDamage?.[0] && periodicNames[effect.periodicDamage[0].element]?.());
    const resources = presentEnemySkillResources(effect.resources ?? []);
    const firstResource = resources[0]?.target;
    const hasOtherReadings =
      effect.properties?.length ||
      effect.periodicDamage?.length ||
      effect.duration ||
      effect.layers ||
      effect.baseChance !== undefined;
    const displayTarget =
      !hasOtherReadings &&
      effect.selectionLimit === undefined &&
      firstResource &&
      resources.every(({ target }) => target === firstResource)
        ? firstResource
        : effect.target;
    const target =
      effect.selectionLimit === undefined
        ? targetLabels[displayTarget]()
        : m.enemy_status_selection_limit({ count: String(effect.selectionLimit) });
    const condition =
      effect.condition?.kind === 'has-status' && showConditionName && effect.conditionName
        ? (effect.condition.negated
            ? m.enemy_status_condition_without
            : m.enemy_status_condition_with)({
            target: targetLabels[effect.condition.target](),
            status: effect.conditionName
          })
        : undefined;
    const qualifier = condition
      ? m.enemy_skill_bounce_qualifier_pair({ left: target, right: condition })
      : target;
    const readings = (effect.properties ?? []).map((property) => {
      const { element, unit, value } = property;
      const propertyCode = (
        officialProperties as Partial<
          Record<EnemyStatusProperty['property'], keyof GameLabels['properties']>
        >
      )[property.property];
      const noun = element
        ? m.enemy_status_element_resistance({
            element: labels?.elements[element] ?? elementLabels[element]()
          })
        : ((propertyCode && labels?.properties[propertyCode]) ??
          propertyLabels[property.property]());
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
    const periodic = (effect.periodicDamage ?? []).map(periodicPresentation);
    const layers = effect.layers;
    return {
      name,
      qualifier,
      readings: [
        ...readings,
        ...periodic,
        ...resources.map((entry, index) => {
          const previous = resources[index - 1];
          const showTarget = entry.target !== displayTarget && previous?.target !== entry.target;
          const display =
            previous?.target === entry.target && previous.timing === entry.timing
              ? { ...entry, timing: undefined }
              : entry;
          const reading = resourcePresentation(entry.fact, display, showTarget, labels);
          return { ...reading, kind: entry.fact.kind, resource: entry.fact };
        }),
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
            ['perStack', m.enemy_status_layer_increment]
          ] as const
        ).flatMap(([key, label]) =>
          layers?.[key] === undefined
            ? []
            : [{ kind: key, label: label(), value: String(layers[key]) }]
        )
      ]
    };
  }

  function view(
    group: Exclude<EnemySkillFactGroup, { kind: 'status-effect' }>,
    labels: Labels
  ): FactView {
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
          readings: group.facts.map(
            ({ ratio, scaling, timing, condition, showCondition, attackCount }) => ({
              value: scalingLabels[scaling]({ percent: formatEnemySkillPercent(ratio) }),
              scaling,
              timing,
              bounceCondition: condition,
              qualifier: bounceQualifier(showCondition ? condition : undefined, timing, attackCount)
            })
          )
        };
      case 'bounce-count':
        return {
          label: m.enemy_skill_bounce_attack_count(),
          readings: group.facts.map(({ attackCount, condition, showCondition }) => ({
            value: String(attackCount),
            bounceCondition: condition,
            qualifier: bounceQualifier(showCondition ? condition : undefined)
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
          label: energyLabel(group.operation),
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
          { fact: (typeof group.facts)[number]; ratios: DecimalString[] }
        >();
        for (const [index, fact] of group.facts.entries()) {
          const key = JSON.stringify([
            fact.target,
            fact.scaling,
            fact.fixed,
            fact.alternativeGroup === undefined
              ? ['occurrence', index]
              : ['candidate', fact.alternativeGroup]
          ]);

          const existing = candidates.get(key);
          if (existing && fact.ratio !== undefined) existing.ratios.push(fact.ratio);
          else candidates.set(key, { fact, ratios: fact.ratio === undefined ? [] : [fact.ratio] });
        }
        return {
          label: m.enemy_skill_healing(),
          readings: [...candidates.values()].map(({ fact, ratios }) => {
            const { target, scaling } = fact;
            return {
              target,
              scaling,
              qualifier: targetLabels[target](),
              value: amountText(
                fact,
                ratios.length > 1 ? formatEnemySkillMultipliers(ratios) : undefined
              )
            };
          })
        };
      }
      case 'resource': {
        const { label, ...reading } = resourcePresentation(
          group.fact,
          {
            fact: group.fact,
            target: group.fact.target,
            alternatives: group.alternatives
          },
          true,
          labels
        );
        return { label, readings: [reading] };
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
          {@const { effect, showConditionName } = group}
          {@const status = statusPresentation(effect, showConditionName, $gameLabels)}
          <li
            class="skill-facts__group skill-facts__status"
            data-enemy-fact="status-effect"
            data-status-effect={effect.key}
            data-status-id={effect.statusId}
            data-status-target={effect.target}
            data-status-condition={effect.condition?.kind}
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
                data-resource-kind={'resource' in reading ? reading.resource.kind : undefined}
                data-resource-target={'resource' in reading ? reading.target : undefined}
                data-resource-trigger={'resource' in reading ? reading.resource.trigger : undefined}
                data-resource-condition={'resource' in reading
                  ? reading.resource.condition?.kind
                  : undefined}
                data-status-property={'property' in reading ? reading.property : undefined}
                data-status-granularity={'granularity' in reading ? reading.granularity : undefined}
                data-fact-scaling={'scaling' in reading ? reading.scaling : undefined}
              >
                <span class="skill-facts__label" data-fact-label>{reading.label}</span>
                <strong data-fact-reading>{reading.value}</strong>
                {#if 'qualifier' in reading && reading.qualifier}
                  <span data-fact-qualifier>{reading.qualifier}</span>
                {/if}
              </span>
            {/each}
          </li>
        {:else}
          {@const presentation = view(group, $gameLabels)}
          <li
            class="skill-facts__group"
            data-enemy-fact={group.kind}
            data-resource-kind={group.kind === 'resource' ? group.fact.kind : undefined}
            data-resource-target={group.kind === 'resource' ? group.fact.target : undefined}
            data-resource-condition={group.kind === 'resource'
              ? group.fact.condition?.kind
              : undefined}
            data-resource-operation={group.kind === 'resource' && 'operation' in group.fact
              ? group.fact.operation
              : undefined}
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
  .skill-facts__status {
    flex-basis: 100%;
    column-gap: var(--space-3);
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
