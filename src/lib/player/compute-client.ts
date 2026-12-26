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

  function startWorker(): Worker {
    const active = new Worker(new URL('./player-compute.worker.ts', import.meta.url), {
      type: 'module'
    });
    active.addEventListener('message', ({ data }: MessageEvent<PlayerComputeReply>) => {
      tasks.get(data.id)?.receive(data);
    });
    const fail = () => {
      if (worker !== active) return;
      worker = undefined;
      active.terminate();
      for (const task of tasks.values()) task.fail();
    };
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
      const post = (message: PlayerComputeRequest, transfer?: Transferable[]) =>
        active.postMessage(message, transfer ?? []);
      const cancel = () => {
        finish();
        post({ type: 'cancel', id });
        reject(signal.reason);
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
        post({ type: 'compute', id, uid, format, payload }, [payload]);
      } catch (error) {
        finish();
        reject(error);
      }
    });
}
