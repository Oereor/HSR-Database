import type { EnemySkillResourceFact } from './types.js';

/** Identifies which readings can be alternatives. The caller must establish the path relationship. */
export function resourceCandidateKey(fact: EnemySkillResourceFact) {
  return JSON.stringify([
    fact.kind,
    fact.target,
    fact.trigger,
    'operation' in fact ? fact.operation : undefined,
    'scaling' in fact ? fact.scaling : 'amount' in fact ? fact.amount.scaling : undefined,
    'unit' in fact ? fact.unit : undefined,
    'floor' in fact ? fact.floor : undefined,
    'consumesShield' in fact && fact.consumesShield,
    'recipient' in fact ? fact.recipient : undefined,
    'perLayer' in fact && fact.perLayer,
    'element' in fact ? fact.element : undefined
  ]);
}
