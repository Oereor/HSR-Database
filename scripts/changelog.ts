import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { compile } from 'mdsvex';
import type { Plugin } from 'vite';
import {
  buildChangelogIndex,
  CHANGELOG_LOCALES,
  validateChangelogMetadata,
  type ChangelogIndexEntry,
  type ChangelogSource
} from '../src/lib/content/changelog/manifest.js';

const siteRoot = path.resolve(import.meta.dirname, '..');
const changelogRoot = path.join(siteRoot, 'src', 'lib', 'content', 'changelog');

export async function readChangelogIndex(root = changelogRoot): Promise<ChangelogIndexEntry[]> {
  const sources: ChangelogSource[] = [];
  for (const locale of CHANGELOG_LOCALES) {
    const localeRoot = path.join(root, locale);
    const entries = await readdir(localeRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.svx')) continue;
      const filename = path.join(localeRoot, entry.name);
      const source = `./${locale}/${entry.name}`;
      const compiled = await compile(await readFile(filename, 'utf8'), {
        filename,
        extension: '.svx'
      });
      const { title } = validateChangelogMetadata(compiled?.data?.fm, source);
      sources.push({ source, title });
    }
  }
  return buildChangelogIndex(sources);
}

export function changelogIndexPlugin(): Plugin {
  const moduleId = 'virtual:changelog-index';
  const resolvedId = '\0' + moduleId;
  let index: Promise<ChangelogIndexEntry[]> | undefined;

  return {
    name: 'changelog-content-contract',
    async buildStart() {
      await (index = readChangelogIndex());
    },
    resolveId(id) {
      if (id === moduleId) return resolvedId;
    },
    async load(id) {
      if (id === resolvedId) {
        return `export default ${JSON.stringify(await (index ??= readChangelogIndex()))};`;
      }
    },
    async hotUpdate({ file, modules }) {
      if (
        !file.endsWith('.svx') ||
        !file.replaceAll('\\', '/').startsWith(changelogRoot.replaceAll('\\', '/') + '/')
      )
        return;
      await (index = readChangelogIndex());
      const indexModule = this.environment.moduleGraph.getModuleById(resolvedId);
      if (indexModule) return [...modules, indexModule];
    }
  };
}
