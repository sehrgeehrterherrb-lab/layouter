import React, { useMemo } from 'react';
import {
  SlidersHorizontal,
  RotateCcw,
  RotateCw,
  Copy,
  ClipboardPaste,
  Trash2,
  Lock,
  Unlock,
  Ruler,
  Keyboard,
  Map as MapIcon,
  Group as GroupIcon,
  Ungroup,
  Crosshair,
  Pencil,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from 'lucide-react';
import type { AnnotationAlign, AnnotationFontFamily } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import { getPartsBounds } from '../utils/geometry';
import { formatLengthMm, formatSmartMm } from '../utils/units';
import { PanelBox } from './PanelBox';

export const ObjectInspectorPanel: React.FC = () => {
  const project = useLayoutStore((s) => s.project);
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
  const selectedAnnotationId = useLayoutStore((s) => s.selectedAnnotationId);
  const editingGroupId = useLayoutStore((s) => s.editingGroupId);
  const hasClipboard = useLayoutStore((s) => Boolean(s.clipboard && s.clipboard.items.length > 0));

  const resolveTemplate = useLayoutStore((s) => s.resolveTemplate);
  const updateItem = useLayoutStore((s) => s.updateItem);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);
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

  const selectedDimension = useMemo(
    () => project.dimensions.find((d) => d.id === selectedDimensionId) ?? null,
    [project.dimensions, selectedDimensionId],
  );

  const selectedAnnotation = useMemo(
    () => (project.annotations ?? []).find((a) => a.id === selectedAnnotationId) ?? null,
    [project.annotations, selectedAnnotationId],
  );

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

  const singleItem = selectedItems.length === 1 ? selectedItems[0] : null;
  const singleTemplate = singleItem ? resolveTemplate(singleItem.templateId) : undefined;

  const assignableLayers = useMemo(
    () => project.layers.filter((l) => l.type !== 'floorplan'),
    [project.layers],
  );

  return (
    <PanelBox
      panelId="inspector"
      title="Objekt & Arbeitsplatz"
      icon={<SlidersHorizontal className="w-3.5 h-3.5 text-emerald-800" />}
      tone="emerald"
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
                  const body = singleTemplate.parts.filter((p) => p.role === 'body');
                  const b = getPartsBounds(body.length > 0 ? body : singleTemplate.parts);
                  return `${formatSmartMm(b.width)} × ${formatSmartMm(b.height)}`;
                })()}
              </div>
            </div>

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
                {assignableLayers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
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
              <label className="block text-xs font-medium text-emerald-950/80">Drehung (°)</label>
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
                  onClick={() => updateItem(singleItem.id, { rotation: 0 })}
                  className="px-2 py-1 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-mono text-slate-700"
                  title="Auf 0° zurücksetzen"
                >
                  0°
                </button>
              </div>
            </div>
          </>
        )}

        {/* Fall B: Vollständiger Arbeitsplatz */}
        {activeWorkstation && (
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
                {assignableLayers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => rotateSelectionBy(-90)}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-medium text-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" /> -90°
              </button>
              <button
                type="button"
                onClick={() => rotateSelectionBy(90)}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-medium text-slate-700"
              >
                <RotateCw className="w-3.5 h-3.5" /> +90°
              </button>
            </div>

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

        {/* Fall C: Mehrfachauswahl */}
        {selectedItems.length >= 2 && !activeWorkstation && (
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

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => rotateSelectionBy(-90)}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-medium text-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" /> -90°
              </button>
              <button
                type="button"
                onClick={() => rotateSelectionBy(90)}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-xs font-medium text-slate-700"
              >
                <RotateCw className="w-3.5 h-3.5" /> +90°
              </button>
            </div>
          </div>
        )}

        {/* Gemeinsame Aktionen */}
        {selectedItems.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-emerald-200/80">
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
        )}

        {/* Fall D: Maßlinie ausgewählt */}
        {selectedDimension && selectedItems.length === 0 && (
          <div className="space-y-3">
            <div className="rounded-md bg-white/90 border border-sky-300 p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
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
              <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
              <select
                value={selectedDimension.layerId}
                onChange={(e) =>
                  updateDimension(selectedDimension.id, { layerId: e.target.value })
                }
                className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
              >
                {assignableLayers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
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
                      ['left', AlignLeft],
                      ['center', AlignCenter],
                      ['right', AlignRight],
                    ] as [AnnotationAlign, typeof AlignLeft][]
                  ).map(([al, Icon]) => (
                    <button
                      key={al}
                      type="button"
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
                </div>
              </div>

              {/* Farben */}
              <div className="space-y-1.5 pt-1 border-t border-slate-200 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Textfarbe</span>
                  <input
                    type="color"
                    value={selectedAnnotation.textColor}
                    onChange={(e) =>
                      updateAnnotation(selectedAnnotation.id, { textColor: e.target.value })
                    }
                    className="w-7 h-6 rounded border border-slate-300 cursor-pointer"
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
                    <input
                      type="color"
                      value={selectedAnnotation.backgroundColor}
                      onChange={(e) =>
                        updateAnnotation(selectedAnnotation.id, {
                          backgroundColor: e.target.value,
                        })
                      }
                      className="w-7 h-6 rounded border border-slate-300 cursor-pointer"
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
                        <input
                          type="color"
                          value={selectedAnnotation.borderColor}
                          onChange={(e) =>
                            updateAnnotation(selectedAnnotation.id, {
                              borderColor: e.target.value,
                            })
                          }
                          className="w-7 h-6 rounded border border-slate-300 cursor-pointer"
                        />
                      </div>
                    )}
                </div>
              </div>

              {/* Breite & Drehung */}
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200">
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
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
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
                {assignableLayers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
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

        {/* Fall E: Nichts ausgewählt */}
        {selectedItems.length === 0 && !selectedDimension && !selectedAnnotation && (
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
                <div className="text-[10px] font-bold uppercase tracking-wider text-sky-900/70">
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

export const FloorPlanPanel: React.FC = () => {
  const floorPlan = useLayoutStore((s) => s.project.floorPlan);
  const updateFloorPlanSettings = useLayoutStore((s) => s.updateFloorPlanSettings);
  const removeFloorPlan = useLayoutStore((s) => s.removeFloorPlan);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);

  const hasFloorPlan = Boolean(floorPlan.imageDataUrl);
  const fpWidthMm =
    floorPlan.imageWidthPx && floorPlan.pxPerMm
      ? floorPlan.imageWidthPx / floorPlan.pxPerMm
      : null;
  const fpHeightMm =
    floorPlan.imageHeightPx && floorPlan.pxPerMm
      ? floorPlan.imageHeightPx / floorPlan.pxPerMm
      : null;

  return (
    <PanelBox
      panelId="floorplan"
      title="Grundriss-Einstellungen"
      icon={<MapIcon className="w-3.5 h-3.5 text-sky-800" />}
      tone="sky"
    >
      <div className="p-3 space-y-2.5 overflow-y-auto">
        {hasFloorPlan ? (
          <>
            {fpWidthMm && fpHeightMm && (
              <div className="rounded-md bg-white/90 border border-sky-200 px-2.5 py-1.5 text-xs">
                <div className="text-slate-500 text-[11px]">Kalibrierte Fläche:</div>
                <div className="font-mono font-semibold text-slate-800">
                  {formatLengthMm(fpWidthMm, 'm')} × {formatLengthMm(fpHeightMm, 'm')}
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between text-xs text-sky-950/80 mb-1">
                <span>Deckkraft</span>
                <span className="font-mono">{Math.round(floorPlan.opacity * 100)} %</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={floorPlan.opacity}
                onChange={(e) =>
                  updateFloorPlanSettings({ opacity: Number(e.target.value) })
                }
                className="w-full accent-sky-700"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => updateFloorPlanSettings({ locked: !floorPlan.locked })}
                className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium border ${
                  floorPlan.locked
                    ? 'bg-white border-sky-300 text-slate-700'
                    : 'bg-amber-100 border-amber-400 text-amber-900'
                }`}
              >
                {floorPlan.locked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" /> Gesperrt
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" /> Entsperrt
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('calibrate')}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium border border-sky-300 bg-white hover:bg-sky-100 text-slate-800"
              >
                <Ruler className="w-3.5 h-3.5" />
                Kalibrieren
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (confirm('Grundriss-Bild wirklich entfernen?')) {
                  removeFloorPlan();
                }
              }}
              className="w-full text-xs text-red-700 hover:bg-red-100/70 rounded-md py-1"
            >
              Grundriss entfernen
            </button>
          </>
        ) : (
          <p className="text-xs text-sky-900/70 leading-relaxed">
            Noch kein Grundriss geladen. Importiere ein PNG/JPG über <strong>„Grundriss“</strong>{' '}
            in der oberen Werkzeugleiste.
          </p>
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
      icon={<Keyboard className="w-3.5 h-3.5 text-stone-700" />}
      tone="stone"
    >
      <ul className="p-2.5 text-[11px] text-stone-700 space-y-1 overflow-y-auto">
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+Z / Y
          </kbd>{' '}
          Rückgängig / Wiederholen
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+G
          </kbd>{' '}
          Als Arbeitsplatz gruppieren
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Doppelklick
          </kbd>{' '}
          Arbeitsplatz-Einzelteile öffnen
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+C / V
          </kbd>{' '}
          Kopieren &amp; Einfügen (auch AP)
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            R / Shift+R
          </kbd>{' '}
          90° drehen
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Alt
          </kbd>{' '}
          Snapping pausieren ·{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Leertaste
          </kbd>{' '}
          Pan
        </li>
      </ul>
    </PanelBox>
  );
};
