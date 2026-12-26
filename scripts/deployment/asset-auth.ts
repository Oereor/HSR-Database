import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildEnvironment } from './asset-env.js';
import { runGit, runGitCommand, type GitCommandRunner } from './git.js';
import { HSR_ASSETS_REPOSITORY } from './lock.js';

const repositoryPath = new URL(HSR_ASSETS_REPOSITORY).pathname;
const helper = `#!/bin/sh
case "$1" in
  "Username for 'https://github.com${repositoryPath}': ") printf '%s\\n' x-access-token ;;
  "Password for 'https://x-access-token@github.com${repositoryPath}': ") printf '%s\\n' "$HSR_ASSETS_TOKEN" ;;
  *) exit 1 ;;
esac
`;

export function assetGitEnvironment(env: NodeJS.ProcessEnv, askPass: string): NodeJS.ProcessEnv {
  const clean = Object.fromEntries(
    Object.entries(buildEnvironment(env)).filter(
      ([key]) =>
        !/^GIT_(?:TRACE.*|CONFIG.*|CURL_VERBOSE|DIR|COMMON_DIR|WORK_TREE|INDEX_FILE|ASKPASS|SSL_NO_VERIFY|CEILING_DIRECTORIES)$/i.test(
          key
        )
    )
  );
  const config = {
    'core.hooksPath': process.platform === 'win32' ? 'NUL' : '/dev/null',
    'credential.helper': '',
    'credential.useHttpPath': 'true',
    'http.followRedirects': 'false',
    'http.sslVerify': 'true',
    'protocol.allow': 'never',
    'protocol.https.allow': 'always'
  };
  const isolatedConfig = Object.entries(config).flatMap(([key, value], index) => [
    [`GIT_CONFIG_KEY_${index}`, key],
    [`GIT_CONFIG_VALUE_${index}`, value]
  ]);
  return {
    ...clean,
    ...Object.fromEntries(isolatedConfig),
    GIT_CONFIG_COUNT: String(Object.keys(config).length),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_CEILING_DIRECTORIES: path.dirname(path.dirname(askPass)),
    LC_ALL: 'C',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: askPass,
    HSR_ASSETS_TOKEN: env.HSR_ASSETS_TOKEN
  };
}

export async function withAssetGit<T>(
  root: string,
  repository: string,
  env: NodeJS.ProcessEnv,
  operation: (git: GitCommandRunner) => Promise<T>,
  runPrivate = runGitCommand
): Promise<T> {
  if (repository !== HSR_ASSETS_REPOSITORY) throw new Error('Unexpected HSR-Assets repository URL');
  let scratch: string | undefined;
  try {
    return await operation(async (args, cwd) => {
      const command = args[0];
      const remoteAccess =
        command === 'ls-remote' ||
        command === 'fetch' ||
        command === 'checkout' ||
        (command === 'sparse-checkout' && args[1] === 'set');
      if (!remoteAccess) return runGitCommand(args, cwd, buildEnvironment(env));

      if (command === 'ls-remote') {
        if (args.length !== 3 || args[1] !== repository || args[2] !== 'HEAD')
          throw new Error('Unexpected HSR-Assets reference query');
      } else {
        const relative = cwd && path.relative(root, path.resolve(cwd));
        if (
          !cwd ||
          !relative ||
          path.isAbsolute(relative) ||
          relative.split(path.sep).includes('..') ||
          (await runGit(['config', '--local', '--get', 'remote.origin.url'], cwd)) !== repository
        )
          throw new Error('Unexpected HSR-Assets checkout remote or path');
        if (command === 'fetch' && args.at(-2) !== 'origin')
          throw new Error('Unexpected HSR-Assets fetch destination');
      }
      if (!env.HSR_ASSETS_TOKEN?.trim())
        throw new Error('HSR_ASSETS_TOKEN is required to access the private HSR-Assets repository');
      if (!scratch) {
        await mkdir(root, { recursive: true });
        scratch = await mkdtemp(path.join(root, '.hsr-asset-auth-'));
        await writeFile(path.join(scratch, 'askpass'), helper, { mode: 0o700, flag: 'wx' });
      }
      return runPrivate(
        args,
        command === 'ls-remote' ? scratch : cwd,
        assetGitEnvironment(env, path.join(scratch, 'askpass'))
      );
    });
  } finally {
    if (scratch)
      await rm(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  }
}
