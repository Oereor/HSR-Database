import { buildEnvironment } from './asset-env.js';
import { runPnpm } from './run-pnpm.js';

await runPnpm(['exec', 'vite', 'build'], buildEnvironment());
