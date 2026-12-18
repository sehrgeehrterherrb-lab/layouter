import React, { useEffect, useMemo, useState } from 'react';
import {
  SlidersHorizontal,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  Copy,
  ClipboardPaste,
  Trash2,
  Keyboard,
  Group as GroupIcon,
  Ungroup,
  Crosshair,
  Pencil,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  PackagePlus,
  Box,
  Scissors,
  Combine,
  Crop,
  Image as ImageIcon,
  MapPin,
} from 'lucide-react';
import type {
  AnnotationAlign,
  AnnotationFontFamily,
  AnnotationVerticalAlign,
} from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getPartsBounds,
  isTemplateResizable,
} from '../utils/geometry';
import { formatSmartMm, normalizeAngleDeg } from '../utils/units';
import { PanelBox } from './PanelBox';
import { DecimalInput } from './DecimalInput';
import { ColorPickerPopover } from './ColorPickerPopover';
import { DIMENSION_COLOR_SWATCHES } from './ToolsPanel';
import { LayerSelectOptions } from './LayerSelectOptions';
import { getOrderedLayerSelectOptions } from '../utils/layerTree';
import { PhotoCropModal } from './PhotoCropModal';

/**
 * Einheitliche Leiste für gradgenaue Drehung (inkl. Eingabefeld, -90°/+90°/0°) & Spiegeln (H/V),
 * nutzbar für Arbeitsplätze (Gruppen) und Mehrfachauswahlen.
 */
const GroupTransformControls: React.FC<{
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

export const ObjectInspectorPanel: React.FC = () => {
  const project = useLayoutStore((s) => s.project);
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
  const selectedAnnotationId = useLayoutStore((s) => s.selectedAnnotationId);
  const selectedPhotoId = useLayoutStore((s) => s.selectedPhotoId);
  const selectedPolygonIds = useLayoutStore((s) => s.selectedPolygonIds);
  const editingGroupId = useLayoutStore((s) => s.editingGroupId);
  const hasClipboard = useLayoutStore((s) =>
    Boolean(s.clipboard && (s.clipboard.items.length > 0 || s.clipboard.photo)),
  );
  const [cropModalOpen, setCropModalOpen] = useState(false);

  const resolveTemplate = useLayoutStore((s) => s.resolveTemplate);
  const updateItem = useLayoutStore((s) => s.updateItem);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);
  const flipSelection = useLayoutStore((s) => s.flipSelection);
  const duplicateSelection = useLayoutStore((s) => s.duplicateSelection);
  const copySelection = useLayoutStore((s) => s.copySelection);
  const pasteClipboard = useLayoutStore((s) => s.pasteClipboard);
  const deleteSelectedItems = useLayoutStore((s) => s.deleteSelectedItems);
  const groupSelectedItems = useLayoutStore((s) => s.groupSelectedItems);
  const ungroupSelected = useLayoutStore((s) => s.ungroupSelected);
  const updateWorkstation = useLayoutStore((s) => s.updateWorkstation);
  const selectWorkstation = useLayoutStore((s) => s.selectWorkstation);
  const enterGroupEdit = useLayoutStore((s) => s.enterGroupEdit);
  const exitGroupEdit = useLayoutStore((s) => s.exitGroupEdit);
  const moveSelectionToLayer = useLayoutStore((s) => s.moveSelectionToLayer);
  const selectDimension = useLayoutStore((s) => s.selectDimension);
  const updateDimension = useLayoutStore((s) => s.updateDimension);
  const deleteDimension = useLayoutStore((s) => s.deleteDimension);
  const updateAnnotation = useLayoutStore((s) => s.updateAnnotation);
  const deleteAnnotation = useLayoutStore((s) => s.deleteAnnotation);
  const updatePhoto = useLayoutStore((s) => s.updatePhoto);
  const replacePhotoAsset = useLayoutStore((s) => s.replacePhotoAsset);
  const duplicatePhoto = useLayoutStore((s) => s.duplicatePhoto);
  const deletePhoto = useLayoutStore((s) => s.deletePhoto);
  const updatePolygon = useLayoutStore((s) => s.updatePolygon);
  const flipPolygon = useLayoutStore((s) => s.flipPolygon);
  const duplicatePolygon = useLayoutStore((s) => s.duplicatePolygon);
  const duplicateSelectedPolygons = useLayoutStore((s) => s.duplicateSelectedPolygons);
  const deletePolygon = useLayoutStore((s) => s.deletePolygon);
  const deleteSelectedPolygons = useLayoutStore((s) => s.deleteSelectedPolygons);
  const mergeSelectedPolygons = useLayoutStore((s) => s.mergeSelectedPolygons);
  const movePolygonsToLayer = useLayoutStore((s) => s.movePolygonsToLayer);
  const openSaveLibraryModal = useLayoutStore((s) => s.openSaveLibraryModal);
  const convertSelectionToPlanObject = useLayoutStore((s) => s.convertSelectionToPlanObject);
  const explodeItemToShapes = useLayoutStore((s) => s.explodeItemToShapes);

  const selectedDimension = useMemo(
    () => project.dimensions.find((d) => d.id === selectedDimensionId) ?? null,
    [project.dimensions, selectedDimensionId],
  );

  const selectedAnnotation = useMemo(
    () => (project.annotations ?? []).find((a) => a.id === selectedAnnotationId) ?? null,
    [project.annotations, selectedAnnotationId],
  );

  const selectedPhoto = useMemo(
    () => (project.photos ?? []).find((ph) => ph.id === selectedPhotoId) ?? null,
    [project.photos, selectedPhotoId],
  );
  const selectedPhotoDataUrl = selectedPhoto ? project.photoAssets?.[selectedPhoto.assetId] : undefined;

  const selectedPolygons = useMemo(
    () => (project.polygons ?? []).filter((p) => selectedPolygonIds.includes(p.id)),
    [project.polygons, selectedPolygonIds],
  );
  const selectedPolygon = selectedPolygons.length === 1 ? selectedPolygons[0] : null;

  const selectedItems = useMemo(
    () => project.items.filter((i) => selectedItemIds.includes(i.id)),
    [project.items, selectedItemIds],
  );

  const activeWorkstation = useMemo(() => {
    if (selectedItems.length < 2) return null;
    const firstGid = selectedItems[0].groupId;
    if (!firstGid) return null;
    if (!selectedItems.every((it) => it.groupId === firstGid)) return null;
    const ws = project.workstations.find((w) => w.id === firstGid);
    if (!ws || ws.itemIds.length !== selectedItems.length) return null;
    return ws;
  }, [project.workstations, selectedItems]);

  const singleItem =
    selectedItems.length === 1 && selectedPolygons.length === 0 ? selectedItems[0] : null;
  const singleTemplate = singleItem ? resolveTemplate(singleItem.templateId) : undefined;
  const singleIsResizable = isTemplateResizable(singleTemplate);
  const isMultiShapeOrMixed =
    selectedPolygons.length >= 2 ||
    (selectedPolygons.length >= 1 && selectedItems.length >= 1);

  // Laufender Referenzwinkel für ungruppierte Mehrfachauswahlen (reset bei Auswahlwechsel)
  const selectionKey = `${selectedItemIds.join(',')}|${selectedPolygonIds.join(',')}`;
  const [multiAngle, setMultiAngle] = useState(0);
  useEffect(() => {
    // Falls alle gewählten Betriebsmittel denselben Winkel haben, diesen anzeigen – sonst 0°
    if (selectedItems.length > 0 && selectedPolygons.length === 0) {
      const firstRot = selectedItems[0].rotation;
      const allSame = selectedItems.every((i) => Math.abs(i.rotation - firstRot) < 0.01);
      setMultiAngle(allSame ? firstRot : 0);
    } else {
      setMultiAngle(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);

  const rotateMultiBy = (delta: number) => {
    if (Math.abs(delta) < 1e-4) return;
    rotateSelectionBy(delta);
    setMultiAngle((prev) => normalizeAngleDeg(prev + delta));
  };

  const setMultiToAngle = (targetDeg: number) => {
    const normTarget = normalizeAngleDeg(targetDeg);
    const delta = normTarget - multiAngle;
    if (Math.abs(delta) < 1e-4) return;
    rotateSelectionBy(delta);
    setMultiAngle(normTarget);
  };

  // Alle Ebenen inkl. Grundriss exakt in Baum-Reihenfolge mit Varianten-Pfad („Variante 1 / Betriebsmittel“)
  const layerSelectOptions = useMemo(
    () => getOrderedLayerSelectOptions(project.layers, true),
    [project.layers],
  );

  return (
    <PanelBox
      panelId="inspector"
      title="Objekt & Arbeitsplatz"
      icon={<SlidersHorizontal className="w-3.5 h-3.5 text-[#FFCC00]" />}
      tone="sky"
      growWhenOpen={true}
    >
      <div className="p-3 space-y-3.5 overflow-y-auto flex-1">
        {/* Fall A: Einzelnes Betriebsmittel */}
        {singleItem && singleTemplate && (
          <>
            <div className="rounded-md bg-white/90 border border-emerald-200 p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Einzelobjekt
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">
                {singleTemplate.name}
              </div>
              <div className="text-xs text-slate-500">
                {singleTemplate.category} ·{' '}
                {(() => {
                  const effParts = getItemEffectiveParts(singleTemplate, singleItem);
                  const body = effParts.filter((p) => p.role === 'body');
                  const b = getPartsBounds(body.length > 0 ? body : effParts);
                  return `${formatSmartMm(b.width)} × ${formatSmartMm(b.height)}`;
                })()}
              </div>
            </div>

            {/* Skalierbare Bauelemente: individuelle Maße pro Exemplar (z. B. Wand 0,25 × 25 m, Tür 1,0 m, Träger 0,6 × 0,3 m) */}
            {singleIsResizable && (() => {
              const baseBody = singleTemplate.parts.filter((p) => p.role === 'body');
              const baseBounds = getPartsBounds(
                baseBody.length > 0 ? baseBody : singleTemplate.parts,
              );
              const curW = Math.round(singleItem.customWidthMm ?? baseBounds.width);
              const curH = Math.round(singleItem.customHeightMm ?? baseBounds.height);
              const isCustomized =
                singleItem.customWidthMm !== undefined || singleItem.customHeightMm !== undefined;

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
                          updateItem(singleItem.id, {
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
                          updateItem(singleItem.id, {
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
                          updateItem(singleItem.id, {
                            customHeightMm: Math.max(50, Math.round(valM * 1000)),
                          })
                        }
                        className="w-full rounded-md border border-amber-300 bg-white px-2 py-1 text-sm font-mono focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="text-[10px] text-amber-900/75 leading-snug">
                    {singleTemplate.clearanceScalesWithWidth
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
                value={singleItem.label ?? ''}
                disabled={Boolean(singleItem.groupId)}
                placeholder={
                  singleItem.groupId
                    ? 'In Gruppe ausgeblendet (AP-Name gilt)'
                    : 'z. B. Drucker, Scanner, Reserve…'
                }
                onChange={(e) =>
                  updateItem(singleItem.id, { label: e.target.value || undefined })
                }
                className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
              <select
                value={singleItem.layerId}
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
                  value={Math.round(singleItem.x / 10)}
                  onChange={(e) =>
                    updateItem(singleItem.id, { x: Math.round(Number(e.target.value) * 10) })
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
                  value={Math.round(singleItem.y / 10)}
                  onChange={(e) =>
                    updateItem(singleItem.id, { y: Math.round(Number(e.target.value) * 10) })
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
                  value={singleItem.rotation}
                  onChange={(e) =>
                    updateItem(singleItem.id, { rotation: Number(e.target.value) || 0 })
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
                    updateItem(singleItem.id, { rotation: 0, flipX: false, flipY: false })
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
              onClick={() => explodeItemToShapes(singleItem.id)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-amber-50 border border-amber-300 text-amber-950"
              title="Objekt in bearbeitbare Einzelformen (Rechtecke/Kreise/Polygone) zerlegen, anpassen und neu in der Bibliothek speichern"
            >
              <Scissors className="w-3.5 h-3.5 text-amber-700" />
              In Einzelformen zerlegen
            </button>
          </>
        )}

        {/* Fall B: Vollständiger Arbeitsplatz */}
        {activeWorkstation && selectedPolygons.length === 0 && (
          <>
            <div className="rounded-md bg-white/90 border border-indigo-300 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                  Arbeitsplatz ({activeWorkstation.itemIds.length} Teile)
                </span>
                <button
                  type="button"
                  onClick={() => enterGroupEdit(activeWorkstation.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 hover:underline"
                  title="Einzelne Möbel im Arbeitsplatz nachjustieren"
                >
                  <Pencil className="w-3 h-3" />
                  Einzelteile
                </button>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">
                  Bezeichnung (Beschriftung)
                </label>
                <input
                  type="text"
                  value={activeWorkstation.name}
                  onChange={(e) =>
                    updateWorkstation(activeWorkstation.id, { name: e.target.value })
                  }
                  className="w-full rounded-md border border-indigo-300 bg-white px-2 py-1 text-sm font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeWorkstation.showBorder}
                    onChange={(e) =>
                      updateWorkstation(activeWorkstation.id, {
                        showBorder: e.target.checked,
                      })
                    }
                    className="accent-indigo-600 rounded"
                  />
                  Umrandung zeigen
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateWorkstation(activeWorkstation.id, { labelOffset: { x: 0, y: 0 } })
                  }
                  className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-indigo-700"
                  title="Text wieder zentrieren"
                >
                  <Crosshair className="w-3 h-3" />
                  Text zentrieren
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
              <select
                value={activeWorkstation.layerId}
                onChange={(e) => moveSelectionToLayer(e.target.value)}
                className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
              >
                <LayerSelectOptions options={layerSelectOptions} />
              </select>
            </div>

            <GroupTransformControls
              angleDeg={activeWorkstation.rotation ?? 0}
              onRotateBy={(delta) => rotateSelectionBy(delta)}
              onSetAngle={(targetDeg) => {
                const cur = activeWorkstation.rotation ?? 0;
                const delta = normalizeAngleDeg(targetDeg) - cur;
                if (Math.abs(delta) > 1e-4) rotateSelectionBy(delta);
              }}
              onFlip={flipSelection}
            />

            <button
              type="button"
              onClick={ungroupSelected}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700"
            >
              <Ungroup className="w-3.5 h-3.5" />
              Gruppierung aufheben (Strg+Shift+G)
            </button>
          </>
        )}

        {/* Fall C: Mehrfachauswahl (nur Betriebsmittel) */}
        {selectedItems.length >= 2 && !activeWorkstation && selectedPolygons.length === 0 && (
          <div className="space-y-3">
            <div className="rounded-md bg-white/90 border border-emerald-300 p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Mehrfachauswahl
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">
                {selectedItems.length} Objekte ausgewählt
              </div>
            </div>

            <button
              type="button"
              onClick={() => groupSelectedItems()}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs"
            >
              <GroupIcon className="w-4 h-4" />
              Als Arbeitsplatz gruppieren (Strg+G)
            </button>

            <GroupTransformControls
              angleDeg={multiAngle}
              onRotateBy={rotateMultiBy}
              onSetAngle={setMultiToAngle}
              onFlip={flipSelection}
            />
          </div>
        )}

        {/* Gemeinsame Aktionen für Betriebsmittel */}
        {selectedItems.length > 0 && selectedPolygons.length === 0 && (
          <div className="space-y-1.5 pt-2 border-t border-emerald-200/80">
            {selectedItems.length >= 2 && (
              <button
                type="button"
                onClick={openSaveLibraryModal}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white shadow-xs"
                title="Ausgewählte Objekte als neue eigene Vorlage in der Bibliothek speichern"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                In Bibliothek speichern
              </button>
            )}
            <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={copySelection}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-slate-800"
              title="In Zwischenablage kopieren (Strg+C)"
            >
              <Copy className="w-3.5 h-3.5" />
              Kopieren
            </button>
            <button
              type="button"
              onClick={duplicateSelection}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-slate-800"
              title="Direkt duplizieren (Strg+D)"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Duplizieren
            </button>
            <button
              type="button"
              onClick={deleteSelectedItems}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-200 text-red-700"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Auswahl entfernen (Entf)
            </button>
            </div>
          </div>
        )}

        {/* Fall D: Maßlinie ausgewählt */}
        {selectedDimension && selectedItems.length === 0 && (
          <div className="space-y-3">
            <div className="rounded-md bg-white/90 border border-sky-300 p-2.5">
              <div className="text-[10px] font-bold tracking-wide text-sky-700">
                Maßlinie
              </div>
              {(() => {
                const lenMm = Math.hypot(
                  selectedDimension.x2 - selectedDimension.x1,
                  selectedDimension.y2 - selectedDimension.y1,
                );
                return (
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="text-base font-mono font-bold text-slate-900">
                      {formatSmartMm(lenMm)}
                    </span>
                    <span className="text-xs font-mono text-slate-500">
                      ({Math.round(lenMm / 10)} cm)
                    </span>
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-950/80 mb-1">
                Zusatzlabel (optional)
              </label>
              <input
                type="text"
                value={selectedDimension.label ?? ''}
                placeholder="z. B. Durchgang, Fluchtweg…"
                onChange={(e) =>
                  updateDimension(selectedDimension.id, {
                    label: e.target.value || undefined,
                  })
                }
                className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {['Durchgang', 'Fluchtweg', 'Wandabstand', 'Gasse'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => updateDimension(selectedDimension.id, { label: preset })}
                    className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-white hover:bg-sky-100 border border-sky-300 text-sky-900"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-950/80 mb-1">Farbe</label>
              <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md bg-white border border-emerald-300">
                <div className="flex items-center gap-1.5">
                  {DIMENSION_COLOR_SWATCHES.map((sw) => {
                    const cur = (selectedDimension.color || '#0369a1').toLowerCase();
                    const active = cur === sw.color.toLowerCase();
                    return (
                      <button
                        key={sw.color}
                        type="button"
                        onClick={() =>
                          updateDimension(selectedDimension.id, { color: sw.color })
                        }
                        title={sw.label}
                        className={`w-5 h-5 rounded-full border transition ${
                          active
                            ? 'ring-2 ring-offset-1 ring-emerald-600 border-white'
                            : 'border-black/20 hover:scale-110'
                        }`}
                        style={{ backgroundColor: sw.color }}
                      />
                    );
                  })}
                </div>
                <ColorPickerPopover
                  value={selectedDimension.color || '#0369a1'}
                  onChange={(color) => updateDimension(selectedDimension.id, { color })}
                  title="Farbpalette öffnen"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
              <select
                value={selectedDimension.layerId}
                onChange={(e) =>
                  updateDimension(selectedDimension.id, { layerId: e.target.value })
                }
                className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
              >
                <LayerSelectOptions options={layerSelectOptions} />
              </select>
            </div>

            <button
              type="button"
              onClick={() => deleteDimension(selectedDimension.id)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-200 text-red-700"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Maßlinie löschen (Entf)
            </button>
          </div>
        )}

        {/* Fall D2: Freie Beschriftung / Kommentar / Sprechblase (PowerPoint-Stil) */}
        {selectedAnnotation && selectedItems.length === 0 && !selectedDimension && (
          <div className="space-y-3">
            <div className="rounded-md bg-white/95 border border-sky-300 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
                  {selectedAnnotation.kind === 'callout' ? 'Sprechblase' : 'Beschriftung'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => updateAnnotation(selectedAnnotation.id, { kind: 'text' })}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                      selectedAnnotation.kind === 'text'
                        ? 'bg-sky-700 text-white border-sky-800'
                        : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    Text
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateAnnotation(selectedAnnotation.id, {
                        kind: 'callout',
                        pointerX: selectedAnnotation.pointerX ?? selectedAnnotation.x - 1200,
                        pointerY: selectedAnnotation.pointerY ?? selectedAnnotation.y + 1400,
                        backgroundColor: selectedAnnotation.backgroundColor ?? '#ffffff',
                        borderColor: selectedAnnotation.borderColor ?? '#334155',
                        borderWidth: selectedAnnotation.borderWidth || 2,
                      })
                    }
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                      selectedAnnotation.kind === 'callout'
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
                value={selectedAnnotation.text}
                onChange={(e) =>
                  updateAnnotation(selectedAnnotation.id, { text: e.target.value })
                }
                placeholder="Text eingeben…"
                className="w-full rounded border border-sky-300 bg-white px-2 py-1.5 text-xs focus:border-sky-600 focus:outline-none resize-y"
              />

              {/* Schnell-Stile */}
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                <button
                  type="button"
                  onClick={() =>
                    updateAnnotation(selectedAnnotation.id, {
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
                    updateAnnotation(selectedAnnotation.id, {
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
                    updateAnnotation(selectedAnnotation.id, {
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
                    value={selectedAnnotation.fontFamily}
                    onChange={(e) =>
                      updateAnnotation(selectedAnnotation.id, {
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
                    Größe ({Math.round(selectedAnnotation.fontSizeMm / 10)} cm)
                  </label>
                  <input
                    type="number"
                    min={6}
                    max={200}
                    step={2}
                    value={Math.round(selectedAnnotation.fontSizeMm / 10)}
                    onChange={(e) =>
                      updateAnnotation(selectedAnnotation.id, {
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
                      updateAnnotation(selectedAnnotation.id, { bold: !selectedAnnotation.bold })
                    }
                    className={`p-1.5 rounded border ${
                      selectedAnnotation.bold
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
                      updateAnnotation(selectedAnnotation.id, {
                        italic: !selectedAnnotation.italic,
                      })
                    }
                    className={`p-1.5 rounded border ${
                      selectedAnnotation.italic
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
                      onClick={() => updateAnnotation(selectedAnnotation.id, { align: al })}
                      className={`p-1.5 rounded border ${
                        selectedAnnotation.align === al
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
                      onClick={() => updateAnnotation(selectedAnnotation.id, { verticalAlign: val })}
                      className={`p-1.5 rounded border ${
                        (selectedAnnotation.verticalAlign ?? 'middle') === val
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
                    value={selectedAnnotation.textColor}
                    onChange={(color) =>
                      updateAnnotation(selectedAnnotation.id, { textColor: color })
                    }
                    title="Textfarbe wählen"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedAnnotation.backgroundColor !== null}
                      onChange={(e) =>
                        updateAnnotation(selectedAnnotation.id, {
                          backgroundColor: e.target.checked ? '#ffffff' : null,
                        })
                      }
                      className="accent-sky-600"
                    />
                    Hintergrund
                  </label>
                  {selectedAnnotation.backgroundColor !== null && (
                    <ColorPickerPopover
                      value={selectedAnnotation.backgroundColor}
                      onChange={(color) =>
                        updateAnnotation(selectedAnnotation.id, { backgroundColor: color })
                      }
                      allowNone
                      onClear={() =>
                        updateAnnotation(selectedAnnotation.id, { backgroundColor: null })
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
                        selectedAnnotation.borderColor !== null &&
                        selectedAnnotation.borderWidth > 0
                      }
                      onChange={(e) =>
                        updateAnnotation(selectedAnnotation.id, {
                          borderColor: e.target.checked ? '#334155' : null,
                          borderWidth: e.target.checked ? 2 : 0,
                        })
                      }
                      className="accent-sky-600"
                    />
                    Rahmen
                  </label>
                  {selectedAnnotation.borderColor !== null &&
                    selectedAnnotation.borderWidth > 0 && (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={selectedAnnotation.borderWidth}
                          onChange={(e) =>
                            updateAnnotation(selectedAnnotation.id, {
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
                          value={selectedAnnotation.borderColor}
                          onChange={(color) =>
                            updateAnnotation(selectedAnnotation.id, { borderColor: color })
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
                    value={Math.round(selectedAnnotation.width / 10)}
                    onChange={(e) =>
                      updateAnnotation(selectedAnnotation.id, {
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
                    value={selectedAnnotation.height ? Math.round(selectedAnnotation.height / 10) : ''}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      updateAnnotation(selectedAnnotation.id, {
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
                    value={selectedAnnotation.rotation}
                    onChange={(e) =>
                      updateAnnotation(selectedAnnotation.id, {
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
                value={selectedAnnotation.layerId}
                onChange={(e) =>
                  updateAnnotation(selectedAnnotation.id, { layerId: e.target.value })
                }
                className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs"
              >
                <LayerSelectOptions options={layerSelectOptions} />
              </select>
            </div>

            {selectedAnnotation.kind === 'callout' && (
              <p className="text-[11px] text-emerald-900/75">
                Tipp: Ziehe den <strong>gelben Punkt</strong> an der Sprechblasen-Spitze auf die
                gewünschte Stelle im Plan.
              </p>
            )}

            <button
              type="button"
              onClick={() => deleteAnnotation(selectedAnnotation.id)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-200 text-red-700"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Beschriftung löschen (Entf)
            </button>
          </div>
        )}

        {/* Fall D3: Einzelne ausgewählte freie Form (Rechteck, Kreis/Ellipse oder Polygon) */}
        {selectedPolygon && selectedItems.length === 0 && !selectedDimension && !selectedAnnotation && (() => {
          const kind = selectedPolygon.kind ?? 'polygon';
          const isRectOrCircle = kind === 'rect' || kind === 'circle';
          const isClearance = selectedPolygon.role === 'clearance';
          const m = getFreeShapeMetrics(selectedPolygon);
          const vCount = Math.floor(selectedPolygon.points.length / 2);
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
                    {selectedPolygon.closed && m.areaSqm > 0.01
                      ? `${m.areaSqm.toFixed(1).replace('.', ',')} m²`
                      : formatSmartMm(m.perimeterMm)}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {isRectOrCircle
                    ? `${formatSmartMm(selectedPolygon.width ?? 0)} × ${formatSmartMm(selectedPolygon.height ?? 0)} · Griffe ziehen oder direkt eingeben`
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
                    updatePolygon(selectedPolygon.id, {
                      role: 'body',
                      fillOpacity: isClearance ? 0.9 : selectedPolygon.fillOpacity,
                      dashed: isClearance ? false : selectedPolygon.dashed,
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
                    updatePolygon(selectedPolygon.id, {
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
                        value={(selectedPolygon.width ?? 1000) / 1000}
                        min={0.05}
                        step={0.05}
                        onChangeValue={(valM) =>
                          updatePolygon(selectedPolygon.id, {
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
                        value={(selectedPolygon.height ?? 1000) / 1000}
                        min={0.05}
                        step={0.05}
                        onChangeValue={(valM) =>
                          updatePolygon(selectedPolygon.id, {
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
                      value={selectedPolygon.rotation ?? 0}
                      onChange={(e) =>
                        updatePolygon(selectedPolygon.id, {
                          rotation: Number(e.target.value) || 0,
                        })
                      }
                      className="flex-1 min-w-0 rounded-md border border-amber-300 bg-white px-2 py-1 text-xs font-mono"
                      title="Drehung in Grad"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updatePolygon(selectedPolygon.id, {
                          rotation: (selectedPolygon.rotation ?? 0) - 90,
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
                        updatePolygon(selectedPolygon.id, {
                          rotation: (selectedPolygon.rotation ?? 0) + 90,
                        })
                      }
                      className="p-1.5 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-slate-700"
                      title="+90° (R)"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => flipPolygon(selectedPolygon.id, 'x')}
                      className="p-1.5 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-slate-700"
                      title="Horizontal spiegeln (links ↔ rechts)"
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => flipPolygon(selectedPolygon.id, 'y')}
                      className="p-1.5 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-slate-700"
                      title="Vertikal spiegeln (oben ↕ unten)"
                    >
                      <FlipVertical2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePolygon(selectedPolygon.id, { rotation: 0 })}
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
                    onClick={() => flipPolygon(selectedPolygon.id, 'x')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-medium text-slate-700"
                    title="Polygon horizontal spiegeln (links ↔ rechts)"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    Horizontal
                  </button>
                  <button
                    type="button"
                    onClick={() => flipPolygon(selectedPolygon.id, 'y')}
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
                    updatePolygon(selectedPolygon.id, {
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
                    updatePolygon(selectedPolygon.id, {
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
                    updatePolygon(selectedPolygon.id, {
                      fill: isRectOrCircle ? '#475569' : selectedPolygon.closed ? '#ffffff' : null,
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
                  value={selectedPolygon.label ?? ''}
                  placeholder="z. B. Fluchtweg, Sperrfläche, Sonderregal…"
                  onChange={(e) =>
                    updatePolygon(selectedPolygon.id, { label: e.target.value || undefined })
                  }
                  className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
                <select
                  value={selectedPolygon.layerId}
                  onChange={(e) => updatePolygon(selectedPolygon.id, { layerId: e.target.value })}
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
                        checked={selectedPolygon.closed}
                        onChange={(e) =>
                          updatePolygon(selectedPolygon.id, { closed: e.target.checked })
                        }
                        className="accent-emerald-700"
                      />
                      Geschlossene Fläche
                    </label>
                  )}
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedPolygon.dashed)}
                      onChange={(e) =>
                        updatePolygon(selectedPolygon.id, { dashed: e.target.checked })
                      }
                      className="accent-emerald-700"
                    />
                    Gestrichelt
                  </label>
                </div>

                {selectedPolygon.closed && (
                  <>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedPolygon.fill !== null}
                          onChange={(e) =>
                            updatePolygon(selectedPolygon.id, {
                              fill: e.target.checked ? '#ef4444' : null,
                            })
                          }
                          className="accent-emerald-700"
                        />
                        Füllung
                      </label>
                      {selectedPolygon.fill !== null && (
                        <ColorPickerPopover
                          value={selectedPolygon.fill}
                          onChange={(color) =>
                            updatePolygon(selectedPolygon.id, { fill: color })
                          }
                          allowNone
                          onClear={() => updatePolygon(selectedPolygon.id, { fill: null })}
                          noneLabel="Keine"
                          title="Füllfarbe wählen"
                        />
                      )}
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedPolygon.hatched)}
                          onChange={(e) =>
                            updatePolygon(selectedPolygon.id, { hatched: e.target.checked })
                          }
                          className="accent-emerald-700"
                        />
                        Schraffur
                      </label>
                    </div>

                    {selectedPolygon.fill !== null && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-600 shrink-0">Deckkraft</span>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          value={selectedPolygon.fillOpacity}
                          onChange={(e) =>
                            updatePolygon(
                              selectedPolygon.id,
                              { fillOpacity: Number(e.target.value) },
                              false,
                            )
                          }
                          className="flex-1 accent-emerald-700"
                        />
                        <span className="font-mono text-[11px] w-8 text-right">
                          {Math.round(selectedPolygon.fillOpacity * 100)}%
                        </span>
                      </div>
                    )}
                  </>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-slate-700">Rand</span>
                    <ColorPickerPopover
                      value={selectedPolygon.stroke}
                      onChange={(color) =>
                        updatePolygon(selectedPolygon.id, { stroke: color })
                      }
                      title="Randfarbe wählen"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-slate-600">Stärke</span>
                    <select
                      value={selectedPolygon.strokeWidthMm}
                      onChange={(e) =>
                        updatePolygon(selectedPolygon.id, {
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
                  onClick={() => duplicatePolygon(selectedPolygon.id)}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-slate-800"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Duplizieren
                </button>
                <button
                  type="button"
                  onClick={() => deletePolygon(selectedPolygon.id)}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-300 text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Löschen
                </button>
              </div>
            </div>
          );
        })()}

        {/* Fall D4: Mehrfachauswahl von freien Formen oder gemischt (Objekte + Formen) */}
        {isMultiShapeOrMixed && !selectedDimension && !selectedAnnotation && (
          <div className="space-y-3">
            <div className="rounded-md bg-white/90 border border-emerald-300 p-2.5">
              <div className="text-[11px] font-bold tracking-wide text-emerald-800">
                Mehrfachauswahl
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">
                {selectedItems.length > 0
                  ? `${selectedItems.length} Objekt(e) + ${selectedPolygons.length} Form(en)`
                  : `${selectedPolygons.length} Formen ausgewählt`}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Gemeinsam verschieben, drehen, spiegeln oder als eigenes Betriebsmittel speichern.
              </div>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => convertSelectionToPlanObject()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold bg-neutral-800 hover:bg-neutral-900 text-[#FFCC00] shadow-xs"
                title="Auswahl als Objekt nur in diesem Plan zusammenfassen (Bibliothek bleibt unverändert)"
              >
                <Box className="w-4 h-4" />
                Zu Objekt umwandeln (nur Plan)
              </button>
              <button
                type="button"
                onClick={openSaveLibraryModal}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white shadow-xs"
                title="Alle ausgewählten Formen/Objekte dauerhaft in „Eigene“ speichern"
              >
                <PackagePlus className="w-4 h-4" />
                In Bibliothek speichern
              </button>
            </div>

            {selectedPolygons.filter((p) => (p.kind ?? 'polygon') !== 'polygon' || p.closed)
              .length >= 2 && (
              <button
                type="button"
                onClick={() => mergeSelectedPolygons()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold bg-violet-700 hover:bg-violet-800 text-white shadow-xs"
                title="Sich berührende / überlappende Formen zu einem einzigen sauberen Polygon zusammenschweißen (z. B. L-Tisch)"
              >
                <Combine className="w-4 h-4" />
                Formen verschmelzen (Union)
              </button>
            )}

            <GroupTransformControls
              angleDeg={multiAngle}
              onRotateBy={rotateMultiBy}
              onSetAngle={setMultiToAngle}
              onFlip={flipSelection}
            />

            <div>
              <label className="block text-xs font-medium text-emerald-950/80 mb-1">
                Gemeinsame Ebene
              </label>
              <select
                value={selectedPolygons[0]?.layerId ?? ''}
                onChange={(e) => {
                  movePolygonsToLayer(selectedPolygonIds, e.target.value);
                  if (selectedItemIds.length > 0) moveSelectionToLayer(e.target.value);
                }}
                className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
              >
                <LayerSelectOptions options={layerSelectOptions} />
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  duplicateSelectedPolygons();
                  if (selectedItemIds.length > 0) duplicateSelection();
                }}
                className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-slate-800"
              >
                <Copy className="w-3.5 h-3.5" />
                Duplizieren
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteSelectedPolygons();
                  if (selectedItemIds.length > 0) deleteSelectedItems();
                }}
                className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-300 text-red-700"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Löschen
              </button>
            </div>
          </div>
        )}

        {/* Fall D2: Referenzfoto */}
        {selectedPhoto && (
          <div className="space-y-3">
            <div className="rounded-md bg-white/95 border border-sky-200 p-2.5 flex items-center gap-2.5">
              {selectedPhotoDataUrl ? (
                <img
                  src={selectedPhotoDataUrl}
                  alt={selectedPhoto.caption || 'Foto'}
                  className="w-12 h-12 rounded object-cover border border-slate-300 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded bg-slate-100 border border-slate-300 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5 text-slate-400" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
                  Referenzfoto
                </div>
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {selectedPhoto.caption?.trim() || 'Ohne Bildunterschrift'}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {formatSmartMm(selectedPhoto.width)} × {formatSmartMm(selectedPhoto.height)}
                </div>
              </div>
            </div>

            {selectedPhotoDataUrl && (
              <button
                type="button"
                onClick={() => setCropModalOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-[#FFCC00] text-xs font-semibold shadow-2xs"
              >
                <Crop className="w-3.5 h-3.5" />
                Foto zuschneiden &amp; 90° drehen
              </button>
            )}

            {/* Bildunterschrift */}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Bildunterschrift (optional)
              </label>
              <input
                type="text"
                value={selectedPhoto.caption ?? ''}
                onChange={(e) =>
                  updatePhoto(selectedPhoto.id, { caption: e.target.value || undefined }, false)
                }
                placeholder="z. B. Montagehöhe Ladestation 1,40 m"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>

            {/* Breite & Höhe in Metern */}
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[11px] text-slate-600 mb-0.5">Breite (m)</label>
                <DecimalInput
                  value={selectedPhoto.width / 1000}
                  min={0.2}
                  step={0.1}
                  decimals={2}
                  onChangeValue={(m) => {
                    const aspect = selectedPhoto.width / Math.max(1, selectedPhoto.height);
                    const newW = Math.min(50000, Math.round(m * 1000));
                    updatePhoto(selectedPhoto.id, {
                      width: newW,
                      height: Math.max(200, Math.round(newW / aspect)),
                    });
                  }}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-0.5">Höhe (m)</label>
                <DecimalInput
                  value={selectedPhoto.height / 1000}
                  min={0.2}
                  step={0.1}
                  decimals={2}
                  onChangeValue={(m) => {
                    const aspect = selectedPhoto.width / Math.max(1, selectedPhoto.height);
                    const newH = Math.min(50000, Math.round(m * 1000));
                    updatePhoto(selectedPhoto.id, {
                      height: newH,
                      width: Math.max(200, Math.round(newH * aspect)),
                    });
                  }}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                />
              </div>
            </div>

            {/* Drehung */}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Drehung (°)</label>
              <div className="flex items-center gap-1">
                <DecimalInput
                  value={selectedPhoto.rotation}
                  step={5}
                  decimals={1}
                  onChangeValue={(deg) => updatePhoto(selectedPhoto.id, { rotation: deg })}
                  className="flex-1 min-w-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() =>
                    updatePhoto(selectedPhoto.id, { rotation: selectedPhoto.rotation - 90 })
                  }
                  className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100"
                  title="90° links drehen"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updatePhoto(selectedPhoto.id, { rotation: selectedPhoto.rotation + 90 })
                  }
                  className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100"
                  title="90° rechts drehen"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Deckkraft */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-700">
                <span>Deckkraft</span>
                <span className="font-mono text-[11px]">
                  {Math.round((selectedPhoto.opacity ?? 1) * 100)} %
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                value={Math.round((selectedPhoto.opacity ?? 1) * 100)}
                onChange={(e) =>
                  updatePhoto(selectedPhoto.id, { opacity: Number(e.target.value) / 100 }, false)
                }
                className="w-full accent-sky-700"
              />
            </div>

            {/* Zeiger-Pfeil & Rahmen */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(selectedPhoto.hasPointer)}
                  onChange={(e) => {
                    const enable = e.target.checked;
                    updatePhoto(selectedPhoto.id, {
                      hasPointer: enable,
                      pointerX:
                        enable && selectedPhoto.pointerX === undefined
                          ? Math.round(selectedPhoto.x - selectedPhoto.width * 0.6)
                          : selectedPhoto.pointerX,
                      pointerY:
                        enable && selectedPhoto.pointerY === undefined
                          ? Math.round(selectedPhoto.y + selectedPhoto.height * 0.7)
                          : selectedPhoto.pointerY,
                    });
                  }}
                  className="accent-sky-700"
                />
                <MapPin className="w-3.5 h-3.5 text-red-600" />
                Zeiger-Pfeil
              </label>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-600">Rahmen</span>
                <ColorPickerPopover
                  value={selectedPhoto.borderColor ?? '#334155'}
                  onChange={(c) =>
                    updatePhoto(selectedPhoto.id, { borderColor: c, borderWidth: 2 })
                  }
                  size="sm"
                  title="Rahmenfarbe des Fotos"
                />
              </div>
            </div>

            {/* Ebene */}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Ebene</label>
              <select
                value={selectedPhoto.layerId}
                onChange={(e) => updatePhoto(selectedPhoto.id, { layerId: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                <LayerSelectOptions options={layerSelectOptions} />
              </select>
            </div>

            {/* Aktionen */}
            <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => duplicatePhoto(selectedPhoto.id)}
                className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-slate-100 border border-slate-300 text-slate-800"
              >
                <Copy className="w-3.5 h-3.5" />
                Duplizieren
              </button>
              <button
                type="button"
                onClick={() => deletePhoto(selectedPhoto.id)}
                className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-300 text-red-700"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Löschen
              </button>
            </div>

            {cropModalOpen && selectedPhotoDataUrl && (
              <PhotoCropModal
                photo={selectedPhoto}
                dataUrl={selectedPhotoDataUrl}
                onApplyCrop={(crop, newWidthMm, newHeightMm) => {
                  updatePhoto(selectedPhoto.id, {
                    crop,
                    width: newWidthMm,
                    height: newHeightMm,
                  });
                }}
                onReplaceRotatedAsset={(newDataUrl, newWidthMm, newHeightMm) => {
                  replacePhotoAsset(selectedPhoto.id, newDataUrl, newWidthMm, newHeightMm);
                }}
                onClose={() => setCropModalOpen(false)}
              />
            )}
          </div>
        )}

        {/* Fall E: Nichts ausgewählt */}
        {selectedItems.length === 0 &&
          selectedPolygons.length === 0 &&
          !selectedDimension &&
          !selectedAnnotation &&
          !selectedPhoto && (
          <div className="space-y-3">
            <p className="text-xs text-emerald-950/70 leading-relaxed">
              Klicke ein Objekt oder eine Maßlinie an – oder ziehe einen{' '}
              <strong>Auswahlrahmen</strong> auf, um Möbel als Arbeitsplatz zu gruppieren.
            </p>

            {hasClipboard && (
              <button
                type="button"
                onClick={pasteClipboard}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Kopierte Auswahl einfügen (Strg+V)
              </button>
            )}

            {project.workstations.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-emerald-200/80">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-900/70">
                  Arbeitsplätze ({project.workstations.length})
                </div>
                {project.workstations.map((ws) => (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => selectWorkstation(ws.id)}
                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs bg-white/85 hover:bg-white border border-emerald-200 text-left text-slate-800"
                  >
                    <span className="font-medium truncate">{ws.name}</span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {ws.itemIds.length} Teile
                    </span>
                  </button>
                ))}
              </div>
            )}

            {project.dimensions.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-emerald-200/80">
                <div className="text-[10px] font-bold tracking-wide text-sky-900/70">
                  Maßlinien ({project.dimensions.length})
                </div>
                {project.dimensions.map((d) => {
                  const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => selectDimension(d.id)}
                      className="w-full flex items-center justify-between px-2 py-1 rounded-md text-xs bg-white/85 hover:bg-white border border-sky-200 text-left text-slate-800"
                    >
                      <span className="truncate">{d.label || 'Maßlinie'}</span>
                      <span className="text-[10px] font-mono font-semibold text-sky-800">
                        {formatSmartMm(len)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="text-xs text-emerald-900/70 flex items-center justify-between pt-2 border-t border-emerald-200/80">
              <span>Objekte gesamt:</span>
              <span className="font-mono font-semibold text-emerald-950">
                {project.items.length}
              </span>
            </div>
          </div>
        )}
      </div>
    </PanelBox>
  );
};

export const ShortcutsPanel: React.FC = () => {
  return (
    <PanelBox
      panelId="shortcuts"
      title="Tastenkürzel"
      icon={<Keyboard className="w-3.5 h-3.5 text-neutral-300" />}
      tone="stone"
    >
      <ul className="p-2.5 text-[11px] text-stone-700 space-y-1 overflow-y-auto">
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+S
          </kbd>{' '}
          /{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            +Shift
          </kbd>{' '}
          Speichern / Speichern unter
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+Z / Y
          </kbd>{' '}
          Rückgängig / Wiederholen
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            M
          </kbd>{' '}
          Lineal &amp; Auto-Abstände an/aus
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+G
          </kbd>{' '}
          /{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            +Shift
          </kbd>{' '}
          Objektgruppe bilden / aufheben
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Doppelklick
          </kbd>{' '}
          Objektgruppe-Einzelteile öffnen
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+C / V / D
          </kbd>{' '}
          Kopieren, Einfügen, Duplizieren
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            R / Shift+R
          </kbd>{' '}
          90° drehen (links / rechts)
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Alt
          </kbd>{' '}
          Snap pausieren ·{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Shift
          </kbd>{' '}
          Gerade / Quadrat
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Leertaste
          </kbd>{' '}
          Plan greifen ·{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Entf
          </kbd>{' '}
          Löschen
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Enter
          </kbd>{' '}
          Polygon fertig ·{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Esc
          </kbd>{' '}
          Werkzeug beenden
        </li>
      </ul>
    </PanelBox>
  );
};
