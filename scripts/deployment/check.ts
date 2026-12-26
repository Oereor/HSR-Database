import path from 'node:path';
import { buildEnvironment } from './asset-env.js';
import { runPnpm } from './run-pnpm.js';

async function checkScripts(env: NodeJS.ProcessEnv, messagesPrepared: boolean) {
  if (!messagesPrepared) await runPnpm(['messages:check'], env);
  await runPnpm(['exec', 'tsc', '-p', 'tsconfig.scripts.json', '--noEmit'], env);
}

export async function checkRepository(env: NodeJS.ProcessEnv, messagesPrepared = false) {
  await checkScripts(env, messagesPrepared);
  await runPnpm(['exec', 'svelte-kit', 'sync'], env);
  await runPnpm(['exec', 'svelte-check', '--tsconfig', './tsconfig.json'], env);
  await runPnpm(['check:workers'], env);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const env = buildEnvironment();
  if (process.argv[2] === '--scripts') await checkScripts(env, false);
  else await checkRepository(env);
}
