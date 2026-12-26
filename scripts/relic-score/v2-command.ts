import { readFile, mkdir, writeFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { generatedRoot, siteRoot } from '../data/paths.js';
import { resolveFormalDataSource } from '../deployment/formal-source.js';
import {
  buildRatingV2Profiles,
  loadRatingV2Tables,
  assertRatingV2Profiles,
  readRatingV2PolicyInput
} from '../data/relic-rating-v2.js';
import { readDataManifest } from '../data/generated-artifacts.js';
import { readUpstreamLock } from '../deployment/lock.js';
import { stableJson } from '../data/stable-json.js';
import type { RatingV2Profiles } from '../../src/lib/relic-score/v2/profile.js';
import { loadFarmingInputs } from './farming-inputs.js';
import { createPlayerRelicScorer } from '../../src/lib/player/compute.js';
import { buildPlayerRatingData } from '../data/player-reference.js';
import type { CanonicalPlayerCharacterBuild } from '../../src/lib/player/canonical.js';
import { assertRatingV2Overrides } from '../../src/lib/relic-score/v2/overrides.js';
import type { RatingV2SourceDigests } from '../../src/lib/relic-score/v2/source-identity.js';

const candidateRoot = path.join(siteRoot, 'data/relic-score/v2');
const reviewPath = path.join(
  siteRoot,
  'docs/relic-score-feature/relic-rating-v2-profile-review.json'
);
const command = process.argv[2];
const commands = ['profiles-generate', 'review', 'validate', 'inspect', 'score'];
async function writeAtomic(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  const bytes = `${JSON.stringify(JSON.parse(stableJson(value)), null, 2)}\n`;
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
  if ((await readFile(file, 'utf8')) !== bytes)
    throw new Error('Candidate write verification failed');
}
async function loadPublishedProfiles(
  lockCommit: string,
  sourceDigests: RatingV2SourceDigests,
  sourceRoot: string
): Promise<RatingV2Profiles> {
  let manifestCommit = 'unavailable';
  let profileCommit = 'unavailable';
  try {
    const manifest = await readDataManifest();
    manifestCommit = manifest.sourceCommit;
    if (manifestCommit !== lockCommit) throw new Error('Generated manifest is not pinned');
    const profiles: unknown = JSON.parse(
      await readFile(path.join(generatedRoot, 'runtime/relic-rating-v2.json'), 'utf8')
    );
    if (profiles && typeof profiles === 'object' && 'sourceCommit' in profiles)
      profileCommit = String(profiles.sourceCommit);
    const policy = (await readRatingV2PolicyInput()).value;
    assertRatingV2Overrides(policy, manifest.routes.characters, sourceDigests);
    assertRatingV2Profiles(profiles, manifest.routes.characters, lockCommit, policy);
    return profiles;
  } catch (error) {
    throw new Error(
      `Generated Rating V2 artifacts at ${generatedRoot} failed validation against ${sourceRoot}; manifest=${manifestCommit}; profile=${profileCommit}; expected=${lockCommit}. ${error instanceof Error ? error.message : String(error)}. If generated artifacts are stale, run pnpm run prebuild with the same HSR_DATA_ROOT.`,
      { cause: error }
    );
  }
}
async function main() {
  const option = process.argv[3];
  if (
    !commands.includes(command) ||
    (['score', 'inspect'].includes(command)
      ? process.argv.length !== 4 ||
        !option.startsWith(command === 'score' ? '--input=' : '--character=')
      : process.argv.length !== 3)
  )
    throw new Error(
      `Usage: v2-command.ts ${commands.join('|')}; score --input=CANONICAL_BUILD.json; inspect --character=ID; no approve-current or skip-gate option`
    );
  const lock = await readUpstreamLock(siteRoot);
  const commit = lock.turnBasedGameData.commit;
  const { root } = await resolveFormalDataSource(lock);
  const derived = await buildRatingV2Profiles(root, await loadRatingV2Tables(root), commit);
  const blockers = derived.profiles.filter((profile) => profile.status !== 'ready');
  if (command === 'inspect') {
    const profile = derived.profiles.find(
      (profile) => profile.characterId === option.slice('--character='.length)
    );
    if (!profile) throw new Error('Unknown character');
    console.log(JSON.stringify(profile, null, 2));
    return;
  }
  if (['profiles-generate', 'review', 'validate'].includes(command)) {
    let previous: RatingV2Profiles | undefined;
    try {
      previous = JSON.parse(
        await readFile(path.join(candidateRoot, 'character-profiles.json'), 'utf8')
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const previousById = new Map(
      previous?.profiles.map((profile) => [profile.characterId, profile]) ?? []
    );
    const changed = derived.profiles
      .filter(
        (profile) => stableJson(profile) !== stableJson(previousById.get(profile.characterId))
      )
      .map((profile) => profile.characterId);
    const review = {
      sourceCommit: commit,
      sourceDigests: derived.sourceDigests,
      semanticDigest: derived.semanticDigest,
      status: blockers.length ? 'blocked' : 'ready',
      totalCharacters: derived.profiles.length,
      readyCharacters: derived.profiles
        .filter((profile) => profile.status === 'ready')
        .map((profile) => profile.characterId),
      blockedCharacters: blockers.map((profile) => profile.characterId),
      changes: {
        addedOrChanged: changed,
        removed:
          previous?.profiles
            .filter(
              (profile) =>
                !derived.profiles.some((item) => item.characterId === profile.characterId)
            )
            .map((profile) => profile.characterId) ?? []
      },
      historicalComparison: 'relic-rating-v2-v1-weight-comparison.historical.json',
      anomalies: derived.profiles.flatMap((profile) => profile.anomalies)
    };
    if (command === 'profiles-generate')
      await writeAtomic(path.join(candidateRoot, 'character-profiles.json'), derived);
    if (command !== 'validate') await writeAtomic(reviewPath, review);
    if (command === 'validate') {
      const published = await loadPublishedProfiles(commit, derived.sourceDigests, root);
      if (stableJson(published) !== stableJson(derived))
        throw new Error('Published Rating V2 profiles differ from pinned raw sources');
    }
    console.log(
      `[rating-v2] structural/semantic validation passed; ${derived.profiles.length} characters; ${blockers.length} review blocker(s); publication ${blockers.length ? 'blocked' : 'ready'}`
    );
    return;
  }
  const profiles = await loadPublishedProfiles(commit, derived.sourceDigests, root);
  const { runtime, model } = await loadFarmingInputs();
  const build = JSON.parse(
    await readFile(path.resolve(siteRoot, option.slice('--input='.length)), 'utf8')
  ) as CanonicalPlayerCharacterBuild;
  const score = createPlayerRelicScorer(runtime, buildPlayerRatingData(model.config, profiles));
  console.log(JSON.stringify(score(build), null, 2));
}

await main();
