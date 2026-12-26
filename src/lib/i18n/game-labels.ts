import { getContext, setContext } from 'svelte';
import { readable, writable, type Readable } from 'svelte/store';
import type { GameLabels } from '$lib/domain/game-labels';

const key = Symbol('game labels');
const unset = readable<GameLabels | undefined>(undefined);

export function provideGameLabels(initial: GameLabels) {
  return setContext(key, writable(initial));
}

export function useGameLabels(): Readable<GameLabels | undefined> {
  return getContext<Readable<GameLabels>>(key) ?? unset;
}
