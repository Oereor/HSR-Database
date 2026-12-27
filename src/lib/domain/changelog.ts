export const CHANGELOG_READ_IDS_KEY = 'hsrarchive:changelog-read-ids';

export function readChangelogIds(
  storage: Pick<Storage, 'getItem'> | undefined
): Set<string> | null {
  try {
    const value = storage?.getItem(CHANGELOG_READ_IDS_KEY);
    if (value == null) return null;
    const ids: unknown = JSON.parse(value);
    return Array.isArray(ids) && ids.every((id) => typeof id === 'string') ? new Set(ids) : null;
  } catch {
    return null;
  }
}

export function nextUnreadChangelogId(
  orderedIds: readonly string[],
  readIds: ReadonlySet<string> | null
): string | undefined {
  return orderedIds.find((id) => !readIds?.has(id));
}

export function acknowledgeChangelogEntries(
  orderedIds: readonly string[],
  readIds: ReadonlySet<string> | null,
  displayedIds: ReadonlySet<string>
): ReadonlySet<string> | null {
  if (!displayedIds.size) return readIds;
  return new Set([...(readIds ?? orderedIds.slice(1)), ...displayedIds]);
}

export function saveChangelogIds(
  storage: Pick<Storage, 'setItem'> | undefined,
  ids: ReadonlySet<string>
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CHANGELOG_READ_IDS_KEY, JSON.stringify([...ids]));
    return true;
  } catch {
    return false;
  }
}
