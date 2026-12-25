import {
  gameLabelElements,
  gameLabelProperties,
  gameLabelRelicSlots,
  type GameLabels
} from '../../../src/lib/domain/game-labels.js';
import { normalizeElementType } from '../../../src/lib/domain/elements.js';
import { byId, rows, textSource, type Raw } from '../domain/shared.js';
import type { TextResolver } from '../localization.js';
import { requiredText } from './shared.js';

const sources = {
  relicSlots: { keys: gameLabelRelicSlots, table: 'RelicBaseType', field: 'BaseTypeText' },
  elements: { keys: gameLabelElements, table: 'DamageType', field: 'DamageTypeName' },
  properties: { keys: gameLabelProperties, table: 'AvatarPropertyConfig', field: 'PropertyName' }
} as const;

export function projectGameLabels(
  tables: Record<string, unknown>,
  resolver: TextResolver
): GameLabels {
  const indexes = {
    relicSlots: byId(rows(tables, 'RelicBaseType'), 'Type'),
    elements: new Map<string, Raw>(
      rows(tables, 'DamageType').map((row) => [normalizeElementType(String(row.ID)) ?? '', row])
    ),
    properties: byId(rows(tables, 'AvatarPropertyConfig'), 'PropertyType')
  };
  return Object.fromEntries(
    Object.entries(sources).map(([group, { keys, table, field }]) => [
      group,
      Object.fromEntries(
        keys.map((key) => [
          key,
          requiredText(resolver, textSource(indexes[group as keyof GameLabels].get(key)?.[field]), {
            domain: table,
            entityId: key,
            field
          })
        ])
      )
    ])
  ) as unknown as GameLabels;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function assertGameLabels(value: unknown, location: string): asserts value is GameLabels {
  if (!isRecord(value) || Object.keys(value).length !== Object.keys(sources).length)
    throw new Error(`${location}: invalid game label groups`);
  for (const [group, { keys }] of Object.entries(sources)) {
    const labels = value[group];
    if (
      !isRecord(labels) ||
      Object.keys(labels).length !== keys.length ||
      keys.some((key) => typeof labels[key] !== 'string' || !labels[key].trim())
    )
      throw new Error(`${location}: invalid game labels for ${group}`);
  }
}
