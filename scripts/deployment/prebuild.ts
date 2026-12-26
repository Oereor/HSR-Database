import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareFormalBuild, type FormalPreparationOptions } from './formal-preparation.js';

export async function runPrebuild(options: FormalPreparationOptions = {}): Promise<void> {
  await prepareFormalBuild(options);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runPrebuild().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
