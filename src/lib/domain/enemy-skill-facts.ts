import { decimalEquals } from './decimal';
import type { DecimalString } from './endgame';
import type {
  EnemySkillBounceCandidate,
  EnemySkillBounceHit,
  EnemySkillDamageTarget,
  EnemySkillDamageScaling,
  EnemySkillDetail,
  EnemySkillEnergyChange,
  EnemySkillEnergyTarget,
  EnemySkillHitEnergy,
  EnemySkillEffectTarget,
  EnemySkillHealing,
  EnemySkillResourceFact,
  EnemyStatusEffect,
  EnemyStatusTarget
} from './types';

type DamageFact = Readonly<{
  kind: 'damage';
  target?: EnemySkillDamageTarget;
  values: readonly DecimalString[];
  scaling: EnemySkillDamageScaling;
  granularity?: 'per-hit';
}>;

type HitFact = Readonly<{ kind: 'hit-energy'; value: DecimalString }> &
  (
    | Readonly<{ granularity: 'cast'; target: EnemySkillEnergyTarget }>
    | Readonly<{ granularity: 'per-hit'; timing?: 'initial' | 'subsequent' }>
  );

type ChanceFact = Readonly<{
  kind: 'base-chance';
  statusId?: string;
  statusName?: string;
  target?: EnemySkillDamageTarget;
  value: DecimalString;
}>;

type EnergyFact = Readonly<
  Omit<EnemySkillEnergyChange, 'kind'> & {
    kind: 'energy-change';
    operation: EnemySkillEnergyChange['kind'];
  }
>;

type ActionFact = Readonly<{
  kind: 'action-shift';
  direction: 'advance' | 'delay';
  value: DecimalString;
  target?: EnemySkillEffectTarget;
}>;

type HealingFact = Readonly<EnemySkillHealing & { kind: 'healing' }>;

type BounceCondition = EnemySkillBounceCandidate['condition'];
type BounceDamageFact = Readonly<
  EnemySkillBounceHit & {
    kind: 'bounce-damage';
    condition?: BounceCondition;
    showCondition?: boolean;
    attackCount?: number;
    timing?: 'initial' | 'subsequent';
  }
>;
type BounceCountFact = Readonly<{
  kind: 'bounce-count';
  attackCount: number;
  condition?: BounceCondition;
  showCondition?: boolean;
}>;

type StatusEffectFact = Readonly<{
  kind: 'status-effect';
  effect: EnemyStatusEffect;
  showConditionName: boolean;
}>;

export type EnemySkillFact =
  | DamageFact
  | HitFact
  | ChanceFact
  | EnergyFact
  | ActionFact
  | HealingFact
  | { kind: 'resource'; fact: EnemySkillResourceFact }
  | BounceDamageFact
  | BounceCountFact
  | StatusEffectFact;

export type EnemySkillFactGroup =
  | { kind: 'damage'; facts: readonly DamageFact[] }
  | { kind: 'hit-energy'; facts: readonly HitFact[]; compact: boolean }
  | { kind: 'base-chance'; facts: readonly ChanceFact[] }
  | EnergyFact
  | { kind: 'action-shift'; direction: ActionFact['direction']; facts: readonly ActionFact[] }
  | { kind: 'healing'; facts: readonly HealingFact[] }
  | { kind: 'resource'; fact: EnemySkillResourceFact; alternatives?: EnemySkillResourceFact[] }
  | { kind: 'bounce-damage'; facts: readonly BounceDamageFact[] }
  | { kind: 'bounce-count'; facts: readonly BounceCountFact[] }
  | StatusEffectFact;

export type EnemyResourceDisplayTarget = EnemyStatusTarget | 'self-and-summons';

export function resourceCandidateKey(fact: EnemySkillResourceFact) {
  const semantics = 'operation' in fact ? fact.operation : undefined;
  return JSON.stringify([
    fact.kind,
    fact.target,
    fact.trigger,
    semantics,
    'scaling' in fact ? fact.scaling : 'amount' in fact ? fact.amount.scaling : undefined,
    'unit' in fact ? fact.unit : undefined,
    'floor' in fact ? fact.floor : undefined,
    'consumesShield' in fact && fact.consumesShield,
    'recipient' in fact ? fact.recipient : undefined,
    'perLayer' in fact && fact.perLayer,
    'element' in fact ? fact.element : undefined
  ]);
}

export type EnemyResourceReading = {
  fact: EnemySkillResourceFact;
  target: EnemyResourceDisplayTarget;
  timing?: NonNullable<EnemySkillResourceFact['trigger']>;
  alternatives?: EnemySkillResourceFact[];
};

export function presentEnemySkillResources(
  facts: readonly EnemySkillResourceFact[]
): EnemyResourceReading[] {
  const consumed = new Set<EnemySkillResourceFact>();
  const readings: EnemyResourceReading[] = [];
  for (const fact of facts) {
    if (consumed.has(fact)) continue;
    let target: EnemyResourceDisplayTarget = fact.target;
    if (
      (fact.target === 'self' || fact.target === 'summons') &&
      fact.sharedOperation !== undefined
    ) {
      const counterpart = fact.target === 'self' ? 'summons' : 'self';
      const peer = facts.find(
        (other) =>
          other.target === counterpart &&
          other.sharedOperation === fact.sharedOperation &&
          JSON.stringify(other) === JSON.stringify({ ...fact, target: counterpart })
      );
      if (peer) {
        target = 'self-and-summons';
        consumed.add(peer);
      }
    }
    const member =
      fact.alternativeGroup === undefined
        ? undefined
        : facts.find(
            (other) =>
              other !== fact &&
              other.alternativeGroup === fact.alternativeGroup &&
              resourceCandidateKey(other) === resourceCandidateKey(fact)
          );
    if (member) consumed.add(member);
    readings.push({ fact, target, ...(member ? { alternatives: [member] } : {}) });
  }
  for (const reading of readings) {
    const { fact, target } = reading;
    if (!fact.trigger || (fact.kind === 'healing' && fact.trigger === 'per-turn')) continue;
    if (
      readings.some(
        (other) =>
          other.target === target &&
          other.fact.kind === fact.kind &&
          other.fact.trigger !== fact.trigger
      )
    )
      reading.timing = fact.trigger;
  }
  return readings;
}

function bounceFacts(candidates: readonly EnemySkillBounceCandidate[]): EnemySkillFact[] {
  if (!candidates.length) return [];
  const commonCount = candidates.every(
    ({ attackCount }) => attackCount === candidates[0].attackCount
  );
  const damage: BounceDamageFact[] = [];
  const counts: BounceCountFact[] = [];
  for (const candidate of candidates) {
    const { attackCount, damage: hit } = candidate;
    const varies = candidates.some(
      (other) =>
        other.attackCount !== attackCount || JSON.stringify(other.damage) !== JSON.stringify(hit)
    );
    const { condition } = candidate;
    if (hit) {
      const scope = { condition, showCondition: varies, ...(!commonCount ? { attackCount } : {}) };
      damage.push({
        ...hit.initial,
        ...scope,
        kind: 'bounce-damage',
        ...(hit.subsequent ? { timing: 'initial' } : {})
      });
      if (hit.subsequent)
        damage.push({ ...hit.subsequent, ...scope, kind: 'bounce-damage', timing: 'subsequent' });
    } else if (!commonCount)
      counts.push({ kind: 'bounce-count', attackCount, condition, showCondition: varies });
  }
  if (commonCount) counts.push({ kind: 'bounce-count', attackCount: candidates[0].attackCount });
  return [...damage, ...counts];
}

function hitFacts(energy: EnemySkillHitEnergy | undefined): HitFact[] {
  if (!energy) return [];
  if (energy.kind === 'cast')
    return energy.rows.map((row) => ({ ...row, kind: 'hit-energy', granularity: 'cast' }));
  if ('value' in energy)
    return [{ kind: 'hit-energy', granularity: 'per-hit', value: energy.value }];
  return [
    { kind: 'hit-energy', granularity: 'per-hit', timing: 'initial', value: energy.initial },
    { kind: 'hit-energy', granularity: 'per-hit', timing: 'subsequent', value: energy.subsequent }
  ];
}

function chanceFacts(applications: NonNullable<EnemySkillDetail['applications']>): ChanceFact[] {
  const distinct: ChanceFact[] = [];
  for (const { name, baseChance, statusId, target } of applications) {
    const position = distinct.findIndex(
      (fact) =>
        fact.statusId === statusId &&
        fact.target === target &&
        (statusId !== undefined || (!fact.statusName && !name)) &&
        decimalEquals(fact.value, baseChance)
    );
    const fact: ChanceFact = {
      kind: 'base-chance',
      statusId,
      statusName: name,
      target,
      value: baseChance
    };
    if (position < 0) distinct.push(fact);
    else if (name && !distinct[position].statusName) distinct[position] = fact;
  }
  if (distinct.every(({ value }) => decimalEquals(value, distinct[0].value))) return distinct;
  return distinct.filter(
    (fact) =>
      !!fact.statusName ||
      (!!fact.target && distinct.filter(({ target }) => target === fact.target).length === 1)
  );
}

function statusFacts(effects: readonly EnemyStatusEffect[]): StatusEffectFact[] {
  const visible = effects.flatMap(({ layers, ...effect }) => {
    const activeLayers = {
      ...(layers?.initial && layers.initial !== 1 ? { initial: layers.initial } : {}),
      ...(layers?.max && layers.max !== 1 ? { max: layers.max } : {}),
      ...(layers?.perStack && layers.perStack !== 1 ? { perStack: layers.perStack } : {})
    };
    if (Object.keys(activeLayers).length) return [{ ...effect, layers: activeLayers }];
    return effect.baseChance !== undefined ||
      effect.duration ||
      effect.properties?.length ||
      effect.periodicDamage?.length ||
      effect.resources?.length
      ? [effect]
      : [];
  });
  const values = (effect: EnemyStatusEffect) =>
    JSON.stringify([
      effect.baseChance,
      effect.duration,
      effect.properties,
      effect.periodicDamage,
      effect.resources,
      effect.layers
    ]);
  const displayed = new Set<string>();
  return visible
    .filter((effect) => {
      if (effect.equivalentApplication === undefined) return true;
      const key = JSON.stringify([
        effect.equivalentApplication,
        effect.statusId,
        effect.kind,
        effect.target,
        effect.selectionLimit,
        effect.condition,
        effect.alternative,
        values(effect)
      ]);
      if (displayed.has(key)) return false;
      displayed.add(key);
      return true;
    })
    .map((effect) => ({
      kind: 'status-effect',
      effect,
      showConditionName:
        effect.condition?.kind === 'has-status' &&
        !!effect.conditionName &&
        visible.some(
          (other) =>
            other !== effect &&
            other.target === effect.target &&
            other.statusId === effect.statusId &&
            other.kind === effect.kind &&
            (effect.statusId !== undefined ||
              effect.kind !== undefined ||
              (effect.resources?.some((fact) =>
                other.resources?.some(
                  (peer) => fact.kind === peer.kind && fact.target === peer.target
                )
              ) ??
                false) ||
              (effect.alternative !== undefined && effect.alternative === other.alternative)) &&
            other.condition?.kind === 'has-status' &&
            JSON.stringify(other.condition) !== JSON.stringify(effect.condition) &&
            values(other) !== values(effect)
        )
    }));
}

export function buildEnemySkillFacts(detail?: EnemySkillDetail): readonly EnemySkillFact[] {
  if (!detail) return [];
  return [
    ...(detail.damage ?? [])
      .filter(({ multipliers }) => multipliers.length)
      .map(({ target, multipliers, scaling, granularity }): DamageFact => ({
        kind: 'damage',
        target,
        values: [...multipliers],
        scaling,
        ...(granularity ? { granularity } : {})
      })),
    ...bounceFacts(detail.bounce ?? []),
    ...hitFacts(detail.hitEnergy),
    ...(detail.energyChanges ?? []).map(({ kind, ...rest }): EnergyFact => ({
      ...rest,
      kind: 'energy-change',
      operation: kind
    })),
    ...chanceFacts(detail.applications ?? []),
    ...statusFacts(detail.statusEffects ?? []),
    ...(detail.resources ?? []).map((fact): EnemySkillFact => ({ kind: 'resource', fact })),
    ...(detail.actionShifts ?? []).map(({ kind, ratio, target }): ActionFact => ({
      kind: 'action-shift',
      direction: kind,
      value: ratio,
      ...(target ? { target } : {})
    })),
    ...(detail.healing ?? []).map((healing): HealingFact => ({ ...healing, kind: 'healing' }))
  ];
}

function isBlastPair(left?: EnemySkillDamageTarget, right?: EnemySkillDamageTarget): boolean {
  return (
    (left === 'primary' && right === 'adjacent') || (left === 'adjacent' && right === 'primary')
  );
}

function compactHit(facts: readonly HitFact[]): boolean {
  const [first, second] = facts;
  if (facts.length === 1)
    return first.granularity === 'per-hit'
      ? first.timing === undefined
      : first.target === 'primary' || first.target === 'all';
  if (facts.length !== 2 || !decimalEquals(first.value, second.value)) return false;
  if (first.granularity === 'cast' && second.granularity === 'cast')
    return isBlastPair(first.target, second.target);
  return (
    first.granularity === 'per-hit' &&
    second.granularity === 'per-hit' &&
    first.timing === 'initial' &&
    second.timing === 'subsequent'
  );
}

export function groupEnemySkillFacts(
  facts: readonly EnemySkillFact[]
): readonly EnemySkillFactGroup[] {
  const groups: EnemySkillFactGroup[] = [];
  for (const fact of facts) {
    const previous = groups.at(-1);
    switch (fact.kind) {
      case 'damage':
        if (previous?.kind === 'damage' && previous.facts[0].target && fact.target)
          previous.facts = [...previous.facts, fact];
        else groups.push({ kind: 'damage', facts: [fact] });
        break;
      case 'hit-energy': {
        if (previous?.kind === 'hit-energy' && previous.facts[0].granularity === fact.granularity) {
          previous.facts = [...previous.facts, fact];
          previous.compact = compactHit(previous.facts);
        } else groups.push({ kind: 'hit-energy', facts: [fact], compact: compactHit([fact]) });
        break;
      }
      case 'base-chance': {
        const first =
          previous?.kind === 'base-chance' && previous.facts.length === 1
            ? previous.facts[0]
            : undefined;
        if (
          previous?.kind === 'base-chance' &&
          first?.statusId &&
          first.statusName &&
          fact.statusId === first.statusId &&
          fact.statusName &&
          isBlastPair(first.target, fact.target) &&
          decimalEquals(first.value, fact.value)
        )
          previous.facts = [first, fact];
        else groups.push({ kind: 'base-chance', facts: [fact] });
        break;
      }
      case 'action-shift':
        if (previous?.kind === 'action-shift' && previous.direction === fact.direction)
          previous.facts = [...previous.facts, fact];
        else groups.push({ kind: 'action-shift', direction: fact.direction, facts: [fact] });
        break;
      case 'resource':
        if (
          previous?.kind === 'resource' &&
          fact.fact.alternativeGroup !== undefined &&
          previous.fact.alternativeGroup === fact.fact.alternativeGroup &&
          resourceCandidateKey(previous.fact) === resourceCandidateKey(fact.fact)
        )
          previous.alternatives = [...(previous.alternatives ?? []), fact.fact];
        else groups.push(fact);
        break;
      case 'healing':
        if (previous?.kind === 'healing') previous.facts = [...previous.facts, fact];
        else groups.push({ kind: 'healing', facts: [fact] });
        break;
      case 'bounce-damage':
        if (previous?.kind === 'bounce-damage') previous.facts = [...previous.facts, fact];
        else groups.push({ kind: 'bounce-damage', facts: [fact] });
        break;
      case 'bounce-count':
        if (previous?.kind === 'bounce-count') previous.facts = [...previous.facts, fact];
        else groups.push({ kind: 'bounce-count', facts: [fact] });
        break;
      default:
        groups.push(fact);
    }
  }
  return groups;
}
