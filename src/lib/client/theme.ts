import { readable } from 'svelte/store';

export type ResolvedTheme = 'light' | 'dark';
export type ThemePreference = ResolvedTheme | 'system';
type ThemeState = { preference: ThemePreference; resolved: ResolvedTheme };

declare global {
  interface Window {
    hsrTheme?: {
      subscribe(listener: (state: ThemeState) => void): () => void;
      set(value: ThemePreference): void;
    };
  }
}

export const theme = readable<ThemeState>({ preference: 'dark', resolved: 'dark' }, (set) =>
  typeof window === 'undefined' ? undefined : window.hsrTheme?.subscribe(set)
);

export function setThemePreference(value: ThemePreference) {
  window.hsrTheme?.set(value);
}
