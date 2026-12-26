import { describe, expect, it } from 'vitest';
import enka from '../fixtures/enka/compatibility-control-b.sanitized.json';
import runtimeJson from '../../src/lib/generated/runtime/player.json';
import ratingJson from '../../src/lib/generated/runtime/relic-rating-v2.json';
import { buildPlayerReferences } from '../../scripts/data/player-reference.js';
import { createPlayerComputer } from '../../src/lib/player/compute.js';
import type { PlayerRatingsData } from '../../src/lib/player/compute-resources.js';
import type { PlayerRuntimeData } from '../../src/lib/player/runtime-data.js';
import type { RatingV2Profiles } from '../../src/lib/relic-score/v2/profile.js';

const runtime = runtimeJson as PlayerRuntimeData;
const ratings = buildPlayerReferences(runtime, ratingJson as RatingV2Profiles).assets[1]
  .value as PlayerRatingsData;

describe('browser player computation', () => {
  it('computes all eight real showcase builds using only runtime references', async () => {
    const compute = createPlayerComputer(runtime, ratings);
    let checkpoints = 0;
    const profile = await compute(enka, String(enka.uid), async () => {
      checkpoints++;
    });
    expect(profile.characters).toHaveLength(8);
    expect(checkpoints).toBe(7);
    for (const character of profile.characters) {
      expect(character.stats.length).toBeGreaterThan(0);
      expect(character.relicScore?.algorithmVersion).toBe(3);
      expect(character.relicScore?.build.status).toBe('available');
      const pieces = Object.values(character.relicScore!.pieces);
      expect(pieces).toHaveLength(6);
      expect(
        pieces.every((piece) => piece?.status === 'available' && Number.isFinite(piece.score))
      ).toBe(true);
    }
  });

  it('keeps attributes and equipment when a rating profile is absent', async () => {
    const compute = createPlayerComputer(runtime, { ...ratings, profiles: {} });
    const profile = await compute(enka, String(enka.uid));
    expect(profile.characters[0].stats.length).toBeGreaterThan(0);
    expect(profile.characters[0].relicScore?.build).toMatchObject({
      status: 'unavailable',
      reason: 'profile-unavailable'
    });
    await expect(compute(enka, '1')).rejects.toThrow('UID');
  });
});
