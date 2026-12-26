import type { PlayerProfile } from './contract.js';

export const PLAYER_PROFILE_CACHE_TTL_MS = 5 * 60 * 1_000;
const MAX_PROFILES = 16;

interface Flight {
  controller: AbortController;
  pending: Promise<PlayerProfile>;
  subscribers: number;
}

export function createPlayerProfileCache(options: { now?: () => number; ttlMs?: number } = {}) {
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? PLAYER_PROFILE_CACHE_TTL_MS;
  const values = new Map<string, { data: PlayerProfile; fetchedAt: number }>();
  const inFlight = new Map<string, Flight>();
  return {
    getOrLoad(
      uid: string,
      load: (signal: AbortSignal) => Promise<PlayerProfile>,
      subscriber?: AbortSignal
    ): Promise<PlayerProfile> {
      if (subscriber?.aborted) return Promise.reject(subscriber.reason);
      const cached = values.get(uid);
      if (cached) {
        values.delete(uid);
        if (now() - cached.fetchedAt < ttlMs) {
          values.set(uid, cached);
          return Promise.resolve(cached.data);
        }
      }

      let flight = inFlight.get(uid);
      if (!flight) {
        const controller = new AbortController();
        const pending = load(controller.signal)
          .then((data) => {
            if (!controller.signal.aborted) {
              values.set(uid, { data, fetchedAt: now() });
              if (values.size > MAX_PROFILES) values.delete(values.keys().next().value!);
            }
            return data;
          })
          .finally(() => {
            if (inFlight.get(uid)?.controller === controller) inFlight.delete(uid);
          });
        flight = { controller, pending, subscribers: 0 };
        inFlight.set(uid, flight);
      }
      const active = flight;
      active.subscribers++;
      return new Promise((resolve, reject) => {
        let finished = false;
        const finish = () => {
          if (finished) return false;
          finished = true;
          subscriber?.removeEventListener('abort', cancel);
          active.subscribers--;
          return true;
        };
        const cancel = () => {
          if (!finish()) return;
          reject(subscriber?.reason);
          if (active.subscribers === 0 && inFlight.get(uid) === active) {
            inFlight.delete(uid);
            active.controller.abort();
          }
        };
        subscriber?.addEventListener('abort', cancel, { once: true });
        void active.pending.then(
          (data) => {
            if (finish()) resolve(data);
          },
          (error: unknown) => {
            if (finish()) reject(error);
          }
        );
      });
    },
    clear(): void {
      for (const { controller } of inFlight.values()) controller.abort();
      values.clear();
      inFlight.clear();
    }
  };
}
