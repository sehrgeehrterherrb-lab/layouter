import React from 'react';
import {
  MoveHorizontal,
  Type,
  Square,
  Circle,
  MessageSquare,
  MousePointer2,
  PenTool,
  Pentagon,
} from 'lucide-react';
import type { PolygonPreset } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import { isLayerEffectivelyVisible } from '../utils/layerTree';
import { getFreeShapeMetrics } from '../utils/geometry';
import { formatSmartMm } from '../utils/units';
import { PanelBox } from './PanelBox';

interface ToolsPanelProps {
  onQuickAddAnnotation: (preset: 'plain' | 'box' | 'filled' | 'callout') => void;
}

const POLYGON_PRESETS: { id: PolygonPreset; label: string; hint: string; dot: string }[] = [
  {
    id: 'shape',
    label: 'Sonderform',
    hint: 'Physisches Möbel / Objekt (Body)',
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

export const ToolsPanel: React.FC<ToolsPanelProps> = ({ onQuickAddAnnotation }) => {
  const project = useLayoutStore((s) => s.project);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const polygonPreset = useLayoutStore((s) => s.polygonPreset);
  const polygonAngleSnap = useLayoutStore((s) => s.polygonAngleSnap);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
  const selectedAnnotationId = useLayoutStore((s) => s.selectedAnnotationId);
  const selectedPolygonIds = useLayoutStore((s) => s.selectedPolygonIds);

  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const setPolygonPreset = useLayoutStore((s) => s.setPolygonPreset);
  const togglePolygonAngleSnap = useLayoutStore((s) => s.togglePolygonAngleSnap);
  const selectDimension = useLayoutStore((s) => s.selectDimension);
  const selectAnnotation = useLayoutStore((s) => s.selectAnnotation);
  const selectPolygon = useLayoutStore((s) => s.selectPolygon);
  const togglePolygonSelection = useLayoutStore((s) => s.togglePolygonSelection);

  const isToolActive =
    activeTool === 'dimension' ||
    activeTool === 'polygon' ||
    activeTool === 'shape-rect' ||
    activeTool === 'shape-circle' ||
    activeTool === 'annotation-text' ||
    activeTool === 'annotation-callout';

  const annotations = project.annotations ?? [];
  const polygons = project.polygons ?? [];

  return (
    <PanelBox
      panelId="tools"
      title="Formen, Maße & Text"
      icon={<PenTool className="w-3.5 h-3.5 text-sky-800" />}
      tone="sky"
      autoOpenWhen={isToolActive}
    >
      <div className="p-2.5 space-y-2.5 max-h-96 overflow-y-auto">
        {/* Direktes Formen-Werkzeug (Rechteck, Kreis, Polygon – in ALLEN Ebenen verfügbar!) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wide text-sky-900/80">
              Formen zeichnen (alle Ebenen)
            </span>
            {isToolActive && (
              <button
                type="button"
                onClick={() => setActiveTool('select')}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-white border border-sky-300 text-slate-700 hover:bg-slate-100"
                title="Werkzeug beenden (Esc)"
              >
                <MousePointer2 className="w-3 h-3" />
                Aus
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() =>
                setActiveTool(activeTool === 'shape-rect' ? 'select' : 'shape-rect')
              }
              className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[11px] font-semibold border transition ${
                activeTool === 'shape-rect'
                  ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                  : 'bg-white text-sky-950 border-sky-300 hover:bg-sky-100'
              }`}
              title="Rechteck direkt im Plan aufziehen (Shift = Quadrat)"
            >
              <Square className="w-4 h-4" />
              <span>Rechteck</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setActiveTool(activeTool === 'shape-circle' ? 'select' : 'shape-circle')
              }
              className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[11px] font-semibold border transition ${
                activeTool === 'shape-circle'
                  ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                  : 'bg-white text-sky-950 border-sky-300 hover:bg-sky-100'
              }`}
              title="Kreis / Ellipse direkt im Plan aufziehen (Shift = Kreis)"
            >
              <Circle className="w-4 h-4" />
              <span>Kreis</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setActiveTool(activeTool === 'polygon' ? 'select' : 'polygon')
              }
              className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[11px] font-semibold border transition ${
                activeTool === 'polygon'
                  ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                  : 'bg-white text-sky-950 border-sky-300 hover:bg-sky-100'
              }`}
              title="Freies Polygon Punkt für Punkt zeichnen (Shift = 90°/45°)"
            >
              <Pentagon className="w-4 h-4" />
              <span>Polygon</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1">
            {POLYGON_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPolygonPreset(p.id);
                  if (
                    activeTool !== 'polygon' &&
                    activeTool !== 'shape-rect' &&
                    activeTool !== 'shape-circle'
                  ) {
                    setActiveTool('shape-rect');
                  }
                }}
                title={`Stil: ${p.hint}`}
                className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium border transition ${
                  polygonPreset === p.id
                    ? 'bg-sky-100 border-sky-500 text-sky-950 font-semibold'
                    : 'bg-white/85 border-sky-200 text-slate-700 hover:bg-white'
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

          <label
            className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white/80 border border-sky-200 text-[11px] text-slate-700 cursor-pointer"
            title="Rastet beim Polygon-Zeichnen automatisch nahe 0° / 45° / 90° / 135° / 180° ein (Alt pausiert temporär)"
          >
            <span className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={polygonAngleSnap}
                onChange={togglePolygonAngleSnap}
                className="accent-emerald-700"
              />
              <span>Winkel-Snap (45° / 90°)</span>
            </span>
            <span className="font-mono text-[10px] text-slate-400">±4,5°</span>
          </label>
        </div>

        {/* Maßlinien-Werkzeug */}
        <div className="space-y-1 pt-1.5 border-t border-sky-200/80">
          <div className="text-[11px] font-bold tracking-wide text-sky-900/80">
            Bemaßung (Handwerker)
          </div>
          <button
            type="button"
            onClick={() =>
              setActiveTool(activeTool === 'dimension' ? 'select' : 'dimension')
            }
            className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-semibold border transition ${
              activeTool === 'dimension'
                ? 'bg-sky-700 text-white border-sky-800 shadow-xs'
                : 'bg-white text-sky-950 border-sky-300 hover:bg-sky-100'
            }`}
            title="2 Punkte auf dem Plan anklicken (Shift = waagerecht/senkrecht)"
          >
            <MoveHorizontal className="w-3.5 h-3.5" />
            {activeTool === 'dimension' ? 'Maßlinie aktiv (Esc)' : 'Maßlinie zeichnen'}
          </button>
        </div>

        {/* Beschriftungen & Kommentare */}
        <div className="space-y-1.5 pt-1.5 border-t border-sky-200/80">
          <div className="text-[10px] font-bold uppercase tracking-wider text-sky-900/70">
            Freier Text &amp; Kommentare
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => onQuickAddAnnotation('plain')}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md text-[11px] font-medium bg-white hover:bg-sky-100 text-slate-800 border border-sky-300 shadow-2xs"
              title="Freitext ohne Rahmen und Hintergrund einfügen"
            >
              <Type className="w-4 h-4 text-sky-700" />
              <span>Freitext</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickAddAnnotation('box')}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md text-[11px] font-medium bg-white hover:bg-sky-100 text-slate-800 border border-sky-300 shadow-2xs"
              title="Textbox mit Rahmen und weißem Hintergrund einfügen"
            >
              <Square className="w-4 h-4 text-sky-700" />
              <span>Textbox</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickAddAnnotation('callout')}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md text-[11px] font-medium bg-white hover:bg-sky-100 text-slate-800 border border-sky-300 shadow-2xs"
              title="Sprechblase mit ziehbarer Zeiger-Spitze einfügen"
            >
              <MessageSquare className="w-4 h-4 text-sky-700" />
              <span>Sprechblase</span>
            </button>
          </div>
        </div>

        {/* Liste vorhandener Kommentare */}
        {annotations.length > 0 && (
          <div className="space-y-1 pt-1.5 border-t border-sky-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-900/70">
              Beschriftungen ({annotations.length})
            </div>
            {annotations.map((ann) => {
              const vis = isLayerEffectivelyVisible(ann.layerId, project.layers);
              return (
                <button
                  key={ann.id}
                  type="button"
                  onClick={() => selectAnnotation(ann.id)}
                  className={`w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded text-xs border text-left transition ${
                    ann.id === selectedAnnotationId
                      ? 'bg-sky-700 text-white border-sky-800 font-medium'
                      : 'bg-white/90 hover:bg-white border-sky-200 text-slate-800'
                  } ${!vis ? 'opacity-50' : ''}`}
                >
                  <span className="truncate flex-1">
                    {ann.kind === 'callout' ? '💬 ' : 'T '}
                    {ann.text.split('\n')[0] || '(leer)'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Liste vorhandener gezeichneter Formen (Rechtecke, Kreise & Polygone) */}
        {polygons.length > 0 && (
          <div className="space-y-1 pt-1.5 border-t border-sky-200/80">
            <div className="text-[11px] font-bold tracking-wide text-sky-900/80">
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
                      ? 'bg-sky-700 text-white border-sky-800 font-medium'
                      : 'bg-white/90 hover:bg-white border-sky-200 text-slate-800'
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

        {/* Liste vorhandener Maßlinien */}
        {project.dimensions.length > 0 && (
          <div className="space-y-1 pt-1.5 border-t border-sky-200/80">
            <div className="text-[11px] font-bold tracking-wide text-sky-900/80">
              Maßlinien ({project.dimensions.length})
            </div>
            {project.dimensions.map((d) => {
              const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
              const vis = isLayerEffectivelyVisible(d.layerId, project.layers);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => selectDimension(d.id)}
                  className={`w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded text-xs border text-left transition ${
                    d.id === selectedDimensionId
                      ? 'bg-sky-700 text-white border-sky-800 font-medium'
                      : 'bg-white/90 hover:bg-white border-sky-200 text-slate-800'
                  } ${!vis ? 'opacity-50' : ''}`}
                >
                  <span className="truncate">{d.label || 'Maßlinie'}</span>
                  <span className="text-[10px] font-mono shrink-0">{formatSmartMm(len)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </PanelBox>
  );
};
