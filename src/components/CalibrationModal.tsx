import React, { useMemo, useState } from 'react';
import { Ruler, X, Check } from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';
import { formatLengthMm, parseLocaleNumber } from '../utils/units';

export const CalibrationModal: React.FC = () => {
  const calibrationPoints = useLayoutStore((s) => s.calibrationPoints);
  const floorPlan = useLayoutStore((s) => s.project.floorPlan);
  const setFloorPlanCalibration = useLayoutStore((s) => s.setFloorPlanCalibration);
  const clearCalibration = useLayoutStore((s) => s.clearCalibration);

  const [lengthInput, setLengthInput] = useState('10,00');
  const [unit, setUnit] = useState<'m' | 'cm'>('m');

  const isOpen = calibrationPoints.length === 2;

  const pixelDist = useMemo(() => {
    if (calibrationPoints.length < 2) return 0;
    const [p1, p2] = calibrationPoints;
    return Math.hypot(p2.xPx - p1.xPx, p2.yPx - p1.yPx);
  }, [calibrationPoints]);

  if (!isOpen) return null;

  const parsedValue = parseLocaleNumber(lengthInput);
  const lengthMm =
    parsedValue && parsedValue > 0
      ? unit === 'm'
        ? parsedValue * 1000
        : parsedValue * 10
      : null;

  const computedPxPerMm = lengthMm && pixelDist > 0 ? pixelDist / lengthMm : null;

  const resultingWidthMm =
    computedPxPerMm && floorPlan.imageWidthPx
      ? floorPlan.imageWidthPx / computedPxPerMm
      : null;
  const resultingHeightMm =
    computedPxPerMm && floorPlan.imageHeightPx
      ? floorPlan.imageHeightPx / computedPxPerMm
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!computedPxPerMm) return;
    setFloorPlanCalibration(computedPxPerMm);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-50 border-b border-slate-200">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <Ruler className="w-4 h-4 text-blue-600" />
            <span>Grundriss kalibrieren</span>
          </div>
          <button
            type="button"
            onClick={clearCalibration}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
            title="Abbrechen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-sm text-slate-600">
            Gib die reale Länge der markierten Strecke ein (gemessene Bilddistanz:{' '}
            <span className="font-mono font-medium text-slate-800">
              {Math.round(pixelDist)} px
            </span>
            ).
          </p>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Reale Länge
              </label>
              <input
                type="text"
                autoFocus
                value={lengthInput}
                onChange={(e) => setLengthInput(e.target.value)}
                placeholder={unit === 'm' ? 'z. B. 12,50' : 'z. B. 1250'}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div className="w-24">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Einheit
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as 'm' | 'cm')}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white focus:border-blue-500 focus:outline-none"
              >
                <option value="m">Meter (m)</option>
                <option value="cm">Zentimeter (cm)</option>
              </select>
            </div>
          </div>

          {resultingWidthMm && resultingHeightMm && (
            <div className="rounded-lg bg-blue-50 border border-blue-100 p-3 text-xs text-blue-900 space-y-1">
              <div className="font-medium">Resultierende Grundriss-Gesamtgröße:</div>
              <div className="font-mono text-sm">
                {formatLengthMm(resultingWidthMm, 'm')} ×{' '}
                {formatLengthMm(resultingHeightMm, 'm')}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={clearCalibration}
              className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={!computedPxPerMm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Check className="w-4 h-4" />
              Maßstab übernehmen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
