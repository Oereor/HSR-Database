const responseHeaders = ['cf-ray', 'cf-cache-status', 'cache-control', 'content-type'] as const;
const shaPattern = /^[0-9a-f]{40}$/;
const propagationMs = 120_000;

export type SmokeBudget = {
  signal: AbortSignal;
  remainingMs: () => number;
};

export class EdgeSmokeError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean
  ) {
    super(message);
  }
}

export function smokeFailure(
  reason: string,
  url: URL,
  retryable: boolean,
  response?: { status: number; headers: Headers }
) {
  // The probes use public paths. Omit credentials, query parameters and arbitrary headers.
  const fields = [reason, `${url.origin}${url.pathname}`];
  if (response) {
    fields.push(`HTTP ${response.status}`);
    for (const name of responseHeaders) {
      const value = response.headers.get(name);
      if (value) fields.push(`${name}=${JSON.stringify(value)}`);
    }
  }
  return new EdgeSmokeError(fields.join(' | '), retryable);
}

export function statusCanPropagate(status: number) {
  return status === 404 || status === 408 || status === 429 || status >= 500;
}

export function expectStatus(response: Response, url: URL, expected: number) {
  if (response.status !== expected)
    throw smokeFailure(
      `Expected HTTP ${expected}`,
      url,
      statusCanPropagate(response.status),
      response
    );
}

export function expectResponse(
  condition: unknown,
  message: string,
  url: URL,
  response: Response
): asserts condition {
  if (!condition) throw smokeFailure(message, url, false, response);
}

export function smokeRequest(origin: URL, timeout: number, budget?: SmokeBudget) {
  return async (path: string | URL, init?: RequestInit) => {
    const url = new URL(path, origin);
    const requestTimeout = AbortSignal.timeout(timeout);
    const signal = budget ? AbortSignal.any([budget.signal, requestTimeout]) : requestTimeout;
    try {
      return await fetch(url, { ...init, signal });
    } catch (error) {
      budget?.signal.throwIfAborted();
      if (requestTimeout.aborted) throw smokeFailure('HTTP request timed out', url, true);
      if (!(error instanceof TypeError)) throw error;
      throw smokeFailure('HTTP request failed', url, true);
    }
  };
}

export function smokeBody(response: Response, url: URL, format: 'text'): Promise<string>;
export function smokeBody(
  response: Response,
  url: URL,
  format: 'json',
  invalidJson?: string
): Promise<unknown>;
export async function smokeBody(
  response: Response,
  url: URL,
  format: 'json' | 'text',
  invalidJson = 'Expected a JSON response'
) {
  try {
    return format === 'json' ? ((await response.json()) as unknown) : await response.text();
  } catch (error) {
    if (error instanceof SyntaxError) throw smokeFailure(invalidJson, url, false, response);
    if (
      error instanceof TypeError ||
      (error instanceof DOMException && error.name === 'AbortError')
    )
      throw smokeFailure('Could not read the HTTP response body', url, true, response);
    throw error;
  }
}

export async function probeStaticVersion(
  origin: URL,
  expected: string,
  request: ReturnType<typeof smokeRequest>
) {
  const url = new URL('/_app/version.json', origin);
  url.searchParams.set('release', expected);
  const response = await request(url, { cache: 'no-store' });
  if (response.status !== 200)
    throw smokeFailure(
      `Expected static SHA ${expected}, actual unavailable`,
      url,
      statusCanPropagate(response.status),
      response
    );
  const body = (await smokeBody(
    response,
    url,
    'json',
    `Expected static SHA ${expected}, actual invalid JSON`
  )) as { version?: unknown } | null;
  if (body?.version === expected) return;
  const actual =
    typeof body?.version === 'string' && shaPattern.test(body.version) ? body.version : 'invalid';
  throw smokeFailure(
    `Unexpected static build version (expected SHA ${expected}, actual ${actual})`,
    url,
    actual !== 'invalid',
    response
  );
}

export async function retryEdgeSmoke(
  phase: 'publish' | 'rollback',
  verify: (budget: SmokeBudget) => Promise<void>
) {
  const started = performance.now();
  const remainingMs = () => Math.max(0, Math.ceil(propagationMs - (performance.now() - started)));
  const controller = new AbortController();
  const deadline = new Error(`${phase} edge smoke exceeded its ${propagationMs / 1000}s deadline`);
  const timer = setTimeout(() => controller.abort(deadline), propagationMs);
  const budget = { signal: controller.signal, remainingMs };
  let lastFailure: unknown;
  try {
    let backoff = 2_000;
    for (let attempt = 1; remainingMs() > 0; attempt++) {
      const label = `[cloudflare] ${phase} edge smoke attempt ${attempt}`;
      console.log(`${label} (${remainingMs()} ms remaining)`);
      try {
        await verify(budget);
        if (budget.signal.aborted || remainingMs() === 0) break;
        console.log(`${label} passed`);
        return;
      } catch (error) {
        console.warn(`${label} failed: ${String(error)}`);
        if (error !== deadline) lastFailure = error;
        if (budget.signal.aborted || remainingMs() === 0) break;
        if (!(error instanceof EdgeSmokeError && error.retryable)) throw error;
      }
      const waitMs = Math.min(backoff, remainingMs());
      console.log(`${label} waiting ${waitMs} ms for propagation`);
      await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
      backoff = Math.min(backoff * 2, 12_000);
    }
    const detail = lastFailure ? `: ${String(lastFailure)}` : '';
    throw new Error(deadline.message + detail, { cause: lastFailure });
  } finally {
    clearTimeout(timer);
  }
}
