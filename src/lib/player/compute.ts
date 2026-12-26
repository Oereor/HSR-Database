import { adaptEnkaProfile } from './enka/adapter.js';
import { decodeEnkaResponse } from './enka/decode.js';
import { createRelicProbabilityEngine } from '../relic-score/farming/distribution.js';
import { profileEffectiveWeights } from '../relic-score/farming/exact-utility.js';
import { compileProbabilityModel } from '../relic-score/farming/probability-model.js';
import { buildRelicScoreReferenceData } from '../relic-score/reference.js';
import { normalizeRatingV2Build } from '../relic-score/v2/normalize.js';
import { presentRatingV2 } from '../relic-score/v2/presentation.js';
import { scoreNormalizedPlayerBuild } from '../relic-score/v2/score.js';
import type { PlayerRatingsData } from './compute-resources.js';
import type { CanonicalPlayerCharacterBuild } from './canonical.js';
import type { PlayerProfile } from './contract.js';
import { resolvePlayerRelics } from './relic-affixes.js';
import type { PlayerRuntimeData } from './runtime-data.js';
import { presentCanonicalPlayerProfile, synthesizePlayerCharacter } from './stat-synthesis.js';
import { compilePlayerTraceBonuses } from './trace-level.js';

export function createPlayerRelicScorer(runtime: PlayerRuntimeData, ratings: PlayerRatingsData) {
  const reference = buildRelicScoreReferenceData(runtime);
  const probability = createRelicProbabilityEngine(compileProbabilityModel(ratings.model, runtime));
  return (
    build: CanonicalPlayerCharacterBuild,
    relics = resolvePlayerRelics(build.relics, runtime)
  ) => {
    const normalized = normalizeRatingV2Build(build, runtime, relics);
    const input = normalized.status === 'valid' ? normalized.input : normalized.partialInput;
    const rating = ratings.profiles[build.avatarId];
    const distribution =
      rating?.status === 'ready'
        ? probability.forWeights(profileEffectiveWeights(rating))
        : undefined;
    const result = scoreNormalizedPlayerBuild(input, {
      profile: rating,
      reference,
      percentile(piece) {
        const resolved = relics.find(({ source }) => source.tid === piece.relicId)!;
        const observed = piece.substats.map((sub, index) => ({
          key: sub.key,
          value: sub.value,
          rolls: {
            affix: resolved.subAffixes[index].affix!,
            count: sub.occurrenceCount,
            step: sub.cumulativeStep
          }
        }));
        return distribution!.percentile(piece.slot, piece.mainStat.key, observed);
      }
    });
    return presentRatingV2(normalized, result);
  };
}

export function createPlayerComputer(runtime: PlayerRuntimeData, ratings: PlayerRatingsData) {
  const score = createPlayerRelicScorer(runtime, ratings);
  const traceBonuses = compilePlayerTraceBonuses(runtime);
  return async (
    decoded: unknown,
    uid: string,
    yieldBetweenCharacters: () => Promise<void> = () => Promise.resolve()
  ): Promise<PlayerProfile> => {
    const profile = adaptEnkaProfile(decodeEnkaResponse(decoded));
    if (profile.uid !== uid) throw new Error('Unexpected Enka profile UID');
    const characters = [];
    const scores: ReturnType<typeof presentRatingV2>[] = [];
    const resolvedRelics = [];
    for (const [index, build] of profile.characters.entries()) {
      if (index) await yieldBetweenCharacters();
      const relics = resolvePlayerRelics(build.relics, runtime);
      resolvedRelics.push(relics);
      characters.push(synthesizePlayerCharacter(build, runtime, relics));

      scores.push(score(build, relics));
    }
    const presentation = presentCanonicalPlayerProfile(
      { profile, characters },
      runtime,
      resolvedRelics,
      traceBonuses
    );
    return {
      ...presentation,
      characters: presentation.characters.map((character, index) => ({
        ...character,
        relicScore: scores[index]
      }))
    };
  };
}
