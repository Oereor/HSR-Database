import { readFileSync } from 'node:fs';
import type { GameLabels } from '../../src/lib/domain/game-labels';

export function readGameLabels(locale: 'zh-CN' | 'en'): GameLabels {
  return JSON.parse(
    readFileSync(`src/lib/generated/views/${locale}/catalogs/game-labels.json`, 'utf8')
  ) as GameLabels;
}
