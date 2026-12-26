import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { generatedRoot } from '../data/paths.js';
import { assertRatingV2PublicationReady } from '../data/relic-rating-v2.js';
import type { RatingV2Profiles } from '../../src/lib/relic-score/v2/profile.js';
import { loadFarmingInputs, probabilityModelDigest } from './farming-inputs.js';

const { model } = await loadFarmingInputs();
console.log(
  `[relic-score/farming] validated ${model.config.modelVersion}; ${model.substats.length} substats; ${Object.keys(model.mainBySlot).length} slots; digest=${probabilityModelDigest(model.config)}`
);

const pin = process.env.HSR_EXPECTED_DATA_COMMIT;
if (pin) {
  const profiles = JSON.parse(
    await readFile(path.join(generatedRoot, 'runtime/relic-rating-v2.json'), 'utf8')
  ) as RatingV2Profiles;
  assertRatingV2PublicationReady(profiles, pin);
}
