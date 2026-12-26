import refs from '../generated/runtime/player-reference-urls.json' with { type: 'json' };
import { createPlayerComputer } from './compute.js';
import type { PlayerComputeReply, PlayerComputeRequest } from './compute-protocol.js';
import type { PlayerRatingsData, PlayerReferenceUrls } from './compute-resources.js';
import { assertPlayerRuntimeData } from './runtime-data.js';
import { PLAYER_RESPONSE_FORMAT } from './transport.js';

const referenceUrls = refs as PlayerReferenceUrls;
const scope = self as unknown as {
  addEventListener(
    type: 'message',
    listener: (message: MessageEvent<PlayerComputeRequest>) => void
  ): void;
  postMessage(reply: PlayerComputeReply): void;
};
const jobs = new Map<number, AbortController>();
let queue = Promise.resolve();
let computer: Promise<ReturnType<typeof createPlayerComputer>> | undefined;

async function readReference(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error('Player reference resource unavailable');
  return response.json();
}

function loadComputer() {
  computer ??= Promise.all([
    readReference(referenceUrls.runtime),
    readReference(referenceUrls.ratings)
  ])
    .then(([runtime, ratings]) => {
      assertPlayerRuntimeData(runtime);
      const data = ratings as PlayerRatingsData;
      if (data?.schemaVersion !== 1 || !data.profiles || !data.model)
        throw new Error('Invalid player rating resource');
      return createPlayerComputer(runtime, data);
    })
    .catch((error: unknown) => {
      computer = undefined;
      throw error;
    });
  return computer;
}

scope.addEventListener('message', ({ data }) => {
  if (data.type === 'cancel') {
    jobs.get(data.id)?.abort();
    return;
  }
  const controller = new AbortController();
  const { signal } = controller;
  const { id, uid, format, payload } = data;
  jobs.set(id, controller);
  queue = queue.then(async () => {
    let errorCode: 'UPSTREAM_INVALID_RESPONSE' | 'UPSTREAM_UNAVAILABLE' =
      'UPSTREAM_INVALID_RESPONSE';
    try {
      signal.throwIfAborted();
      if (format !== PLAYER_RESPONSE_FORMAT) throw new Error('Unrecognized player response');
      const json: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payload));
      errorCode = 'UPSTREAM_UNAVAILABLE';
      const compute = await loadComputer();
      signal.throwIfAborted();
      errorCode = 'UPSTREAM_INVALID_RESPONSE';
      const profile = await compute(json, uid, async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        signal.throwIfAborted();
      });
      if (!signal.aborted) scope.postMessage({ type: 'profile', id, profile });
    } catch {
      if (!signal.aborted) scope.postMessage({ type: 'error', id, code: errorCode });
    } finally {
      jobs.delete(id);
    }
  });
});
