import type { PlayerComputeReply, PlayerComputeRequest } from './compute-protocol.js';
import type { PlayerErrorCode, PlayerProfile } from './contract.js';

export type ComputePlayer = (
  uid: string,
  format: string | null,
  payload: ArrayBuffer,
  signal: AbortSignal
) => Promise<PlayerProfile>;

export class PlayerComputeError extends Error {
  constructor(readonly code: PlayerErrorCode) {
    super(code);
  }
}

export function createComputeClient(): ComputePlayer {
  let worker: Worker | undefined;
  let nextId = 0;
  const tasks = new Map<
    number,
    {
      receive(reply: PlayerComputeReply): void;
      fail(): void;
    }
  >();

  function stopWorker(active: Worker): void {
    if (worker !== active) return;
    worker = undefined;
    active.terminate();
    for (const task of tasks.values()) task.fail();
  }

  function startWorker(): Worker {
    const active = new Worker(new URL('./player-compute.worker.ts', import.meta.url), {
      type: 'module'
    });
    active.addEventListener('message', ({ data }: MessageEvent<PlayerComputeReply>) => {
      if (worker === active) tasks.get(data.id)?.receive(data);
    });
    const fail = () => stopWorker(active);
    active.addEventListener('error', fail);
    active.addEventListener('messageerror', fail);
    return active;
  }

  return (uid, format, payload, signal) =>
    new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const active = (worker ??= startWorker());
      const id = ++nextId;
      const finish = () => {
        tasks.delete(id);
        signal.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        finish();
        reject(signal.reason);
        try {
          active.postMessage({ type: 'cancel', id } satisfies PlayerComputeRequest);
        } catch {
          stopWorker(active);
        }
      };
      tasks.set(id, {
        receive(reply) {
          finish();
          if (reply.type === 'profile') resolve(reply.profile);
          else reject(new PlayerComputeError(reply.code));
        },
        fail() {
          finish();
          reject(new PlayerComputeError('UPSTREAM_UNAVAILABLE'));
        }
      });
      signal.addEventListener('abort', cancel, { once: true });
      try {
        active.postMessage(
          { type: 'compute', id, uid, format, payload } satisfies PlayerComputeRequest,
          [payload]
        );
      } catch (error) {
        finish();
        reject(error);
      }
    });
}
