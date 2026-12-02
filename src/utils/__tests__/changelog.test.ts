import { describe, expect, it } from 'vitest';
import {
  APP_VERSION,
  CHANGELOG_ENTRIES,
  shouldShowChangelogOnStartup,
} from '../../data/changelog';

describe('changelog', () => {
  it('verweist mit APP_VERSION auf den obersten Changelog-Eintrag', () => {
    expect(CHANGELOG_ENTRIES.length).toBeGreaterThan(0);
    expect(APP_VERSION).toBe(CHANGELOG_ENTRIES[0].version);
    for (const entry of CHANGELOG_ENTRIES) {
      expect(entry.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(entry.items.length).toBeGreaterThan(0);
    }
  });

  it('zeigt das Changelog genau dann beim Start, wenn eine andere/keine Version gesehen wurde', () => {
    expect(shouldShowChangelogOnStartup(null, APP_VERSION)).toBe(true);
    expect(shouldShowChangelogOnStartup('2.2.0', APP_VERSION)).toBe(true);
    expect(shouldShowChangelogOnStartup(APP_VERSION, APP_VERSION)).toBe(false);
  });
});
