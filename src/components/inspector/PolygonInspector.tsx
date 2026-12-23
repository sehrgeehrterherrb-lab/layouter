import React from 'react';
import {
  Box,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  PackagePlus,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type { FreePolygon } from '../../types/layout';
import type { LayerSelectOption } from '../../utils/layerTree';
import { useLayoutStore } from '../../store/useLayoutStore';
import { getFreeShapeMetrics } from '../../utils/geometry';
import { formatSmartMm } from '../../utils/units';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { DecimalInput } from '../DecimalInput';
import { LayerSelectOptions } from '../LayerSelectOptions';

interface PolygonInspectorProps {
  polygon: FreePolygon;
  layerSelectOptions: LayerSelectOption[];
}

export const PolygonInspector: React.FC<PolygonInspectorProps> = ({
  polygon,
  layerSelectOptions,
}) => {
  const updatePolygon = useLayoutStore((s) => s.updatePolygon);
  const flipPolygon = useLayoutStore((s) => s.flipPolygon);
  const duplicatePolygon = useLayoutStore((s) => s.duplicatePolygon);
  const deletePolygon = useLayoutStore((s) => s.deletePolygon);
  const openSaveLibraryModal = useLayoutStore((s) => s.openSaveLibraryModal);
  const convertSelectionToPlanObject = useLayoutStore((s) => s.convertSelectionToPlanObject);

  const kind = polygon.kind ?? 'polygon';
  const isRectOrCircle = kind === 'rect' || kind === 'circle';
  const isClearance = polygon.role === 'clearance';
  const m = getFreeShapeMetrics(polygon);
  const vCount = Math.floor(polygon.points.length / 2);
  const kindTitle =
    kind === 'rect'
      ? 'Freies Rechteck'
      : kind === 'circle'
        ? 'Freier Kreis / Ellipse'
        : `Freies Polygon (${vCount} Punkte)`;

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-white/90 border border-emerald-300 p-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wide text-emerald-800">
            {kindTitle}
          </span>
          <span className="text-xs font-mono font-semibold text-slate-800">
            {polygon.closed && m.areaSqm > 0.01
              ? `${m.areaSqm.toFixed(1).replace('.', ',')} m²`
              : formatSmartMm(m.perimeterMm)}
          </span>
        </div>
        <div className="text-[10px] text-slate-500 mt-0.5">
          {isRectOrCircle
            ? `${formatSmartMm(polygon.width ?? 0)} × ${formatSmartMm(polygon.height ?? 0)} · Griffe ziehen oder direkt eingeben`
            : `Umfang: ${formatSmartMm(m.perimeterMm)} · Ecken ziehen · Kanten-Punkt = neu · Rechtsklick = entfernen`}
        </div>
      </div>

      {/* Form(en) in Objekt umwandeln (nur im Plan) oder dauerhaft in Bibliothek speichern */}
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => convertSelectionToPlanObject()}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold bg-neutral-800 hover:bg-neutral-900 text-[#FFCC00] shadow-xs"
          title="Wandelt die Form in ein Objekt nur für diesen Plan um (Bibliothek bleibt unverändert)"
        >
          <Box className="w-4 h-4" />
          Zu Objekt umwandeln (nur Plan)
        </button>
        <button
          type="button"
          onClick={openSaveLibraryModal}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white shadow-xs"
          title="Diese Form dauerhaft als wiederverwendbare Vorlage in „Eigene“ speichern"
        >
          <PackagePlus className="w-4 h-4" />
          In Bibliothek speichern
        </button>
      </div>

      {/* Rolle: Physischer Körper (Body) vs. Arbeitsbereich (Clearance) */}
      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() =>
            updatePolygon(polygon.id, {
              role: 'body',
              fillOpacity: isClearance ? 0.9 : polygon.fillOpacity,
              dashed: isClearance ? false : polygon.dashed,
            })
          }
          className={`py-1 px-2 rounded text-[11px] font-medium border transition ${
            !isClearance
              ? 'bg-slate-800 text-white border-slate-800'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
          }`}
        >
          Physisch (Body)
        </button>
        <button
          type="button"
          onClick={() =>
            updatePolygon(polygon.id, {
              role: 'clearance',
              fill: '#38bdf8',
              fillOpacity: 0.22,
              stroke: '#0284c7',
              dashed: true,
              hatched: false,
            })
          }
          className={`py-1 px-2 rounded text-[11px] font-medium border transition ${
            isClearance
              ? 'bg-sky-600 text-white border-sky-700'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-sky-50'
          }`}
        >
          Arbeitsbereich
        </button>
      </div>

      {/* Exakte Maße & Drehung für Rechteck / Kreis */}
      {isRectOrCircle && (
        <div className="rounded-md bg-amber-50/90 border border-amber-300 p-2.5 space-y-2">
          <div className="text-[11px] font-bold tracking-wide text-amber-900">
            Maße (m) &amp; Drehung
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-amber-950/80 mb-0.5">
                {kind === 'circle' ? 'Breite / Ø X (m)' : 'Breite (m)'}
              </label>
              <DecimalInput
                value={(polygon.width ?? 1000) / 1000}
                min={0.05}
                step={0.05}
                onChangeValue={(valM) =>
                  updatePolygon(polygon.id, {
                    width: Math.max(50, Math.round(valM * 1000)),
                  })
                }
                className="w-full rounded-md border border-amber-300 bg-white px-2 py-1 text-sm font-mono focus:border-amber-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-amber-950/80 mb-0.5">
                {kind === 'circle' ? 'Höhe / Ø Y (m)' : 'Länge / Höhe (m)'}
              </label>
              <DecimalInput
                value={(polygon.height ?? 1000) / 1000}
                min={0.05}
                step={0.05}
                onChangeValue={(valM) =>
                  updatePolygon(polygon.id, {
                    height: Math.max(50, Math.round(valM * 1000)),
                  })
                }
                className="w-full rounded-md border border-amber-300 bg-white px-2 py-1 text-sm font-mono focus:border-amber-600 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex items-center gap-1">
            <input
              type="number"
              step={1}
              value={polygon.rotation ?? 0}
              onChange={(e) =>
                updatePolygon(polygon.id, {
                  rotation: Number(e.target.value) || 0,
                })
              }
              className="flex-1 min-w-0 rounded-md border border-amber-300 bg-white px-2 py-1 text-xs font-mono"
              title="Drehung in Grad"
            />
            <button
              type="button"
              onClick={() =>
                updatePolygon(polygon.id, {
                  rotation: (polygon.rotation ?? 0) - 90,
                })
              }
              className="p-1.5 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-slate-700"
              title="-90° (Shift+R)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                updatePolygon(polygon.id, {
                  rotation: (polygon.rotation ?? 0) + 90,
                })
              }
              className="p-1.5 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-slate-700"
              title="+90° (R)"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => flipPolygon(polygon.id, 'x')}
              className="p-1.5 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-slate-700"
              title="Horizontal spiegeln (links ↔ rechts)"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => flipPolygon(polygon.id, 'y')}
              className="p-1.5 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-slate-700"
              title="Vertikal spiegeln (oben ↕ unten)"
            >
              <FlipVertical2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updatePolygon(polygon.id, { rotation: 0 })}
              className="px-1.5 py-1 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-xs font-mono text-slate-700"
            >
              0°
            </button>
          </div>
        </div>
      )}

      {/* Spiegeln für freie Polygone */}
      {!isRectOrCircle && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => flipPolygon(polygon.id, 'x')}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-medium text-slate-700"
            title="Polygon horizontal spiegeln (links ↔ rechts)"
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            Horizontal
          </button>
          <button
            type="button"
            onClick={() => flipPolygon(polygon.id, 'y')}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-medium text-slate-700"
            title="Polygon vertikal spiegeln (oben ↕ unten)"
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
            Vertikal
          </button>
        </div>
      )}

      {/* Stil-Schnellwahl */}
      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() =>
            updatePolygon(polygon.id, {
              closed: true,
              fill: '#ef4444',
              fillOpacity: 0.22,
              stroke: '#dc2626',
              strokeWidthMm: 45,
              dashed: true,
              hatched: true,
              labelColor: '#991b1b',
            })
          }
          className="py-1 px-1 rounded text-[10px] font-medium bg-red-50 hover:bg-red-100 border border-red-200 text-red-900"
        >
          Fluchtweg
        </button>
        <button
          type="button"
          onClick={() =>
            updatePolygon(polygon.id, {
              closed: true,
              fill: '#cbd5e1',
              fillOpacity: 0.85,
              stroke: '#334155',
              strokeWidthMm: 35,
              dashed: false,
              hatched: false,
              labelColor: '#1e293b',
            })
          }
          className="py-1 px-1 rounded text-[10px] font-medium bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800"
        >
          Frei
        </button>
        <button
          type="button"
          onClick={() =>
            updatePolygon(polygon.id, {
              fill: isRectOrCircle ? '#475569' : polygon.closed ? '#ffffff' : null,
              fillOpacity: isRectOrCircle ? 0.92 : 0.75,
              stroke: isRectOrCircle ? '#0f172a' : '#1e293b',
              strokeWidthMm: isRectOrCircle ? 40 : 250,
              dashed: false,
              hatched: false,
              labelColor: '#334155',
            })
          }
          className="py-1 px-1 rounded text-[10px] font-medium bg-white hover:bg-slate-100 border border-slate-400 text-slate-900"
        >
          Wand/Raum
        </button>
      </div>

      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">
          Beschriftung (optional)
        </label>
        <input
          type="text"
          value={polygon.label ?? ''}
          placeholder="z. B. Fluchtweg, Sperrfläche, Sonderregal…"
          onChange={(e) =>
            updatePolygon(polygon.id, { label: e.target.value || undefined })
          }
          className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
        <select
          value={polygon.layerId}
          onChange={(e) => updatePolygon(polygon.id, { layerId: e.target.value })}
          className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
        >
          <LayerSelectOptions options={layerSelectOptions} />
        </select>
      </div>

      {/* Füllung & Optionen */}
      <div className="space-y-2 rounded-md bg-white/80 border border-emerald-200 p-2">
        <div className="flex items-center justify-between gap-2">
          {!isRectOrCircle && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={polygon.closed}
                onChange={(e) =>
                  updatePolygon(polygon.id, { closed: e.target.checked })
                }
                className="accent-emerald-700"
              />
              Geschlossene Fläche
            </label>
          )}
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(polygon.dashed)}
              onChange={(e) =>
                updatePolygon(polygon.id, { dashed: e.target.checked })
              }
              className="accent-emerald-700"
            />
            Gestrichelt
          </label>
        </div>

        {polygon.closed && (
          <>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={polygon.fill !== null}
                  onChange={(e) =>
                    updatePolygon(polygon.id, {
                      fill: e.target.checked ? '#ef4444' : null,
                    })
                  }
                  className="accent-emerald-700"
                />
                Füllung
              </label>
              {polygon.fill !== null && (
                <ColorPickerPopover
                  value={polygon.fill}
                  onChange={(color) =>
                    updatePolygon(polygon.id, { fill: color })
                  }
                  allowNone
                  onClear={() => updatePolygon(polygon.id, { fill: null })}
                  noneLabel="Keine"
                  title="Füllfarbe wählen"
                />
              )}
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(polygon.hatched)}
                  onChange={(e) =>
                    updatePolygon(polygon.id, { hatched: e.target.checked })
                  }
                  className="accent-emerald-700"
                />
                Schraffur
              </label>
            </div>

            {polygon.fill !== null && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600 shrink-0">Deckkraft</span>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={polygon.fillOpacity}
                  onChange={(e) =>
                    updatePolygon(
                      polygon.id,
                      { fillOpacity: Number(e.target.value) },
                      false,
                    )
                  }
                  className="flex-1 accent-emerald-700"
                />
                <span className="font-mono text-[11px] w-8 text-right">
                  {Math.round(polygon.fillOpacity * 100)}%
                </span>
              </div>
            )}
          </>
        )}

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-700">Rand</span>
            <ColorPickerPopover
              value={polygon.stroke}
              onChange={(color) =>
                updatePolygon(polygon.id, { stroke: color })
              }
              title="Randfarbe wählen"
            />
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[11px] text-slate-600">Stärke</span>
            <select
              value={polygon.strokeWidthMm}
              onChange={(e) =>
                updatePolygon(polygon.id, {
                  strokeWidthMm: Number(e.target.value),
                })
              }
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs font-mono"
            >
              <option value={25}>2,5 cm</option>
              <option value={45}>4,5 cm</option>
              <option value={100}>10 cm</option>
              <option value={150}>15 cm</option>
              <option value={250}>25 cm</option>
              <option value={350}>35 cm</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => duplicatePolygon(polygon.id)}
          className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-slate-800"
        >
          <Copy className="w-3.5 h-3.5" />
          Duplizieren
        </button>
        <button
          type="button"
          onClick={() => deletePolygon(polygon.id)}
          className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-300 text-red-700"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Löschen
        </button>
      </div>
    </div>
  );
};
