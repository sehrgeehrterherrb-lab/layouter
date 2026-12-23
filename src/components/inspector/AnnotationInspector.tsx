import React from 'react';
import {
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  Trash2,
} from 'lucide-react';
import type {
  Annotation,
  AnnotationAlign,
  AnnotationFontFamily,
  AnnotationVerticalAlign,
} from '../../types/layout';
import type { LayerSelectOption } from '../../utils/layerTree';
import { useLayoutStore } from '../../store/useLayoutStore';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { LayerSelectOptions } from '../LayerSelectOptions';

interface AnnotationInspectorProps {
  annotation: Annotation;
  layerSelectOptions: LayerSelectOption[];
}

export const AnnotationInspector: React.FC<AnnotationInspectorProps> = ({
  annotation,
  layerSelectOptions,
}) => {
  const updateAnnotation = useLayoutStore((s) => s.updateAnnotation);
  const deleteAnnotation = useLayoutStore((s) => s.deleteAnnotation);

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-white/95 border border-sky-300 p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
            {annotation.kind === 'callout' ? 'Sprechblase' : 'Beschriftung'}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => updateAnnotation(annotation.id, { kind: 'text' })}
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                annotation.kind === 'text'
                  ? 'bg-sky-700 text-white border-sky-800'
                  : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              Text
            </button>
            <button
              type="button"
              onClick={() =>
                updateAnnotation(annotation.id, {
                  kind: 'callout',
                  pointerX: annotation.pointerX ?? annotation.x - 1200,
                  pointerY: annotation.pointerY ?? annotation.y + 1400,
                  backgroundColor: annotation.backgroundColor ?? '#ffffff',
                  borderColor: annotation.borderColor ?? '#334155',
                  borderWidth: annotation.borderWidth || 2,
                })
              }
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                annotation.kind === 'callout'
                  ? 'bg-sky-700 text-white border-sky-800'
                  : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              Sprechblase
            </button>
          </div>
        </div>

        <textarea
          rows={3}
          value={annotation.text}
          onChange={(e) =>
            updateAnnotation(annotation.id, { text: e.target.value })
          }
          placeholder="Text eingeben…"
          className="w-full rounded border border-sky-300 bg-white px-2 py-1.5 text-xs focus:border-sky-600 focus:outline-none resize-y"
        />

        {/* Schnell-Stile */}
        <div className="grid grid-cols-3 gap-1 text-[10px]">
          <button
            type="button"
            onClick={() =>
              updateAnnotation(annotation.id, {
                kind: 'text',
                backgroundColor: null,
                borderColor: null,
                borderWidth: 0,
              })
            }
            className="py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium"
          >
            Nur Text
          </button>
          <button
            type="button"
            onClick={() =>
              updateAnnotation(annotation.id, {
                backgroundColor: '#ffffff',
                borderColor: '#334155',
                borderWidth: 2,
              })
            }
            className="py-1 rounded border border-slate-400 bg-white hover:bg-slate-50 text-slate-800 font-medium"
          >
            Rahmen
          </button>
          <button
            type="button"
            onClick={() =>
              updateAnnotation(annotation.id, {
                backgroundColor: '#fef3c7',
                borderColor: '#d97706',
                borderWidth: 2,
              })
            }
            className="py-1 rounded border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 font-medium"
          >
            Notiz-Box
          </button>
        </div>
      </div>

      {/* Schriftart, Größe, Fett/Kursiv, Ausrichtung */}
      <div className="space-y-2 rounded-md bg-white/85 border border-emerald-200 p-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-600 mb-0.5">Schriftart</label>
            <select
              value={annotation.fontFamily}
              onChange={(e) =>
                updateAnnotation(annotation.id, {
                  fontFamily: e.target.value as AnnotationFontFamily,
                })
              }
              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
            >
              <option value="sans">Sans (Modern)</option>
              <option value="serif">Serif (Klassisch)</option>
              <option value="mono">Mono (Technisch)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-600 mb-0.5">
              Größe ({Math.round(annotation.fontSizeMm / 10)} cm)
            </label>
            <input
              type="number"
              min={6}
              max={200}
              step={2}
              value={Math.round(annotation.fontSizeMm / 10)}
              onChange={(e) =>
                updateAnnotation(annotation.id, {
                  fontSizeMm: Math.max(60, Number(e.target.value) * 10),
                })
              }
              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                updateAnnotation(annotation.id, { bold: !annotation.bold })
              }
              className={`p-1.5 rounded border ${
                annotation.bold
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
              title="Fett"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                updateAnnotation(annotation.id, {
                  italic: !annotation.italic,
                })
              }
              className={`p-1.5 rounded border ${
                annotation.italic
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
              title="Kursiv"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-0.5">
            {(
              [
                ['left', AlignLeft, 'Linksbündig'],
                ['center', AlignCenter, 'Horizontal zentriert'],
                ['right', AlignRight, 'Rechtsbündig'],
              ] as [AnnotationAlign, typeof AlignLeft, string][]
            ).map(([al, Icon, label]) => (
              <button
                key={al}
                type="button"
                title={label}
                onClick={() => updateAnnotation(annotation.id, { align: al })}
                className={`p-1.5 rounded border ${
                  annotation.align === al
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
            <div className="w-px h-4 bg-slate-300 mx-0.5" />
            {(
              [
                ['top', AlignVerticalJustifyStart, 'Vertikal oben'],
                ['middle', AlignVerticalJustifyCenter, 'Vertikal mittig'],
                ['bottom', AlignVerticalJustifyEnd, 'Vertikal unten'],
              ] as [AnnotationVerticalAlign, typeof AlignVerticalJustifyStart, string][]
            ).map(([val, Icon, label]) => (
              <button
                key={val}
                type="button"
                title={label}
                onClick={() => updateAnnotation(annotation.id, { verticalAlign: val })}
                className={`p-1.5 rounded border ${
                  (annotation.verticalAlign ?? 'middle') === val
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </div>

        {/* Farben (Excel-Schnellauswahl) */}
        <div className="space-y-1.5 pt-1 border-t border-slate-200 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-600">Textfarbe</span>
            <ColorPickerPopover
              value={annotation.textColor}
              onChange={(color) =>
                updateAnnotation(annotation.id, { textColor: color })
              }
              title="Textfarbe wählen"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={annotation.backgroundColor !== null}
                onChange={(e) =>
                  updateAnnotation(annotation.id, {
                    backgroundColor: e.target.checked ? '#ffffff' : null,
                  })
                }
                className="accent-sky-600"
              />
              Hintergrund
            </label>
            {annotation.backgroundColor !== null && (
              <ColorPickerPopover
                value={annotation.backgroundColor}
                onChange={(color) =>
                  updateAnnotation(annotation.id, { backgroundColor: color })
                }
                allowNone
                onClear={() =>
                  updateAnnotation(annotation.id, { backgroundColor: null })
                }
                noneLabel="Kein"
                title="Hintergrundfarbe wählen"
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={
                  annotation.borderColor !== null &&
                  annotation.borderWidth > 0
                }
                onChange={(e) =>
                  updateAnnotation(annotation.id, {
                    borderColor: e.target.checked ? '#334155' : null,
                    borderWidth: e.target.checked ? 2 : 0,
                  })
                }
                className="accent-sky-600"
              />
              Rahmen
            </label>
            {annotation.borderColor !== null &&
              annotation.borderWidth > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={annotation.borderWidth}
                    onChange={(e) =>
                      updateAnnotation(annotation.id, {
                        borderWidth: Number(e.target.value),
                      })
                    }
                    className="text-[11px] rounded border border-slate-300 bg-white px-1 py-0.5"
                  >
                    <option value={1}>Dünn</option>
                    <option value={2}>Normal</option>
                    <option value={3}>Stark</option>
                  </select>
                  <ColorPickerPopover
                    value={annotation.borderColor}
                    onChange={(color) =>
                      updateAnnotation(annotation.id, { borderColor: color })
                    }
                    title="Rahmenfarbe wählen"
                  />
                </div>
              )}
          </div>
        </div>

        {/* Breite, optionale Höhe & Drehung */}
        <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-200">
          <div>
            <label className="block text-[11px] text-slate-600 mb-0.5">Breite (cm)</label>
            <input
              type="number"
              min={40}
              step={20}
              value={Math.round(annotation.width / 10)}
              onChange={(e) =>
                updateAnnotation(annotation.id, {
                  width: Math.max(400, Number(e.target.value) * 10),
                })
              }
              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs font-mono"
            />
          </div>
          <div>
            <label
              className="block text-[11px] text-slate-600 mb-0.5"
              title="Leer oder 0 = automatisch an Text anpassen"
            >
              Höhe (cm)
            </label>
            <input
              type="number"
              min={0}
              step={20}
              placeholder="Auto"
              value={annotation.height ? Math.round(annotation.height / 10) : ''}
              onChange={(e) => {
                const v = Number(e.target.value);
                updateAnnotation(annotation.id, {
                  height: v > 0 ? Math.max(200, v * 10) : undefined,
                });
              }}
              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-600 mb-0.5">Drehung (°)</label>
            <input
              type="number"
              step={5}
              value={annotation.rotation}
              onChange={(e) =>
                updateAnnotation(annotation.id, {
                  rotation: Number(e.target.value) || 0,
                })
              }
              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
            />
          </div>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
        <select
          value={annotation.layerId}
          onChange={(e) =>
            updateAnnotation(annotation.id, { layerId: e.target.value })
          }
          className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs"
        >
          <LayerSelectOptions options={layerSelectOptions} />
        </select>
      </div>

      {annotation.kind === 'callout' && (
        <p className="text-[11px] text-emerald-900/75">
          Tipp: Ziehe den <strong>gelben Punkt</strong> an der Sprechblasen-Spitze auf die
          gewünschte Stelle im Plan.
        </p>
      )}

      <button
        type="button"
        onClick={() => deleteAnnotation(annotation.id)}
        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-200 text-red-700"
      >
        <Trash2 className="w-3.5 h-3.5" />
        Beschriftung löschen (Entf)
      </button>
    </div>
  );
};
