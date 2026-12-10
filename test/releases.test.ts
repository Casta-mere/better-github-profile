import { describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import { compareVersions, CURRENT_VERSION, highlightsSince, optionsSince, RELEASES } from '../src/snippets/releases';

const ids = (v: string) => highlightsSince(v).map((h) => h.highlight.id);

describe('releases', () => {
  it('CURRENT_VERSION matches package.json', () => {
    expect(CURRENT_VERSION).toBe(pkg.version);
  });

  it('releases are strictly ascending', () => {
    for (let i = 1; i < RELEASES.length; i++) {
      expect(compareVersions(RELEASES[i - 1]!.version, RELEASES[i]!.version)).toBeLessThan(0);
    }
  });

  it('compareVersions', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compareVersions('1.2.0', '1.2.0')).toBe(0);
    expect(compareVersions('junk', '0.0.1')).toBeLessThan(0);
  });

  it('highlightsSince', () => {
    expect(ids('1.0.0')).toEqual(['stats', 'preview', 'authored', 'remembered']);
    expect(ids('1.2.0')).toEqual(['remembered']);
    expect(highlightsSince(CURRENT_VERSION)).toEqual([]);
    expect(highlightsSince('9.0.0')).toEqual([]);
  });

  it('highlightsSince tags each highlight with its release', () => {
    expect(highlightsSince('1.1.0').map((h) => h.version)).toEqual(['1.2.0', '1.3.0']);
  });

  it('optionsSince counts only targeted highlights', () => {
    expect(optionsSince('1.0.0').map((h) => h.highlight.id)).toEqual(['stats', 'preview', 'authored']);
    expect(optionsSince('1.1.0').map((h) => h.highlight.id)).toEqual(['authored']);
    expect(optionsSince('1.2.0')).toEqual([]);
    expect(optionsSince(CURRENT_VERSION)).toEqual([]);
  });

  it('highlight ids are unique', () => {
    const all = RELEASES.flatMap((r) => r.highlights.map((h) => h.id));
    expect(new Set(all).size).toBe(all.length);
  });
});
