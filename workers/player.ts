import { proxyPlayer } from './player-proxy.js';

interface Environment {
  VERSION?: { id: string };
}

interface Context {
  waitUntil(promise: Promise<unknown>): void;
}

export default {
  fetch(request: Request, env: Environment, context: Context): Promise<Response> {
    return proxyPlayer(request, {
      cache: (caches as CacheStorage & { default: Cache }).default,
      version: env.VERSION?.id,
      waitUntil: (task) => context.waitUntil(task)
    });
  }
};
