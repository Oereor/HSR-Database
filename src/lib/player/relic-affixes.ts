import type { CanonicalPlayerRelic, CanonicalPlayerRelicSubAffix } from './canonical.js';
import {
  playerMainAffixValue,
  playerRuntimeKey,
  playerSubAffixValue,
  type PlayerRuntimeAffix,
  type PlayerRuntimeData,
  type PlayerRuntimeRelicIdentity
} from './runtime-data.js';

interface ResolvedAffix {
  affix: PlayerRuntimeAffix;
  value: number;
}

type ResolvedSubAffix = { source: CanonicalPlayerRelicSubAffix } & (
  ResolvedAffix | { affix: undefined; value?: undefined }
);

export interface ResolvedPlayerRelic {
  source: CanonicalPlayerRelic;
  identity?: PlayerRuntimeRelicIdentity;
  main?: ResolvedAffix;
  subAffixes: ResolvedSubAffix[];
}

/** Shared lookup and arithmetic. Each consumer decides which inputs it can use. */
export function resolvePlayerRelics(
  relics: readonly CanonicalPlayerRelic[],
  runtime: PlayerRuntimeData
): ResolvedPlayerRelic[] {
  return relics.map((source) => {
    const identity = runtime.relics[source.tid];
    if (!identity) return { source, subAffixes: [] };
    const main =
      runtime.relicMainAffixes[playerRuntimeKey(identity.mainAffixGroup, source.mainAffixId)];
    const subAffixes = source.subAffixes.map((source): ResolvedSubAffix => {
      const affix =
        runtime.relicSubAffixes[playerRuntimeKey(identity.subAffixGroup, source.affixId)];
      return affix
        ? { source, affix, value: playerSubAffixValue(affix, source.cnt, source.step ?? 0) }
        : { source, affix: undefined };
    });
    return {
      source,
      identity,
      main: main && { affix: main, value: playerMainAffixValue(main, source.level) },
      subAffixes
    };
  });
}
