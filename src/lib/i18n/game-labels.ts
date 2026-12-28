import { getContext, setContext } from 'svelte';
import { writable, type Readable } from 'svelte/store';
import type { PageGameLabels } from '$lib/domain/game-labels';

export const gameLabelsContext = Symbol('game labels');

export function provideGameLabels(initial: PageGameLabels) {
  return setContext(gameLabelsContext, writable(initial));
}

export function useGameLabels(): Readable<PageGameLabels> {
  const labels = getContext<Readable<PageGameLabels> | undefined>(gameLabelsContext);
  if (!labels) throw new Error('GameLabels context is missing');
  return labels;
}
