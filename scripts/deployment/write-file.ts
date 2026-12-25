import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function writeFileAtomically(file: string, contents: string): Promise<void> {
  const directory = await mkdtemp(path.join(path.dirname(file), '.tmp-'));
  const temporary = path.join(directory, path.basename(file));
  try {
    await writeFile(temporary, contents, 'utf8');
    await rename(temporary, file);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
