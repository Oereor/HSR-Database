import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { unstable_readConfig } from 'wrangler';
import type { PlayerProfile } from '../../src/lib/player/contract.js';

const requireWrangler = createRequire(
  createRequire(import.meta.url).resolve('wrangler/package.json')
);
const {
  Miniflare,
  Response: WorkerdResponse,
  convertV4MiniflareOptions
} = requireWrangler('miniflare');

interface PlayerHarness {
  ready: Promise<URL>;
  dispatchFetch(url: string, options?: RequestInit): Promise<Response>;
  getInspectorURL(): Promise<URL>;
  dispose(): Promise<void>;
}

export const completePlayerFixtures = [
  'phase1-player.sanitized.json',
  'compatibility-control-a.sanitized.json',
  'compatibility-control-b.sanitized.json'
] as const;

export function readEnkaFixture(name: string): Promise<string> {
  return readFile(path.join('tests/fixtures/enka', name), 'utf8');
}

export function enkaRequestUid(input: Request | string | URL): string {
  const url = new URL(typeof input === 'object' && 'url' in input ? input.url : input);
  assert.equal(url.origin, 'https://enka.network');
  return url.pathname.split('/').at(-2)!;
}

export function fullyScoredCharacters(profile: PlayerProfile): number {
  return profile.characters.filter(({ relicScore }) => {
    if (!relicScore) return false;
    const { build, pieces } = relicScore;
    const scores = Object.values(pieces);
    return (
      build.status === 'available' &&
      Number.isFinite(build.score) &&
      scores.length === 6 &&
      scores.every((piece) => piece?.status === 'available' && Number.isFinite(piece.score))
    );
  }).length;
}

export async function createPlayerHarness(
  entry: string,
  upstream: (request: Request) => Response,
  inspector = false
): Promise<PlayerHarness> {
  const config = unstable_readConfig({ config: 'wrangler.player.jsonc', env: 'acceptance' });
  const bundle = path.resolve(entry);
  const modulesRoot = path.dirname(bundle);
  const binaries = (await readdir(modulesRoot)).filter((file) => file.endsWith('.bin'));
  assert.equal(binaries.length, 1, 'expected the private quantile module in the Wrangler bundle');

  return new Miniflare(
    convertV4MiniflareOptions({
      name: config.name,
      cf: false,
      modulesRoot,
      modules: [
        { type: 'ESModule', path: bundle },
        { type: 'Data', path: path.join(modulesRoot, binaries[0]) }
      ],
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      ...(inspector ? { inspectorPort: 9230 } : {}),
      bindings: { VERSION: { id: 'local-player-version' } },
      outboundService: (request: Request) => {
        const response = upstream(request);
        return new WorkerdResponse(response.body, response);
      }
    })
  ) as PlayerHarness;
}
