import React from 'react';
import {
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  Scissors,
} from 'lucide-react';
import type { EquipmentTemplate, PlacedItem } from '../../types/layout';
import type { LayerSelectOption } from '../../utils/layerTree';
import { useLayoutStore } from '../../store/useLayoutStore';
import {
  getItemEffectiveParts,
  getPartsBounds,
  isTemplateResizable,
} from '../../utils/geometry';
import { formatSmartMm } from '../../utils/units';
import { DecimalInput } from '../DecimalInput';
import { LayerSelectOptions } from '../LayerSelectOptions';

interface ItemInspectorProps {
  item: PlacedItem;
  template: EquipmentTemplate;
  editingGroupId: string | null;
  layerSelectOptions: LayerSelectOption[];
}

export const ItemInspector: React.FC<ItemInspectorProps> = ({
  item,
  template,
  editingGroupId,
  layerSelectOptions,
}) => {
  const updateItem = useLayoutStore((s) => s.updateItem);
  const exitGroupEdit = useLayoutStore((s) => s.exitGroupEdit);
  const moveSelectionToLayer = useLayoutStore((s) => s.moveSelectionToLayer);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);
  const flipSelection = useLayoutStore((s) => s.flipSelection);
  const explodeItemToShapes = useLayoutStore((s) => s.explodeItemToShapes);

  const isResizable = isTemplateResizable(template);

  return (
    <>
      <div className="rounded-md bg-white/90 border border-emerald-200 p-2.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
          Einzelobjekt
        </div>
        <div className="text-sm font-semibold text-slate-900 mt-0.5">
          {template.name}
        </div>
        <div className="text-xs text-slate-500">
          {template.category} ·{' '}
          {(() => {
            const effParts = getItemEffectiveParts(template, item);
            const body = effParts.filter((p) => p.role === 'body');
            const b = getPartsBounds(body.length > 0 ? body : effParts);
            return `${formatSmartMm(b.width)} × ${formatSmartMm(b.height)}`;
          })()}
        </div>
      </div>

      {/* Skalierbare Bauelemente: individuelle Maße pro Exemplar (z. B. Wand 0,25 × 25 m, Tür 1,0 m, Träger 0,6 × 0,3 m) */}
      {isResizable && (() => {
        const baseBody = template.parts.filter((p) => p.role === 'body');
        const baseBounds = getPartsBounds(
          baseBody.length > 0 ? baseBody : template.parts,
        );
        const curW = Math.round(item.customWidthMm ?? baseBounds.width);
        const curH = Math.round(item.customHeightMm ?? baseBounds.height);
        const isCustomized =
          item.customWidthMm !== undefined || item.customHeightMm !== undefined;

        return (
          <div className="rounded-md bg-amber-50/90 border border-amber-300 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-wide text-amber-900">
                Bauelement-Maße (m)
              </span>
              {isCustomized && (
                <button
                  type="button"
                  onClick={() =>
                    updateItem(item.id, {
                      customWidthMm: undefined,
                      customHeightMm: undefined,
                    })
                  }
                  className="text-[10px] text-amber-800 hover:underline font-medium"
                >
                  Standardmaß
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-amber-950/80 mb-0.5">
                  Breite / Länge (m)
                </label>
                <DecimalInput
                  value={curW / 1000}
                  min={0.05}
                  step={0.05}
                  onChangeValue={(valM) =>
                    updateItem(item.id, {
                      customWidthMm: Math.max(50, Math.round(valM * 1000)),
                    })
                  }
                  className="w-full rounded-md border border-amber-300 bg-white px-2 py-1 text-sm font-mono focus:border-amber-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-amber-950/80 mb-0.5">
                  Tiefe / Stärke (m)
                </label>
                <DecimalInput
                  value={curH / 1000}
                  min={0.05}
                  step={0.05}
                  onChangeValue={(valM) =>
                    updateItem(item.id, {
                      customHeightMm: Math.max(50, Math.round(valM * 1000)),
                    })
                  }
                  className="w-full rounded-md border border-amber-300 bg-white px-2 py-1 text-sm font-mono focus:border-amber-600 focus:outline-none"
                />
              </div>
            </div>
            <div className="text-[10px] text-amber-900/75 leading-snug">
              {template.clearanceScalesWithWidth
                ? 'Der Schwenkbereich skaliert automatisch mit der Breite mit.'
                : 'Tipp: Du kannst das Maß auch direkt an den grünen Griffen im Plan ziehen.'}
            </div>
          </div>
        );
      })()}

      {editingGroupId && (
        <button
          type="button"
          onClick={exitGroupEdit}
          className="w-full py-1.5 rounded-md text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
        >
          Gruppen-Bearbeitung beenden (Esc)
        </button>
      )}

      {/* Optionale Einzel-Beschriftung (wird ausgeblendet, sobald Item gruppiert ist) */}
      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">
          Beschriftung (optional)
        </label>
        <input
          type="text"
          value={item.label ?? ''}
          disabled={Boolean(item.groupId)}
          placeholder={
            item.groupId
              ? 'In Gruppe ausgeblendet (AP-Name gilt)'
              : 'z. B. Drucker, Scanner, Reserve…'
          }
          onChange={(e) =>
            updateItem(item.id, { label: e.target.value || undefined })
          }
          className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
        <select
          value={item.layerId}
          onChange={(e) => moveSelectionToLayer(e.target.value)}
          className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
        >
          <LayerSelectOptions options={layerSelectOptions} />
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-medium text-emerald-950/80 mb-1">
            X-Pos (cm)
          </label>
          <input
            type="number"
            step={5}
            value={Math.round(item.x / 10)}
            onChange={(e) =>
              updateItem(item.id, { x: Math.round(Number(e.target.value) * 10) })
            }
            className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-sm font-mono focus:border-emerald-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-emerald-950/80 mb-1">
            Y-Pos (cm)
          </label>
          <input
            type="number"
            step={5}
            value={Math.round(item.y / 10)}
            onChange={(e) =>
              updateItem(item.id, { y: Math.round(Number(e.target.value) * 10) })
            }
            className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-sm font-mono focus:border-emerald-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-emerald-950/80">
          Drehung (°) &amp; Spiegeln
        </label>
        <div className="flex items-center gap-1">
          <input
            type="number"
            step={1}
            value={item.rotation}
            onChange={(e) =>
              updateItem(item.id, { rotation: Number(e.target.value) || 0 })
            }
            className="flex-1 min-w-0 rounded-md border border-emerald-300 bg-white px-2 py-1 text-sm font-mono focus:border-emerald-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => rotateSelectionBy(-90)}
            className="p-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-slate-700"
            title="-90° (Shift+R)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => rotateSelectionBy(90)}
            className="p-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-slate-700"
            title="+90° (R)"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => flipSelection('x')}
            className="p-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-slate-700"
            title="Horizontal spiegeln (links ↔ rechts)"
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => flipSelection('y')}
            className="p-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-slate-700"
            title="Vertikal spiegeln (oben ↕ unten)"
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              updateItem(item.id, { rotation: 0, flipX: false, flipY: false })
            }
            className="px-1.5 py-1 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-mono text-slate-700"
            title="Drehung & Spiegelung zurücksetzen"
          >
            0°
          </button>
        </div>
      </div>

      {/* Bestehendes Objekt direkt im Plan in bearbeitbare Einzelformen zerlegen */}
      <button
        type="button"
        onClick={() => explodeItemToShapes(item.id)}
        className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-amber-50 border border-amber-300 text-amber-950"
        title="Objekt in bearbeitbare Einzelformen (Rechtecke/Kreise/Polygone) zerlegen, anpassen und neu in der Bibliothek speichern"
      >
        <Scissors className="w-3.5 h-3.5 text-amber-700" />
        In Einzelformen zerlegen
      </button>
    </>
  );
};
