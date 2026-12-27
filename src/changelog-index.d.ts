declare module 'virtual:changelog-index' {
  const entries: readonly import('./lib/content/changelog/manifest.js').ChangelogIndexEntry[];
  export default entries;
}

declare module '*.svx' {
  const body: import('svelte').Component;
  export default body;
}
