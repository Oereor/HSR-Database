import { createEnkaPlayerClient } from './_player/enka/client.js';
import {
  handlePlayerRequest as handleSharedPlayerRequest,
  type PlayerHandlerDependencies as SharedDependencies
} from './_player/handler.js';
import { scorePlayerCharacterBuild } from '../src/lib/server/relic-score/player.js';

const defaultEnkaClient = createEnkaPlayerClient();

export type PlayerHandlerDependencies = Partial<SharedDependencies>;

export async function handlePlayerRequest(
  request: Request,
  dependencies: PlayerHandlerDependencies = {}
): Promise<Response> {
  const response = await handleSharedPlayerRequest(request, {
    client: dependencies.client ?? defaultEnkaClient,
    scoreCharacter: dependencies.scoreCharacter ?? scorePlayerCharacterBuild,
    log: dependencies.log
  });
  if (response.status === 200) {
    response.headers.set(
      'Vercel-CDN-Cache-Control',
      'public, s-maxage=300, stale-while-revalidate=600'
    );
  }
  return response;
}

export default {
  fetch(request: Request): Promise<Response> {
    return handlePlayerRequest(request);
  }
};
