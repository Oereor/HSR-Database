import { readRaw } from './raw.js';

/** Share immutable parsed configuration within one build or validation pass. */
export function createEndgameConfigLoader(root: string) {
  const files = new Map<string, Promise<Record<string, unknown> | undefined>>();
  return (file: string) => {
    let result = files.get(file);
    if (!result) {
      result = readRaw<Record<string, unknown>>(root, file).catch((error) => {
        if (error.cause?.code === 'ENOENT') return undefined;
        throw error;
      });
      files.set(file, result);
    }
    return result;
  };
}
