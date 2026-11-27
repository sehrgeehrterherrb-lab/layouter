import React from 'react';
import {
  MoveHorizontal,
  Type,
  Square,
  MessageSquare,
  MousePointer2,
  PenTool,
} from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';
import { isLayerEffectivelyVisible } from '../utils/layerTree';
import { formatSmartMm } from '../utils/units';
import { PanelBox } from './PanelBox';

interface ToolsPanelProps {
  onQuickAddAnnotation: (preset: 'plain' | 'box' | 'filled' | 'callout') => void;
}

export const ToolsPanel: React.FC<ToolsPanelProps> = ({ onQuickAddAnnotation }) => {
  const project = useLayoutStore((s) => s.project);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
  const selectedAnnotationId = useLayoutStore((s) => s.selectedAnnotationId);

  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const selectDimension = useLayoutStore((s) => s.selectDimension);
  const selectAnnotation = useLayoutStore((s) => s.selectAnnotation);

  const isToolActive =
    activeTool === 'dimension' ||
    activeTool === 'annotation-text' ||
    activeTool === 'annotation-callout';

  const annotations = project.annotations ?? [];

  return (
    <PanelBox
      panelId="tools"
      title="Maße & Beschriftungen"
      icon={<PenTool className="w-3.5 h-3.5 text-sky-800" />}
      tone="sky"
      autoOpenWhen={isToolActive}
    >
      <div className="p-2.5 space-y-2.5 max-h-80 overflow-y-auto">
        {/* Maßlinien-Werkzeug */}
        <div className="space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-sky-900/70">
            Bemaßung (Handwerker)
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-1">
            <button
              type="button"
              onClick={() =>
                setActiveTool(activeTool === 'dimension' ? 'select' : 'dimension')
              }
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-semibold border transition ${
                activeTool === 'dimension'
                  ? 'bg-sky-700 text-white border-sky-800 shadow-xs'
                  : 'bg-white text-sky-950 border-sky-300 hover:bg-sky-100'
              }`}
              title="2 Punkte auf dem Plan anklicken (Shift = waagerecht/senkrecht)"
            >
              <MoveHorizontal className="w-3.5 h-3.5" />
              {activeTool === 'dimension' ? 'Maßlinie aktiv (Esc)' : 'Maßlinie zeichnen'}
            </button>
            {isToolActive && (
              <button
                type="button"
                onClick={() => setActiveTool('select')}
                className="px-2 py-1.5 rounded-md text-xs font-medium bg-white border border-sky-300 text-slate-700 hover:bg-slate-100"
                title="Werkzeug beenden (Esc)"
              >
                <MousePointer2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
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

        {/* Liste vorhandener Maßlinien */}
        {project.dimensions.length > 0 && (
          <div className="space-y-1 pt-1.5 border-t border-sky-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-900/70">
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
