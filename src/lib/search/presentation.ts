export const SEARCH_DISPLAY_BATCH = 100;

/** Preserve filters, repeated parameters and the active section on same-page searches. */
export function withSearchQuery(current: URL, query: string): URL {
  const url = new URL(current);
  if (query) url.searchParams.set('q', query);
  else url.searchParams.delete('q');
  return url;
}
