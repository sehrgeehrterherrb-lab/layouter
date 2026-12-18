import React, { useRef } from 'react';
import {
  MoveHorizontal,
  Type,
  Square,
  MessageSquare,
  MousePointer2,
  PenTool,
  ImagePlus,
} from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';
import { isLayerEffectivelyVisible } from '../utils/layerTree';
import { formatSmartMm } from '../utils/units';
import { PanelBox } from './PanelBox';
import { ColorPickerPopover } from './ColorPickerPopover';

export const DIMENSION_COLOR_SWATCHES = [
  { color: '#0369a1', label: 'Blau' },
  { color: '#0f172a', label: 'Schwarz' },
  { color: '#dc2626', label: 'Rot' },
  { color: '#047857', label: 'Grün' },
  { color: '#c2410c', label: 'Orange' },
];

interface ToolsPanelProps {
  onQuickAddAnnotation: (preset: 'plain' | 'box' | 'filled' | 'callout') => void;
  onQuickAddPhoto: (file: File) => Promise<void>;
}

export const ToolsPanel: React.FC<ToolsPanelProps> = ({
  onQuickAddAnnotation,
  onQuickAddPhoto,
}) => {
  const project = useLayoutStore((s) => s.project);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const dimensionColor = useLayoutStore((s) => s.dimensionColor);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
  const selectedAnnotationId = useLayoutStore((s) => s.selectedAnnotationId);
  const selectedPhotoId = useLayoutStore((s) => s.selectedPhotoId);

  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const requestStandardLayerAction = useLayoutStore((s) => s.requestStandardLayerAction);
  const setDimensionColor = useLayoutStore((s) => s.setDimensionColor);
  const selectDimension = useLayoutStore((s) => s.selectDimension);
  const selectAnnotation = useLayoutStore((s) => s.selectAnnotation);
  const selectPhoto = useLayoutStore((s) => s.selectPhoto);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const isToolActive =
    activeTool === 'dimension' ||
    activeTool === 'annotation-text' ||
    activeTool === 'annotation-callout';

  const annotations = project.annotations ?? [];
  const photos = project.photos ?? [];

  return (
    <PanelBox
      panelId="tools"
      title="Maße & Beschriftungen"
      icon={<PenTool className="w-3.5 h-3.5 text-neutral-200" />}
      tone="emerald"
      autoOpenWhen={isToolActive}
      headerRight={
        isToolActive ? (
          <button
            type="button"
            onClick={() => setActiveTool('select')}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-white border border-sky-300 text-slate-700 hover:bg-slate-100"
            title="Werkzeug beenden (Esc)"
          >
            <MousePointer2 className="w-3 h-3" />
            Aus
          </button>
        ) : undefined
      }
    >
      <div className="p-2.5 space-y-2.5 max-h-80 overflow-y-auto">
        {/* Maßlinien-Werkzeug + Farbauswahl */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold tracking-wide text-sky-900/80">
            Bemaßung (Handwerker)
          </div>
          <button
            type="button"
            onClick={() => {
              if (activeTool === 'dimension') {
                setActiveTool('select');
              } else {
                requestStandardLayerAction('dimensions', 'Maßlinien', () => {
                  setActiveTool('dimension');
                });
              }
            }}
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

          {/* Farbauswahl für neue Maßlinien */}
          <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-white/80 border border-sky-200">
            <span className="text-[11px] text-slate-600 shrink-0">Farbe</span>
            <div className="flex items-center gap-1">
              {DIMENSION_COLOR_SWATCHES.map((sw) => {
                const isActive = dimensionColor.toLowerCase() === sw.color.toLowerCase();
                return (
                  <button
                    key={sw.color}
                    type="button"
                    onClick={() => setDimensionColor(sw.color)}
                    title={sw.label}
                    className={`w-4 h-4 rounded-full border transition ${
                      isActive ? 'ring-2 ring-offset-1 ring-sky-600 border-white' : 'border-black/20 hover:scale-110'
                    }`}
                    style={{ backgroundColor: sw.color }}
                  />
                );
              })}
              <ColorPickerPopover
                value={dimensionColor}
                onChange={setDimensionColor}
                size="sm"
                title="Farbpalette für Maßlinien öffnen"
              />
            </div>
          </div>
        </div>

        {/* Beschriftungen & Kommentare */}
        <div className="space-y-1.5 pt-1.5 border-t border-sky-200/80">
          <div className="text-[11px] font-bold tracking-wide text-sky-900/80">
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

        {/* Referenzfotos / Detailbilder */}
        <div className="space-y-1.5 pt-1.5 border-t border-sky-200/80">
          <div className="text-[11px] font-bold tracking-wide text-sky-900/80">
            Referenzfotos (Rollout &amp; Handwerker)
          </div>
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-semibold bg-white hover:bg-sky-100 text-slate-800 border border-sky-300 shadow-2xs"
            title="Foto auswählen oder einfach Screenshot per Strg+V direkt auf dem Plan einfügen"
          >
            <ImagePlus className="w-3.5 h-3.5 text-sky-700" />
            Foto / Bild einfügen
          </button>
          <p className="text-[10px] text-slate-500 leading-snug">
            Tipp: Screenshots lassen sich auch direkt mit{' '}
            <kbd className="px-1 rounded bg-slate-200 font-mono text-slate-700">Strg+V</kbd>{' '}
            einfügen.
          </p>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                await onQuickAddPhoto(file);
              } finally {
                e.target.value = '';
              }
            }}
          />
        </div>

        {/* Liste vorhandener Referenzfotos */}
        {photos.length > 0 && (
          <div className="space-y-1 pt-1.5 border-t border-sky-200/80">
            <div className="text-[11px] font-bold tracking-wide text-sky-900/80">
              Fotos ({photos.length})
            </div>
            {photos.map((ph, idx) => {
              const vis = isLayerEffectivelyVisible(ph.layerId, project.layers);
              return (
                <button
                  key={ph.id}
                  type="button"
                  onClick={() => selectPhoto(ph.id)}
                  className={`w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded text-xs border text-left transition ${
                    ph.id === selectedPhotoId
                      ? 'bg-sky-700 text-white border-sky-800 font-medium'
                      : 'bg-white/90 hover:bg-white border-sky-200 text-slate-800'
                  } ${!vis ? 'opacity-50' : ''}`}
                >
                  <span className="truncate flex-1">
                    📷 {ph.caption?.trim() || `Foto ${idx + 1}`}
                  </span>
                  <span className="text-[10px] font-mono shrink-0">
                    {formatSmartMm(ph.width)}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Liste vorhandener Kommentare */}
        {annotations.length > 0 && (
          <div className="space-y-1 pt-1.5 border-t border-sky-200/80">
            <div className="text-[11px] font-bold tracking-wide text-sky-900/80">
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
                  <span className="flex items-center gap-1.5 truncate min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: d.color || '#0369a1' }}
                    />
                    <span className="truncate">{d.label || 'Maßlinie'}</span>
                  </span>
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
