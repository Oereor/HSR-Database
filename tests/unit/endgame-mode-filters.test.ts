import { describe, expect, it } from 'vitest';
import {
  matchesOccurrenceMode,
  readOccurrenceModes,
  toggleOccurrenceMode,
  writeOccurrenceModes
} from '../../src/lib/domain/endgame-mode-filters';
import { ENDGAME_MODES } from '../../src/lib/domain/endgame-view';

describe('occurrence mode selection', () => {
  it('treats missing and unsupported modes as implicit all and matches the union of valid modes', () => {
    for (const query of ['', 'mode=&mode=all&mode=MOC&mode=moc,pf']) {
      const selected = readOccurrenceModes(new URLSearchParams(query));
      expect(selected.size).toBe(0);
      expect(ENDGAME_MODES.every((mode) => matchesOccurrenceMode(selected, mode))).toBe(true);
    }
    const selected = readOccurrenceModes(
      new URLSearchParams('mode=as&mode=&mode=moc&mode=as&mode=x')
    );
    expect([...selected]).toEqual(['moc', 'as']);
    expect(ENDGAME_MODES.filter((mode) => matchesOccurrenceMode(selected, mode))).toEqual([
      'moc',
      'as'
    ]);
  });

  it('retains explicit all in canonical order without losing unrelated URL state', () => {
    const url = new URL(
      'https://example.org/en/search/?q=A%20B&monster=123&mode=x&x=3&x=4&page=2#where'
    );
    const original = url.href;
    const selected = [...ENDGAME_MODES]
      .reverse()
      .reduce(
        (previous, mode) => toggleOccurrenceMode(previous, mode),
        readOccurrenceModes(url.searchParams)
      );
    const next = writeOccurrenceModes(url, selected);
    expect(next.searchParams.getAll('mode')).toEqual(['moc', 'pf', 'as', 'aa']);
    expect(next.pathname).toBe(url.pathname);
    expect(next.hash).toBe(url.hash);
    expect([...next.searchParams].filter(([key]) => key !== 'mode')).toEqual(
      [...url.searchParams].filter(([key]) => key !== 'mode')
    );
    expect(url.href).toBe(original);
    const cleared = writeOccurrenceModes(next, toggleOccurrenceMode(selected, undefined));
    expect(cleared.searchParams.has('mode')).toBe(false);
    expect(selected.size).toBe(4);
  });

  it('returns to implicit all when toggling off the last explicit choice', () => {
    const url = new URL('https://example.org/?mode=aa&mode=aa');
    const selected = readOccurrenceModes(url.searchParams);
    expect(selected.size).toBe(1);
    expect(matchesOccurrenceMode(selected, 'as')).toBe(false);
    const deselected = toggleOccurrenceMode(selected, 'aa');
    expect(writeOccurrenceModes(url, deselected).search).toBe('');
    expect(matchesOccurrenceMode(deselected, 'as')).toBe(true);
  });
});
