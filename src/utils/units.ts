/**
 * Hilfsfunktionen für reale Maßeinheiten (mm <-> cm / m).
 */

export type DisplayUnit = 'mm' | 'cm' | 'm';

export function formatLengthMm(mm: number, unit: DisplayUnit = 'cm'): string {
  if (!Number.isFinite(mm)) return '0';
  switch (unit) {
    case 'mm':
      return `${Math.round(mm)} mm`;
    case 'cm': {
      const cm = mm / 10;
      const formatted = Number.isInteger(cm)
        ? cm.toString()
        : cm.toFixed(1).replace('.', ',');
      return `${formatted} cm`;
    }
    case 'm': {
      const m = mm / 1000;
      return `${m.toFixed(2).replace('.', ',')} m`;
    }
  }
}

/**
 * Formatiert eine Länge kontextabhängig: ab 100 cm in Metern, darunter in cm.
 */
export function formatSmartMm(mm: number): string {
  const abs = Math.abs(mm);
  if (abs >= 1000) {
    return formatLengthMm(mm, 'm');
  }
  return formatLengthMm(mm, 'cm');
}

/**
 * Parst deutsche oder internationale Zahlenangaben (z. B. "12,5" oder "12.5").
 */
export function parseLocaleNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function normalizeAngleDeg(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return Math.round(mod * 10) / 10;
}
