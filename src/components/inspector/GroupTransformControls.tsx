import React, { useEffect, useState } from 'react';
import {
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
} from 'lucide-react';
import { normalizeAngleDeg } from '../../utils/units';

/**
 * Einheitliche Leiste für gradgenaue Drehung (inkl. Eingabefeld, -90°/+90°/0°) & Spiegeln (H/V),
 * nutzbar für Arbeitsplätze (Gruppen) und Mehrfachauswahlen.
 */
export const GroupTransformControls: React.FC<{
  angleDeg: number;
  onSetAngle: (targetDeg: number) => void;
  onRotateBy: (deltaDeg: number) => void;
  onFlip: (axis: 'x' | 'y') => void;
}> = ({ angleDeg, onSetAngle, onRotateBy, onFlip }) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => String(Math.round(angleDeg * 10) / 10).replace('.', ','));

  useEffect(() => {
    if (!focused) {
      setDraft(String(Math.round(angleDeg * 10) / 10).replace('.', ','));
    }
  }, [angleDeg, focused]);

  const commit = (raw: string) => {
    const cleaned = raw.trim().replace(',', '.');
    const parsed = Number(cleaned);
    if (cleaned !== '' && Number.isFinite(parsed)) {
      onSetAngle(parsed);
      const norm = Math.round(normalizeAngleDeg(parsed) * 10) / 10;
      setDraft(String(norm).replace('.', ','));
    } else {
      setDraft(String(Math.round(angleDeg * 10) / 10).replace('.', ','));
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-emerald-950/80">
        Drehung (°) &amp; Spiegeln
      </label>
      <div className="flex items-center gap-1">
        <input
          type="text"
          inputMode="decimal"
          value={draft}
          onFocus={(e) => {
            setFocused(true);
            e.target.select();
          }}
          onChange={(e) => {
            const val = e.target.value;
            if (!/^-?[0-9.,\s]*$/.test(val)) return;
            setDraft(val);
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
              setDraft(String(Math.round(angleDeg * 10) / 10).replace('.', ','));
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              const step = e.shiftKey ? 15 : 1;
              const delta = e.key === 'ArrowUp' ? step : -step;
              onRotateBy(delta);
            }
          }}
          title="Gradgenaue Drehung eintippen + Enter (z. B. 37 oder -15 · ↑/↓ = 1°, Shift+↑/↓ = 15°)"
          className="flex-1 min-w-0 rounded-md border border-emerald-300 bg-white px-2 py-1 text-sm font-mono focus:border-emerald-600 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => onRotateBy(-90)}
          className="p-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-slate-700"
          title="-90° drehen (Shift+R)"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onRotateBy(90)}
          className="p-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-slate-700"
          title="+90° drehen (R)"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onFlip('x')}
          className="p-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-slate-700"
          title="Horizontal spiegeln (links ↔ rechts)"
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onFlip('y')}
          className="p-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-slate-700"
          title="Vertikal spiegeln (oben ↕ unten)"
        >
          <FlipVertical2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onSetAngle(0)}
          className="px-1.5 py-1 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-mono text-slate-700"
          title="Auf 0° zurückdrehen"
        >
          0°
        </button>
      </div>
    </div>
  );
};
