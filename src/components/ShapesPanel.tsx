import React from 'react';
import {
  Square,
  Circle,
  Pentagon,
  Minus,
  MousePointer2,
  Shapes,
} from 'lucide-react';
import type { PolygonPreset } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import { isLayerEffectivelyVisible } from '../utils/layerTree';
import { getFreeShapeMetrics } from '../utils/geometry';
import { formatSmartMm } from '../utils/units';
import { PanelBox } from './PanelBox';

const SHAPE_PRESETS: { id: PolygonPreset; label: string; hint: string; dot: string }[] = [
  {
    id: 'shape',
    label: 'Frei',
    hint: 'Freie Form / Möbel / Objekt (Body)',
    dot: '#64748b',
  },
  {
    id: 'clearance',
    label: 'Arbeitsbereich',
    hint: 'Gestrichelter Arbeits-/Bewegungsbereich (Clearance)',
    dot: '#0284c7',
  },
  {
    id: 'escape',
    label: 'Fluchtweg',
    hint: 'Schraffierte Sperr-/Fluchtfläche',
    dot: '#ef4444',
  },
  {
    id: 'wall',
    label: 'Wand/Raum',
    hint: '25 cm Wandkontur / Raumumriss',
    dot: '#1e293b',
  },
];

export const ShapesPanel: React.FC = () => {
  const project = useLayoutStore((s) => s.project);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const polygonPreset = useLayoutStore((s) => s.polygonPreset);
  const polygonAngleSnap = useLayoutStore((s) => s.polygonAngleSnap);
  const selectedPolygonIds = useLayoutStore((s) => s.selectedPolygonIds);

  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const requestObjectLayerAction = useLayoutStore((s) => s.requestObjectLayerAction);
  const setPolygonPreset = useLayoutStore((s) => s.setPolygonPreset);

  const toggleShapeTool = (tool: 'shape-rect' | 'shape-circle' | 'polygon' | 'shape-line') => {
    if (activeTool === tool) {
      setActiveTool('select');
    } else {
      requestObjectLayerAction(() => setActiveTool(tool));
    }
  };
  const togglePolygonAngleSnap = useLayoutStore((s) => s.togglePolygonAngleSnap);
  const selectPolygon = useLayoutStore((s) => s.selectPolygon);
  const togglePolygonSelection = useLayoutStore((s) => s.togglePolygonSelection);

  const isShapeToolActive =
    activeTool === 'shape-rect' ||
    activeTool === 'shape-circle' ||
    activeTool === 'shape-line' ||
    activeTool === 'polygon';

  const polygons = project.polygons ?? [];

  return (
    <PanelBox
      panelId="shapes"
      title="Formen zeichnen"
      icon={<Shapes className="w-3.5 h-3.5 text-neutral-200" />}
      tone="violet"
      autoOpenWhen={isShapeToolActive}
      headerRight={
        isShapeToolActive ? (
          <button
            type="button"
            onClick={() => setActiveTool('select')}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-white border border-violet-300 text-slate-700 hover:bg-slate-100"
            title="Zeichenwerkzeug beenden (Esc)"
          >
            <MousePointer2 className="w-3 h-3" />
            Aus
          </button>
        ) : undefined
      }
    >
      <div className="p-2.5 space-y-2.5 max-h-80 overflow-y-auto">
        {/* 4 Grundformen: Rechteck, Kreis/Oval, Polygon, Linie */}
        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => toggleShapeTool('shape-rect')}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[10px] font-semibold border transition ${
              activeTool === 'shape-rect'
                ? 'bg-violet-700 text-white border-violet-800 shadow-xs'
                : 'bg-white text-violet-950 border-violet-300 hover:bg-violet-100'
            }`}
            title="Rechteck direkt im Plan aufziehen (Shift = Quadrat)"
          >
            <Square className="w-4 h-4" />
            <span>Rechteck</span>
          </button>
          <button
            type="button"
            onClick={() => toggleShapeTool('shape-circle')}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[10px] font-semibold border transition ${
              activeTool === 'shape-circle'
                ? 'bg-violet-700 text-white border-violet-800 shadow-xs'
                : 'bg-white text-violet-950 border-violet-300 hover:bg-violet-100'
            }`}
            title="Kreis / Oval direkt im Plan aufziehen (Shift = perfekter Kreis)"
          >
            <Circle className="w-4 h-4" />
            <span>Kreis</span>
          </button>
          <button
            type="button"
            onClick={() => toggleShapeTool('polygon')}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[10px] font-semibold border transition ${
              activeTool === 'polygon'
                ? 'bg-violet-700 text-white border-violet-800 shadow-xs'
                : 'bg-white text-violet-950 border-violet-300 hover:bg-violet-100'
            }`}
            title="Freies Polygon Punkt für Punkt zeichnen (Shift = 90°/45°)"
          >
            <Pentagon className="w-4 h-4" />
            <span>Polygon</span>
          </button>
          <button
            type="button"
            onClick={() => toggleShapeTool('shape-line')}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[10px] font-semibold border transition ${
              activeTool === 'shape-line'
                ? 'bg-violet-700 text-white border-violet-800 shadow-xs'
                : 'bg-white text-violet-950 border-violet-300 hover:bg-violet-100'
            }`}
            title="Gerade Linie direkt aufziehen (Startpunkt drücken & ziehen, Shift = 90°/45°)"
          >
            <Minus className="w-4 h-4 -rotate-45" />
            <span>Linie</span>
          </button>
        </div>

        {/* 4 Schnell-Stile */}
        <div className="space-y-1">
          <div className="text-[10px] font-bold tracking-wide text-violet-900/75">
            Stil-Vorlage
          </div>
          <div className="grid grid-cols-2 gap-1">
            {SHAPE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPolygonPreset(p.id);
                  if (!isShapeToolActive) {
                    requestObjectLayerAction(() => setActiveTool('shape-rect'));
                  }
                }}
                title={p.hint}
                className={`flex items-center justify-center gap-1.5 py-1 px-1.5 rounded text-[11px] font-medium border transition ${
                  polygonPreset === p.id
                    ? 'bg-violet-100 border-violet-500 text-violet-950 font-semibold'
                    : 'bg-white/85 border-violet-200 text-slate-700 hover:bg-white'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: p.dot }}
                />
                <span className="truncate">{p.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Magnetischer Winkel-Snap für das Polygon-Werkzeug */}
        <label
          className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white/80 border border-violet-200 text-[11px] text-slate-700 cursor-pointer"
          title="Rastet beim Polygon-Zeichnen automatisch nahe 0° / 45° / 90° / 135° / 180° ein (Alt pausiert temporär)"
        >
          <span className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={polygonAngleSnap}
              onChange={togglePolygonAngleSnap}
              className="accent-violet-700"
            />
            <span>Winkel-Snap (45° / 90°)</span>
          </span>
          <span className="font-mono text-[10px] text-slate-400">±4,5°</span>
        </label>

        {/* Liste gezeichneter Formen */}
        {polygons.length > 0 && (
          <div className="space-y-1 pt-1.5 border-t border-violet-200/80">
            <div className="text-[11px] font-bold tracking-wide text-violet-900/80">
              Gezeichnete Formen ({polygons.length})
            </div>
            {polygons.map((poly, idx) => {
              const vis = isLayerEffectivelyVisible(poly.layerId, project.layers);
              const m = getFreeShapeMetrics(poly);
              const isSelected = selectedPolygonIds.includes(poly.id);
              const kindLabel =
                poly.role === 'clearance'
                  ? 'Arbeitsbereich'
                  : poly.kind === 'rect'
                    ? 'Rechteck'
                    : poly.kind === 'circle'
                      ? 'Kreis'
                      : 'Polygon';
              return (
                <button
                  key={poly.id}
                  type="button"
                  onClick={(e) => {
                    if (e.shiftKey || e.ctrlKey) togglePolygonSelection(poly.id);
                    else selectPolygon(poly.id);
                  }}
                  className={`w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded text-xs border text-left transition ${
                    isSelected
                      ? 'bg-violet-700 text-white border-violet-800 font-medium'
                      : 'bg-white/90 hover:bg-white border-violet-200 text-slate-800'
                  } ${!vis ? 'opacity-50' : ''}`}
                  title="Klick = Auswählen · Shift+Klick = Mehrfachauswahl"
                >
                  <span className="flex items-center gap-1.5 truncate min-w-0">
                    <span
                      className={`w-2.5 h-2.5 shrink-0 border border-black/20 ${
                        poly.kind === 'circle' ? 'rounded-full' : 'rounded-xs'
                      }`}
                      style={{ backgroundColor: poly.fill ?? poly.stroke }}
                    />
                    <span className="truncate">{poly.label || `${kindLabel} ${idx + 1}`}</span>
                  </span>
                  <span className="text-[10px] font-mono shrink-0">
                    {poly.closed && m.areaSqm > 0.01
                      ? `${m.areaSqm.toFixed(1).replace('.', ',')} m²`
                      : formatSmartMm(m.perimeterMm)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </PanelBox>
  );
};
