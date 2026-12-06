import type { EnemySkillDetailDomain } from '../../src/lib/domain/neutral.js';
import type { Enemy, EnemySkillBinding, EnemySkillDetail } from '../../src/lib/domain/types.js';
import type { EnemySkillEnergyAudit } from './enemy-skill-energy.js';

function visibleBindings(value: unknown) {
  const bindings = new Map<
    string,
    { monsterId: string; binding: EnemySkillBinding; active: boolean }
  >();
  if (!Array.isArray(value)) return bindings;
  const enemies = value as Enemy[];
  for (const enemy of enemies) {
    if (!enemy?.template || !enemy.monsters) continue;
    const active = new Set(
      enemy.skillDefinitions.filter(({ kind }) => kind === 'skill').map(({ id }) => id)
    );
    for (const monster of enemy.monsters) {
      const visible = new Set(monster.skillPhases.flatMap(({ skillIds }) => skillIds));
      for (const binding of monster.skills)
        if (visible.has(binding.id))
          bindings.set(`${enemy.template.monsterTemplateId}:${monster.monsterId}:${binding.id}`, {
            monsterId: monster.monsterId,
            binding,
            active: active.has(binding.id)
          });
    }
  }
  return bindings;
}

export function enemySkillNumericValues(detail?: EnemySkillDetail | EnemySkillDetailDomain) {
  return {
    hitEnergy: detail?.hitEnergy,
    energyChanges: detail?.energyChanges,
    damage: detail?.damage,
    applications: detail?.applications?.map(({ baseChance, statusId, target }) => ({
      baseChance,
      statusId,
      target
    })),
    actionShifts: detail?.actionShifts,
    healing: detail?.healing,
    resources: detail?.resources,
    bounce: detail?.bounce,
    statusEffects: detail?.statusEffects?.map((effect) => {
      const numeric = { ...effect } as import('../../src/lib/domain/types.js').EnemyStatusEffect;
      delete numeric.name;
      delete numeric.conditionName;
      return numeric;
    })
  };
}

export function assertEnemySkillNumericParity(base: unknown, candidate: unknown): void {
  const right = visibleBindings(candidate);
  for (const [key, { binding }] of visibleBindings(base)) {
    const other = right.get(key);
    if (!other) continue;
    if (
      JSON.stringify(enemySkillNumericValues(binding.detail)) !==
      JSON.stringify(enemySkillNumericValues(other.binding.detail))
    )
      throw new Error(`Cross-locale structural mismatch in enemy skill numeric facts for ${key}`);
  }
}

export function summarizeEnemySkillEnergy(
  locales: ReadonlyArray<{ locale: string; enemies: readonly Enemy[] }>,
  evidence: ReadonlyMap<string, EnemySkillEnergyAudit>
) {
  type Bindings = ReturnType<typeof visibleBindings>;
  const inventory = locales.map(({ locale, enemies }) => ({
    locale,
    bindings: visibleBindings(enemies)
  }));
  const union = new Map(inventory.flatMap(({ bindings }) => [...bindings]));
  const intersection = new Map(
    [...union].filter(([key]) => inventory.every(({ bindings }) => bindings.has(key)))
  );

  function summarize(bindings: Bindings) {
    const counts = {
      denominator: bindings.size,
      complete: 0,
      perHit: 0,
      recovery: 0,
      reduction: 0,
      independent: 0,
      coexist: 0,
      zeroExplicit: 0,
      zeroDerived: 0,
      noHitEffect: 0,
      unresolvedHit: 0,
      activeOrdinaryHit: { denominator: 0, complete: 0, perHit: 0 },
      hitReasons: {} as Record<string, number>,
      changeReasons: {} as Record<string, number>
    };
    for (const { monsterId, binding, active } of bindings.values()) {
      const audit = evidence.get(`${monsterId}:${binding.id}`);
      const hits = binding.detail?.hitEnergy;
      const changes = binding.detail?.energyChanges ?? [];
      const ordinaryAttack = active && audit?.ordinaryHit;
      if (ordinaryAttack) counts.activeOrdinaryHit.denominator++;
      if (hits?.kind === 'cast') {
        counts.complete++;
        if (ordinaryAttack) counts.activeOrdinaryHit.complete++;
      } else if (hits?.kind === 'per-hit') {
        counts.perHit++;
        if (ordinaryAttack) counts.activeOrdinaryHit.perHit++;
      } else if (audit?.hitStatus === 'zero-explicit') counts.zeroExplicit++;
      else if (audit?.hitStatus === 'zero-derived') counts.zeroDerived++;
      else if (audit?.hitStatus === 'no-effect') counts.noHitEffect++;
      else counts.unresolvedHit++;

      if (changes.some(({ kind }) => kind === 'recovery')) counts.recovery++;
      if (changes.some(({ kind }) => kind === 'reduction')) counts.reduction++;
      if (changes.length) {
        counts.independent++;
        if (hits) counts.coexist++;
      }
      for (const reason of audit?.hitReasons ?? ['binding'])
        counts.hitReasons[reason] = (counts.hitReasons[reason] ?? 0) + 1;
      for (const reason of audit?.changeReasons ?? [])
        counts.changeReasons[reason] = (counts.changeReasons[reason] ?? 0) + 1;
    }
    return counts;
  }

  return {
    locales: Object.fromEntries(
      inventory.map(({ locale, bindings }) => [locale, summarize(bindings)])
    ),
    union: summarize(union),
    intersection: summarize(intersection)
  };
}
