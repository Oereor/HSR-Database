import type { Component } from 'svelte';
import entries from 'virtual:changelog-index';
import type { ChangelogLocale } from './manifest.js';

export const changelogIndex = entries;

const bodyLoaders = import.meta.glob<Component>('./{zh-CN,en}/*.svx', { import: 'default' });

export async function loadChangelogBody(locale: ChangelogLocale, id: string): Promise<Component> {
  const load = bodyLoaders[`./${locale}/${id}.svx`];
  if (!load) throw new Error(`[changelog] Missing body for ${locale}/${id}`);
  return load();
}

export function formatChangelogDate(date: string, locale: ChangelogLocale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  }).format(new Date(`${date}T00:00:00Z`));
}
