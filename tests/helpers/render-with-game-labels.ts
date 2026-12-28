import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { readable } from 'svelte/store';
import { gameLabelsContext } from '../../src/lib/i18n/game-labels';
import { syntheticGameLabels } from './game-label-fixture';

export const renderWithGameLabels = ((
  component: Component<Record<string, unknown>>,
  options?: { props?: Record<string, unknown>; context?: Map<unknown, unknown> }
) => {
  const context = new Map(options?.context);
  context.set(gameLabelsContext, readable(syntheticGameLabels()));
  return render(component, { ...options, context });
}) as typeof render;
