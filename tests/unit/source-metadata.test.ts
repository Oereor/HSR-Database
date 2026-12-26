import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildHomepageVersionData } from '../../scripts/data/homepage';
import { localHistoryReader, refreshHomepageBaseline } from '../../scripts/data/homepage-history';
import {
  canonicalJsonDigest,
  parseGameVersion,
  readPreparedSourceMetadata
} from '../../scripts/data/source-metadata';

describe('TurnBasedGameData source metadata', () => {
  it.each([
    ['OSPRODWin4.5.0_D16320393_A16307208_L16214083', '4.5.0', '4.5'],
    ['OSPRODWin4.4.0_D15909703_A15802547_L15874300', '4.4.0', '4.4'],
    ['OSPRODWin5.0.12_D1_A2_L3', '5.0.12', '5.0'],
    ['OSPRODWin12.34.56', '12.34.56', '12.34']
  ])('从 %s 解析完整与展示版本', (subject, full, display) => {
    expect(parseGameVersion(subject)).toEqual({
      gameVersionFull: full,
      gameVersion: display
    });
  });

  it.each([
    'release 4.5.0',
    'OSPRODWin4.5',
    'OSPRODWin04.5.0_D1',
    ' OSPRODWin4.5.0_D1',
    'prefix_OSPRODWin4.5.0_D1',
    'OSPRODWin4.5.0beta'
  ])('格式变化时返回明确未知而不伪造版本：%s', (subject) => {
    expect(parseGameVersion(subject)).toEqual({
      gameVersionFull: null,
      gameVersion: null
    });
  });

  it('resolves metadata HEAD from offline evidence in a depth-one checkout', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'hsr-source-history-'));
    const repository = 'https://github.com/example/data.git';
    const source = path.join(root, 'upstream');
    const shallow = path.join(root, 'shallow');
    const git = (dir: string, ...args: string[]) =>
      execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
    const commit = (subject: string) => {
      git(source, 'add', '.');
      git(
        source,
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.test',
        'commit',
        '-qm',
        subject
      );
      return git(source, 'rev-parse', 'HEAD');
    };
    const setAvatar = (ids: number[]) =>
      writeFile(
        path.join(source, 'ExcelOutput/AvatarConfig.json'),
        JSON.stringify(ids.map((AvatarID) => ({ AvatarID })))
      );
    try {
      await mkdir(path.join(source, 'ExcelOutput'), { recursive: true });
      git(source, 'init', '-q');
      await Promise.all(
        ['AvatarConfigLD', 'EquipmentConfig', 'RelicSetConfig', 'MonsterTemplateConfig'].map(
          (name) => writeFile(path.join(source, 'ExcelOutput', `${name}.json`), '[]')
        )
      );
      await setAvatar([1]);
      const previous = commit('OSPRODWin4.6.0');
      await setAvatar([1, 2]);
      await writeFile(path.join(source, 'README.md'), 'Release notes');
      const production = commit('OSPRODWin4.7.1');
      await writeFile(path.join(source, '.gitattributes'), '* text=auto eol=lf\n');
      const firstMetadata = commit('Add attributes');
      await rm(path.join(source, 'README.md'));
      const secondMetadata = commit('Remove README');
      git(root, 'clone', '-q', '--depth=1', pathToFileURL(source).href, shallow);
      expect(git(shallow, 'rev-parse', '--is-shallow-repository')).toBe('true');
      expect(git(shallow, 'rev-list', '--count', 'HEAD')).toBe('1');
      await expect(readPreparedSourceMetadata(shallow, root)).rejects.toThrow(
        /baseline unavailable/
      );
      const pin = (sha: string) => ({ repository, commit: sha });
      const reader = localHistoryReader(source);
      git(
        source,
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.test',
        'tag',
        '-am',
        'Fixture',
        'fixture-release',
        production
      );
      await expect(reader.commit(git(source, 'rev-parse', 'fixture-release'))).rejects.toThrow(
        /commit identity/
      );
      await writeFile(
        path.join(root, 'upstream.lock.json'),
        JSON.stringify({ turnBasedGameData: pin(secondMetadata) })
      );
      const original = await refreshHomepageBaseline(root, pin(production), reader);
      const inherited = await refreshHomepageBaseline(root, pin(secondMetadata), reader);
      expect(inherited).toMatchObject({
        gameVersion: '4.7',
        versionCommit: production,
        baselineCommit: previous
      });
      expect(inherited.evidence.map(({ sha }) => sha)).toEqual([
        secondMetadata,
        firstMetadata,
        production,
        previous
      ]);
      const current = { ...original.ids, characters: ['1', '2'] };
      expect(buildHomepageVersionData(inherited, current, '4.7').additions).toEqual(
        buildHomepageVersionData(original, current, '4.7').additions
      );
      expect(await readPreparedSourceMetadata(shallow, root)).toEqual({
        sourceCommit: secondMetadata,
        sourceVersion: 'Remove README',
        versionCommit: production,
        gameVersionFull: '4.7.1',
        gameVersion: '4.7'
      });

      const file = path.join(root, 'data/homepage', `${secondMetadata}.json`);
      const valid = await readFile(file, 'utf8');
      const { digest, ...contents } = inherited;
      await writeFile(file, JSON.stringify({ ...contents, digest: digest.slice(1) }));
      await expect(readPreparedSourceMetadata(shallow, root)).rejects.toMatchObject({
        cause: expect.objectContaining({ message: expect.stringMatching(/digest mismatch/) })
      });

      const incomplete = structuredClone(contents);
      incomplete.evidence[0].metadataOnly!.after.entries.pop();
      await writeFile(
        file,
        JSON.stringify({ ...incomplete, digest: canonicalJsonDigest(incomplete) })
      );
      await expect(readPreparedSourceMetadata(shallow, root)).rejects.toMatchObject({
        cause: expect.objectContaining({ message: expect.stringMatching(/root tree identity/) })
      });
      const mismatched = structuredClone(contents);
      mismatched.evidence[0].subject = 'Different subject';
      await writeFile(
        file,
        JSON.stringify({ ...mismatched, digest: canonicalJsonDigest(mismatched) })
      );
      await expect(readPreparedSourceMetadata(shallow, root)).rejects.toThrow(
        /prepared source HEAD/
      );
      await writeFile(file, valid);

      await setAvatar([1, 2, 3]);
      const successor = commit('OSPRODWin4.8.0_fixture');
      const next = await refreshHomepageBaseline(root, pin(successor), reader);
      expect(next).toMatchObject({
        gameVersion: '4.8',
        baselineVersion: '4.7',
        baselineCommit: production
      });
      expect(next.evidence.map(({ sha }) => sha)).toEqual([
        successor,
        secondMetadata,
        firstMetadata,
        production
      ]);
      expect(next.ids.characters).toEqual(['1', '2']);

      await setAvatar([1, 2, 3, 4]);
      await writeFile(path.join(source, 'README.md'), 'Misleading update');
      const unversioned = commit(' OSPRODWin4.8.1');
      await expect(refreshHomepageBaseline(root, pin(unversioned), reader)).rejects.toThrow(
        /ExcelOutput/
      );
      await expect(
        readFile(path.join(root, 'data/homepage', `${unversioned}.json`))
      ).rejects.toMatchObject({
        code: 'ENOENT'
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 20_000);
});
