import React, { useEffect, useState } from 'react';

interface DecimalInputProps {
  /** Aktueller numerischer Wert (z. B. Meter) */
  value: number;
  /** Mindestwert beim Abschließen (z. B. 0.05 m) */
  min?: number;
  /** Schrittweite für Pfeiltasten ↑/↓ (z. B. 0.05) */
  step?: number;
  /** Maximale Nachkommastellen bei der Anzeige */
  decimals?: number;
  className?: string;
  title?: string;
  onChangeValue: (nextVal: number) => void;
}

function formatGermanDecimal(val: number, decimals: number): string {
  const rounded = Number(val.toFixed(decimals));
  return String(rounded).replace('.', ',');
}

function parseFlexibleDecimal(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (cleaned === '' || cleaned === '-' || cleaned === '.' || cleaned === '-.') {
    return NaN;
  }
  return Number(cleaned);
}

/**
 * Benutzerfreundliches Dezimalfeld (z. B. für Meter-Eingaben wie `0,8` oder `0.25`):
 * - Erlaubt freies Leeren, Tippen von `0`, `0,`, `0,8` sowie Komma UND Punkt
 * - Aktualisiert live, sobald ein gültiger Wert >= min eingegeben ist
 * - Validiert/klemmt sauber erst beim Verlassen (Blur) oder Drücken von Enter
 * - Pfeiltasten ↑ / ↓ ändern den Wert in `step`-Schritten
 */
export const DecimalInput: React.FC<DecimalInputProps> = ({
  value,
  min = 0.05,
  step = 0.05,
  decimals = 3,
  className = '',
  title,
  onChangeValue,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatGermanDecimal(value, decimals));

  useEffect(() => {
    if (!focused) {
      setDraft(formatGermanDecimal(value, decimals));
    }
  }, [decimals, focused, value]);

  const commit = (raw: string) => {
    const parsed = parseFlexibleDecimal(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      const clamped = Math.max(min, parsed);
      onChangeValue(clamped);
      setDraft(formatGermanDecimal(clamped, decimals));
    } else {
      setDraft(formatGermanDecimal(value, decimals));
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={draft}
      title={title}
      onFocus={(e) => {
        setFocused(true);
        e.target.select();
      }}
      onChange={(e) => {
        const nextRaw = e.target.value;
        // Nur Ziffern, Komma, Punkt und Leerzeichen zulassen
        if (!/^[0-9.,\s]*$/.test(nextRaw)) return;
        setDraft(nextRaw);
        const parsed = parseFlexibleDecimal(nextRaw);
        if (Number.isFinite(parsed) && parsed >= min) {
          onChangeValue(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit(draft);
          (e.target as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(formatGermanDecimal(value, decimals));
          (e.target as HTMLInputElement).blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const cur = parseFlexibleDecimal(draft);
          const base = Number.isFinite(cur) ? cur : value;
          const next = Math.max(
            min,
            Number((base + (e.key === 'ArrowUp' ? step : -step)).toFixed(decimals)),
          );
          onChangeValue(next);
          setDraft(formatGermanDecimal(next, decimals));
        }
      }}
      className={className}
    />
  );
};
