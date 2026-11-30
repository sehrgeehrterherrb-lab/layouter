import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Excel-artige Farbpalette:
 * - Zeile 0: 10 Grundfarben (Weiß/Grau, Schwarz, Blau, Cyan, Grün, Gelb, Orange, Rot, Violett, Braun)
 * - Zeilen 1..4: 4 Helligkeits-Abstufungen je Spalte (sehr hell / Pastell -> dunkel / kräftig)
 */
const COLOR_COLUMNS: string[][] = [
  // Weiß / Grau / Schwarz
  ['#ffffff', '#f1f5f9', '#cbd5e1', '#64748b', '#0f172a'],
  // Stahlblau / Blau
  ['#2563eb', '#dbeafe', '#93c5fd', '#1d4ed8', '#1e3a8a'],
  // Himmelblau / Cyan
  ['#0284c7', '#e0f2fe', '#7dd3fc', '#0369a1', '#0c4a6e'],
  // Grün / Smaragd
  ['#16a34a', '#dcfce7', '#86efac', '#15803d', '#14532d'],
  // Gelb / Zitrone
  ['#eab308', '#fef9c3', '#fde047', '#ca8a04', '#713f12'],
  // Orange / Bernstein
  ['#f97316', '#ffedd5', '#fdba74', '#ea580c', '#9a3412'],
  // Rot / Signalrot
  ['#dc2626', '#fee2e2', '#fca5a5', '#b91c1c', '#7f1d1d'],
  // Rosa / Magenta
  ['#db2777', '#fce7f3', '#f9a8d4', '#be185d', '#831843'],
  // Violett / Indigo
  ['#7c3aed', '#ede9fe', '#c4b5fd', '#6d28d9', '#4c1d95'],
  // Braun / Holz
  ['#92400e', '#fef3c7', '#d97706', '#78350f', '#451a03'],
];

interface ColorPickerPopoverProps {
  value: string | null;
  onChange: (color: string) => void;
  /** Optional: erlaubt „Transparent / Keine Farbe“ (z. B. bei Füllung oder Hintergrund) */
  allowNone?: boolean;
  onClear?: () => void;
  noneLabel?: string;
  title?: string;
  size?: 'sm' | 'md';
}

/**
 * Excel-artige Farb-Schnellauswahl als per Portal gerendertes Popup
 * (wird nie durch Seitenpanels mit `backdrop-blur` abgeschnitten).
 */
export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  value,
  onChange,
  allowNone = false,
  onClear,
  noneLabel = 'Keine Farbe',
  title = 'Farbe wählen',
  size = 'md',
}) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const nativeInputRef = useRef<HTMLInputElement>(null);

  const openPopover = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const popW = 248;
      const popH = allowNone ? 215 : 185;
      let left = rect.left;
      if (left + popW > window.innerWidth - 10) {
        left = Math.max(10, window.innerWidth - popW - 10);
      }
      let top = rect.bottom + 6;
      if (top + popH > window.innerHeight - 10) {
        top = Math.max(10, rect.top - popH - 6);
      }
      setPos({ top, left });
    }
    setOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const normalizedVal = (value ?? '').toLowerCase();
  const btnSize = size === 'sm' ? 'w-6 h-5' : 'w-8 h-6';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={openPopover}
        title={title}
        className={`${btnSize} rounded border border-slate-300 hover:border-slate-500 shadow-2xs relative overflow-hidden cursor-pointer shrink-0 transition`}
        style={
          value
            ? { backgroundColor: value }
            : {
                backgroundImage:
                  'linear-gradient(45deg, #cbd5e1 25%, transparent 25%, transparent 75%, #cbd5e1 75%, #cbd5e1), linear-gradient(45deg, #cbd5e1 25%, #ffffff 25%, #ffffff 75%, #cbd5e1 75%, #cbd5e1)',
                backgroundSize: '8px 8px',
                backgroundPosition: '0 0, 4px 4px',
              }
        }
      >
        {!value && (
          <span
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(to bottom right, transparent calc(50% - 1px), #dc2626 50%, transparent calc(50% + 1px))',
            }}
          />
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ top: pos.top, left: pos.left }}
            className="fixed z-[130] w-[248px] bg-white border border-slate-300 rounded-lg shadow-2xl p-2.5 select-none"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
              Grundfarben &amp; Abstufungen
            </div>

            {/* Zeile 0: Grundfarben */}
            <div className="grid grid-cols-10 gap-1 mb-1.5">
              {COLOR_COLUMNS.map((col, colIdx) => {
                const hex = col[0];
                const active = normalizedVal === hex.toLowerCase();
                return (
                  <button
                    key={`base-${colIdx}`}
                    type="button"
                    onClick={() => {
                      onChange(hex);
                      setOpen(false);
                    }}
                    title={hex}
                    className={`w-5 h-5 rounded-xs border transition cursor-pointer ${
                      active
                        ? 'ring-2 ring-blue-600 ring-offset-1 border-white scale-105'
                        : 'border-black/20 hover:scale-110'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
            </div>

            {/* Zeilen 1..4: Abstufungen von hell nach dunkel */}
            <div className="space-y-0.5 mb-2">
              {[1, 2, 3, 4].map((rowIdx) => (
                <div key={`row-${rowIdx}`} className="grid grid-cols-10 gap-1">
                  {COLOR_COLUMNS.map((col, colIdx) => {
                    const hex = col[rowIdx];
                    const active = normalizedVal === hex.toLowerCase();
                    return (
                      <button
                        key={`c-${colIdx}-${rowIdx}`}
                        type="button"
                        onClick={() => {
                          onChange(hex);
                          setOpen(false);
                        }}
                        title={hex}
                        className={`w-5 h-4 rounded-xs border transition cursor-pointer ${
                          active
                            ? 'ring-2 ring-blue-600 ring-offset-1 border-white scale-105'
                            : 'border-black/15 hover:scale-110'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Fußzeile: Eigene Farbe (+ optional Keine Farbe) */}
            <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-slate-200">
              <button
                type="button"
                onClick={() => nativeInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-1 px-2 rounded text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 cursor-pointer"
              >
                <span
                  className="w-3 h-3 rounded-full border border-black/20"
                  style={{
                    background:
                      'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ef4444)',
                  }}
                />
                Eigene Farbe…
              </button>
              <input
                ref={nativeInputRef}
                type="color"
                value={value || '#2563eb'}
                onChange={(e) => onChange(e.target.value)}
                className="sr-only"
              />
              {allowNone && onClear && (
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    setOpen(false);
                  }}
                  className="py-1 px-2 rounded text-[11px] font-medium text-rose-700 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                >
                  {noneLabel}
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
