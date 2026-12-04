import { bump, counts } from './source.js';
import { revisedScenarios } from './semantics.js';
import type { HitAudit, EnergyEffect } from './semantics.js';

type RecordForCoverage = {
  revised: HitAudit;
  energyEffects: EnergyEffect[];
};
const reliableEnergy = (effect: EnergyEffect) =>
  ['maintainer-confirmed', 'derived'].includes(effect.evidence) &&
  !['zero-delta', 'unknown'].includes(effect.operation);
const order: HitAudit['status'][] = [
  'maintainer-confirmed',
  'derived-complete',
  'derived-per-impact',
  'partial',
  'candidate',
  'unresolved',
  'no-effect'
];

export function revisedCoverage(groups: RecordForCoverage[][]) {
  const status = counts();
  const zero = counts();
  const blockedBy = counts();
  const modelCases = counts();
  const revised = Object.fromEntries(
    Object.keys(revisedScenarios).map((name) => [
      name,
      { complete: 0, partialOnly: 0, completeNonzero: 0, any: 0 }
    ])
  );
  const energy = {
    configured: 0,
    candidate: 0,
    resolvedPlayer: 0,
    resolvedAndHit: 0,
    anySameBinding: 0,
    resolvedCompleteHit: 0
  };
  const numeric = { complete: 0, perImpactOnly: 0, observedPositive: 0 };
  for (const bindings of groups) {
    const hits = bindings.map((binding) => binding.revised);
    const outcomes = hits.filter((hit) => hit.scope === 'complete');
    const impact = hits.some((hit) => hit.scope === 'per-impact');
    bump(status, order.find((grade) => hits.some((hit) => hit.status === grade)) ?? 'unbound');
    if (outcomes.length) numeric.complete++;
    else if (impact) numeric.perImpactOnly++;
    if (outcomes.some((hit) => hit.status === 'maintainer-confirmed')) numeric.observedPositive++;
    for (const tag of new Set(hits.flatMap((hit) => hit.zero ?? []))) bump(zero, tag);
    for (const tag of new Set(hits.flatMap((hit) => hit.reasons))) bump(blockedBy, tag);
    if (hits.some((hit) => hit.models.some((model) => model.product !== model.embedded)))
      bump(modelCases, 'different-embedded-result');
    if (
      hits.some((hit) =>
        hit.models.some(
          (model) => model.normalized !== 'unknown' && model.product !== model.normalized
        )
      )
    )
      bump(modelCases, 'different-normalized-result');
    if (hits.some((hit) => hit.models.some((model) => model.context === 'conditional')))
      bump(modelCases, 'conditional-split');
    for (const [name, tally] of Object.entries(revised)) {
      const estimates = hits.flatMap(
        (hit) => hit.estimates[name as keyof typeof revisedScenarios] ?? []
      );
      const complete = estimates.filter((estimate) => estimate.scope === 'complete');
      if (estimates.length) tally.any++;
      if (complete.length) tally.complete++;
      else if (estimates.length) tally.partialOnly++;
      if (complete.some((estimate) => estimate.values.some((value) => !value.endsWith('=0'))))
        tally.completeNonzero++;
    }
    const effects = bindings.flatMap((binding) => binding.energyEffects);
    if (effects.length) energy.configured++;
    if (effects.some((effect) => effect.operation !== 'unknown')) energy.candidate++;
    if (effects.some(reliableEnergy)) energy.resolvedPlayer++;
    if (
      bindings.some(
        (binding) => binding.revised.scope && binding.energyEffects.some(reliableEnergy)
      )
    )
      energy.resolvedAndHit++;
    if (
      bindings.some(
        (binding) =>
          binding.revised.scope === 'complete' && binding.energyEffects.some(reliableEnergy)
      )
    )
      energy.resolvedCompleteHit++;
    if (
      bindings.some(
        (binding) => Object.keys(binding.revised.estimates).length && binding.energyEffects.length
      )
    )
      energy.anySameBinding++;
  }
  return {
    denominator: groups.length,
    status,
    zero,
    numeric,
    revised,
    energy,
    blockedBy,
    modelCases
  };
}

export function energyTotals(effects: EnergyEffect[]) {
  const taskKeys = new Set<string>();
  const operation = counts();
  const evidence = counts();
  const target = counts();
  const inputs = counts();
  let occurrences = 0;
  const seen = new Set<TaskOccurrence>();
  for (const effect of effects) {
    taskKeys.add(effect.task.file + '#' + effect.task.pointer);
    if (!seen.has(effect.task)) {
      seen.add(effect.task);
      occurrences++;
    }
    bump(operation, effect.operation + ':' + effect.unit);
    bump(evidence, effect.evidence);
    bump(target, effect.target);
    bump(inputs, effect.task.kind + ':' + (effect.field || 'unknown'));
  }
  return {
    distinctSources: taskKeys.size,
    occurrences,
    operandRows: effects.length,
    operation,
    evidence,
    target,
    inputs
  };
}
type TaskOccurrence = EnergyEffect['task'];
