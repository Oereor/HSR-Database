import { jsonResponse, PlayerApiError, playerErrorResponse } from './errors.js';
import { type EnkaPlayerClient } from './enka/client.js';
import { playerRuntimeData, resolvePlayerProfile } from './enka/resolve.js';
import type { PlayerCharacterScorer } from '../../src/lib/server/relic-score/build-scorer.js';
import type { PlayerTraceBonuses } from '../../src/lib/player/trace-level.js';

export const playerBrowserCache = 'public, max-age=0, must-revalidate';

export interface PlayerLogEvent {
  event:
    | 'upstream_error'
    | 'rate_limit'
    | 'timeout'
    | 'decode_error'
    | 'unknown_entity'
    | 'synthesis_failure'
    | 'scoring_failure'
    | 'display_area_drift';
  code?: string;
  diagnostic?: string;
  expected?: string;
  received?: string;
  sourceId?: string;
  area?: string;
}

export interface PlayerHandlerDependencies {
  client: Pick<EnkaPlayerClient, 'fetchPlayerProfile'> & Partial<Pick<EnkaPlayerClient, 'clear'>>;
  log?: (event: PlayerLogEvent) => void;
  scoreCharacter: PlayerCharacterScorer;
  traceBonuses?: PlayerTraceBonuses;
}

export function logPlayerEvent(event: PlayerLogEvent): void {
  console.warn(JSON.stringify({ scope: 'player', ...event }));
}

function upstreamLogEvent(code: PlayerApiError['code']): PlayerLogEvent['event'] {
  if (code === 'RATE_LIMITED') return 'rate_limit';
  if (code === 'UPSTREAM_TIMEOUT') return 'timeout';
  if (code === 'UPSTREAM_INVALID_RESPONSE') return 'decode_error';
  return 'upstream_error';
}

export function readPlayerUid(url: URL): string | null {
  const values = url.searchParams.getAll('uid');
  if (values.length !== 1) return null;
  const uid = values[0].trim();
  return uid !== '' && /^\d+$/.test(uid) ? uid : null;
}

export async function handlePlayerRequest(
  request: Request,
  dependencies: PlayerHandlerDependencies,
  parsedUid?: string | null
): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse({ error: { code: 'METHOD_NOT_ALLOWED', retryable: false } }, 405, {
      Allow: 'GET',
      'Cache-Control': 'no-store'
    });
  }

  const uid = parsedUid === undefined ? readPlayerUid(new URL(request.url)) : parsedUid;
  if (uid === null) return playerErrorResponse(new PlayerApiError('INVALID_UID'));

  try {
    const fetched = await dependencies.client.fetchPlayerProfile(uid);
    const result = resolvePlayerProfile(
      fetched.profile,
      playerRuntimeData,
      fetched.metadata,
      dependencies.scoreCharacter,
      dependencies.traceBonuses
    );
    const log = dependencies.log ?? logPlayerEvent;
    for (const failure of result.scoringFailures)
      log({ event: 'scoring_failure', sourceId: failure.buildId, diagnostic: failure.diagnostic });
    for (const character of result.canonical.characters) {
      if (character.build.display.area === 'unknown')
        log({ event: 'display_area_drift', area: character.build.display.area });
      if (character.status === 'failed') log({ event: 'synthesis_failure' });
      for (const diagnostic of character.diagnostics)
        log({
          event: 'unknown_entity',
          code: diagnostic.code,
          sourceId: diagnostic.sourceId
        });
    }
    return jsonResponse(result.presentation, 200, { 'Cache-Control': playerBrowserCache });
  } catch (error) {
    const resolved =
      error instanceof PlayerApiError ? error : new PlayerApiError('UPSTREAM_UNAVAILABLE');
    (dependencies.log ?? logPlayerEvent)({
      event: upstreamLogEvent(resolved.code),
      code: resolved.code,
      ...(resolved.diagnostic === undefined ? {} : { diagnostic: resolved.diagnostic }),
      ...(resolved.expected === undefined ? {} : { expected: resolved.expected }),
      ...(resolved.received === undefined ? {} : { received: resolved.received })
    });
    return playerErrorResponse(resolved);
  }
}
