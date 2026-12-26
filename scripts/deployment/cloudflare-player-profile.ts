import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { SourceMap } from 'node:module';
import { cpus, platform, release } from 'node:os';
import path from 'node:path';
import type { PlayerProfile } from '../../src/lib/player/contract.js';
import {
  completePlayerFixtures,
  createPlayerHarness,
  enkaRequestUid,
  fullyScoredCharacters,
  readEnkaFixture
} from './cloudflare-player-harness.js';

interface Frame {
  functionName: string;
  url: string;
  lineNumber: number;
  columnNumber: number;
}
interface CpuProfile {
  nodes: { id: number; callFrame: Frame; children?: number[] }[];
  samples: number[];
  timeDeltas: number[];
}
interface Heap {
  usedSize: number;
  backingStorageSize: number;
}

async function openInspector(url: URL) {
  url.protocol = 'http:';
  const targets = (await (await fetch(new URL('/json/list', url))).json()) as {
    url: string;
    webSocketDebuggerUrl: string;
  }[];
  const target = targets.find((entry) => entry.url.endsWith('/player.js')) ?? targets[0];
  assert.ok(target, 'expected a workerd inspector target');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve(), { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let sequence = 0;
  const replies = new Map<number, (reply: { error?: unknown; result?: unknown }) => void>();
  socket.addEventListener('message', ({ data }) => {
    const reply = JSON.parse(data);
    replies.get(reply.id)?.(reply);
    replies.delete(reply.id);
  });

  function command<T>(method: string, params?: object): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeout = setTimeout(() => {
        replies.delete(id);
        reject(new Error(`workerd inspector did not reply to ${method}`));
      }, 10_000);
      replies.set(id, (reply) => {
        clearTimeout(timeout);
        if (reply.error) reject(new Error(JSON.stringify(reply.error)));
        else resolve(reply.result as T);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  await command('Profiler.enable');
  await command('Profiler.setSamplingInterval', { interval: 100 });
  return { command, close: () => socket.close() };
}

const [bundle, output, mode = 'profile'] = process.argv.slice(2);
assert.ok(
  bundle && output && ['profile', 'process'].includes(mode),
  'Usage: cloudflare-player-profile.ts <player.js> <output-directory> [profile|process]'
);
const profiling = mode === 'profile';
const map = JSON.parse(await readFile(`${bundle}.map`, 'utf8'));
const sourceMap = new SourceMap(map);
const sourcePath = (source: string) => source.replaceAll('\\', '/').replace(/^(?:\.\.\/)+/, '');
const synthesisIndex = map.sources.findIndex((source: string) =>
  source.endsWith('/player/stat-synthesis.ts')
);
const synthesisSource = String(map.sourcesContent[synthesisIndex] ?? '').split('\n');
const displayStart = synthesisSource.findIndex((line) => line.includes('function resolvedAffix'));

function sourceFrame(frame: Frame) {
  if (!frame.url.endsWith('/player.js') || frame.lineNumber < 0) return undefined;
  const entry = sourceMap.findEntry(frame.lineNumber, frame.columnNumber);
  if (!('originalSource' in entry)) return undefined;
  return { file: sourcePath(entry.originalSource), line: entry.originalLine };
}

function stageFor(frame: Frame, source: ReturnType<typeof sourceFrame>): string | undefined {
  if (frame.functionName === '(garbage collector)') return 'gc';
  if (frame.functionName === '(idle)') return 'idle';
  if (frame.functionName === '(program)') return 'program';
  if (!source) return undefined;
  const { file, line } = source;
  if (file.endsWith('/enka/decode.ts')) return 'enka-decode';
  if (file.endsWith('/enka/adapter.ts')) return 'enka-adapt';
  if (file.endsWith('/enka/client.ts')) return 'enka-client-and-json';
  if (file.endsWith('/relic-score/normalize.ts') || file.endsWith('/v2/normalize.ts'))
    return 'normalize';
  if (file.endsWith('/player/relic-affixes.ts')) return 'resolve-relic-affixes';
  if (file.endsWith('/v2/presentation.ts')) return 'score-presentation';
  if (file.includes('relic-score/')) return 'score';
  if (file.endsWith('/player/stat-synthesis.ts'))
    return line >= displayStart ? 'player-presentation' : 'stat-synthesis';
  if (file.endsWith('/player/display-number.ts')) return 'player-presentation';
  if (file.endsWith('/_player/errors.ts')) return 'response-json';
  if (file.endsWith('workers/player.ts') || file.endsWith('workers/player-proxy.ts'))
    return 'worker-and-cache';
}

type Totals = Record<string, number>;
function add(totals: Totals, key: string, ms: number) {
  totals[key] = (totals[key] ?? 0) + ms;
}

function summarizeProfile(profile: CpuProfile, stages: Totals, hotspots: Totals): number {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node.callFrame]));
  const parents = new Map(
    profile.nodes.flatMap((node) => (node.children ?? []).map((child) => [child, node.id] as const))
  );
  let activeMs = 0;
  for (let index = 0; index < profile.samples.length; index++) {
    const sample = profile.samples[index];
    const ms = profile.timeDeltas[index] / 1000;
    let stage: string | undefined;
    for (let id: number | undefined = sample; id !== undefined; id = parents.get(id)) {
      const frame = nodes.get(id)!;
      const source = sourceFrame(frame);
      stage = stageFor(frame, source);
      if (source && stage)
        add(hotspots, `${stage} ${source.file}:${source.line + 1} ${frame.functionName}`, ms);
      if (stage) break;
    }
    add(stages, stage ?? 'unattributed', ms);
    if (stage !== 'idle' && stage !== 'program') activeMs += ms;
  }
  return activeMs;
}

function workerdProcesses(): number[] {
  if (process.platform === 'win32') {
    const result = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        '(Get-Process -Name workerd -ErrorAction SilentlyContinue).Id; exit 0'
      ],
      { encoding: 'utf8' }
    );
    return result.trim().split(/\s+/).filter(Boolean).map(Number);
  }
  return execFileSync('ps', ['-A', '-o', 'pid=,comm='], { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+workerd$/)?.[1])
    .filter((pid) => pid !== undefined)
    .map(Number);
}

function processResources(pid: number) {
  if (process.platform === 'win32') {
    const result = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `$p = Get-Process -Id ${pid}; '{0} {1}' -f $p.TotalProcessorTime.Ticks,$p.PeakWorkingSet64`
      ],
      { encoding: 'utf8' }
    );
    const [ticks, peakRssBytes] = result.trim().split(/\s+/).map(Number);
    return { cpuMs: ticks / 10_000, peakRssBytes };
  }
  const [time, rss] = execFileSync('ps', ['-p', String(pid), '-o', 'time=,rss='], {
    encoding: 'utf8'
  })
    .trim()
    .split(/\s+/);
  const seconds = time
    .split(/[:-]/)
    .map(Number)
    .reduce((total, next) => total * 60 + next, 0);
  return { cpuMs: seconds * 1000, rssBytes: Number(rss) * 1024 };
}

function distribution(values: number[]) {
  const ordered = [...values].sort((a, b) => a - b);
  const at = (percentile: number) => ordered[Math.ceil(ordered.length * percentile) - 1];
  return { count: values.length, median: at(0.5), p95: at(0.95), max: at(1) };
}

async function runFixture(fixture: string, count: number, cold: boolean) {
  const body = await readEnkaFixture(fixture);
  const expectedCharacters = fixture === 'compatibility-control-b.sanitized.json' ? 8 : 6;
  const stages: Totals = {};
  const hotspots: Totals = {};
  const activeMs: number[] = [];
  const profiles: CpuProfile[] = [];
  const heap: Heap[] = [];
  const resources: ReturnType<typeof processResources>[] = [];
  const readyMs: number[] = [];
  let fullyScored = 0;

  for (let instance = 0; instance < (cold ? count : profiling ? 1 : 3); instance++) {
    const calls = new Map<string, number>();
    const existingPids = profiling ? [] : workerdProcesses();
    const start = performance.now();
    const worker = await createPlayerHarness(
      bundle,
      (request) => {
        const uid = enkaRequestUid(request);
        calls.set(uid, (calls.get(uid) ?? 0) + 1);
        return new Response(body, { headers: { 'content-type': 'application/json' } });
      },
      profiling
    );
    let inspector: Awaited<ReturnType<typeof openInspector>> | undefined;

    async function request(index: number, verify: boolean) {
      const uid = String(100_000_000 + index);
      const response = await worker.dispatchFetch(`http://localhost/api/player/?uid=${uid}`);
      assert.equal(response.status, 200);
      assert.equal(calls.get(uid), 1, 'expected exactly one Enka fetch for this cache miss');
      if (verify) {
        if (response.headers.get('x-hsr-player-format') === 'enka-v1') {
          assert.equal(response.headers.get('x-hsr-player-cache'), 'MISS');
          assert.equal(await response.text(), body);
          return;
        }
        const profile: PlayerProfile = await response.json();
        assert.equal(profile.characters.length, expectedCharacters);
        fullyScored = fullyScoredCharacters(profile);
        assert.equal(
          fullyScored,
          expectedCharacters,
          'expected all builds and pieces to be scored'
        );
      } else {
        await response.arrayBuffer();
      }
    }

    try {
      await worker.ready;
      readyMs.push(performance.now() - start);
      if (!cold) for (let index = 0; index < 20; index++) await request(index, index === 0);
      if (profiling) {
        inspector = await openInspector(await worker.getInspectorURL());
        for (let index = 0; index < (cold ? 1 : count); index++) {
          await inspector.command('Profiler.start');
          await request(20 + index, index === 0);
          const { profile } = await inspector.command<{ profile: CpuProfile }>('Profiler.stop');
          activeMs.push(summarizeProfile(profile, stages, hotspots));
          profiles.push(profile);
        }
        heap.push(await inspector.command<Heap>('Runtime.getHeapUsage'));
      } else {
        const pids = workerdProcesses().filter((pid) => !existingPids.includes(pid));
        assert.equal(pids.length, 1, 'expected exactly one new workerd process');
        const before = processResources(pids[0]);
        for (let index = 0; index < (cold ? 1 : count); index++)
          await request(20 + index, index === 0);
        const after = processResources(pids[0]);
        activeMs.push((after.cpuMs - before.cpuMs) / (cold ? 1 : count));
        resources.push(after);
      }
    } finally {
      inspector?.close();
      await worker.dispose();
    }
  }

  const stats = distribution(activeMs);
  console.log(JSON.stringify({ fixture, cold, fullyScored, activeMs: stats }));
  return {
    fixture,
    cold,
    fullyScored,
    activeMs,
    stats,
    stages,
    hotspots,
    heap,
    resources,
    readyMs,
    profiles
  };
}

await mkdir(output, { recursive: true });
for (const fixture of completePlayerFixtures) {
  for (const cold of [true, false]) {
    const result = await runFixture(fixture, cold ? 10 : 50, cold);
    const file = path.join(output, `${fixture}.${cold ? 'cold' : 'warm'}.${mode}.json`);
    await writeFile(
      file,
      JSON.stringify({
        bundle,
        host: {
          node: process.version,
          platform: platform(),
          release: release(),
          cpu: cpus()[0]?.model
        },
        ...result
      })
    );
  }
}
