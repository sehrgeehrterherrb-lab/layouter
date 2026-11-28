import { describe, expect, it } from 'vitest';
import {
  formatLengthMm,
  formatSmartMm,
  normalizeAngleDeg,
  parseLocaleNumber,
} from '../units';

describe('units', () => {
  it('formatiert Längen in mm, cm und m (deutsches Dezimalkomma)', () => {
    expect(formatLengthMm(1250, 'mm')).toBe('1250 mm');
    expect(formatLengthMm(1250, 'cm')).toBe('125 cm');
    expect(formatLengthMm(1255, 'cm')).toBe('125,5 cm');
    expect(formatLengthMm(1250, 'm')).toBe('1,25 m');
    expect(formatLengthMm(Number.NaN, 'cm')).toBe('0');
  });

  it('wählt bei formatSmartMm ab 1000 mm automatisch Meter', () => {
    expect(formatSmartMm(800)).toBe('80 cm');
    expect(formatSmartMm(999)).toBe('99,9 cm');
    expect(formatSmartMm(1000)).toBe('1,00 m');
    expect(formatSmartMm(2450)).toBe('2,45 m');
    expect(formatSmartMm(-1500)).toBe('-1,50 m');
  });

  it('parst deutsche und englische Dezimalzahlen robust', () => {
    expect(parseLocaleNumber('1,25')).toBe(1.25);
    expect(parseLocaleNumber(' 0.8 ')).toBe(0.8);
    expect(parseLocaleNumber('0')).toBe(0);
    expect(parseLocaleNumber('')).toBeNull();
    expect(parseLocaleNumber('abc')).toBeNull();
  });

  it('normalisiert Winkel sauber in den Bereich [0, 360)', () => {
    expect(normalizeAngleDeg(0)).toBe(0);
    expect(normalizeAngleDeg(360)).toBe(0);
    expect(normalizeAngleDeg(-90)).toBe(270);
    expect(normalizeAngleDeg(450)).toBe(90);
    expect(normalizeAngleDeg(-0.25)).toBe(359.8);
  });
});
