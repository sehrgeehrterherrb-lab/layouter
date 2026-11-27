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
} from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';
import { getPartsBounds } from '../utils/geometry';
import { formatLengthMm, formatSmartMm } from '../utils/units';
import { PanelBox } from './PanelBox';
import { ZonesPanel } from './ZonesPanel';

export const InspectorPanel: React.FC = () => {
  const project = useLayoutStore((s) => s.project);
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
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
  const updateFloorPlanSettings = useLayoutStore((s) => s.updateFloorPlanSettings);
  const removeFloorPlan = useLayoutStore((s) => s.removeFloorPlan);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);

  const selectedDimension = useMemo(
    () => project.dimensions.find((d) => d.id === selectedDimensionId) ?? null,
    [project.dimensions, selectedDimensionId],
  );

  const selectedItems = useMemo(
    () => project.items.filter((i) => selectedItemIds.includes(i.id)),
    [project.items, selectedItemIds],
  );

  // Prüfen, ob exakt ein vollständiger Arbeitsplatz ausgewählt ist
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

  const floorPlan = project.floorPlan;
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
    <aside className="w-72 shrink-0 flex flex-col gap-1.5 h-full min-h-0 overflow-y-auto">
      {/* 1. Objekt- & Arbeitsplatz-Eigenschaften (Pastell-Mint, standardmäßig offen) */}
      <PanelBox
        title="Objekt & Arbeitsplatz"
        icon={<SlidersHorizontal className="w-3.5 h-3.5 text-emerald-800" />}
        tone="emerald"
        defaultOpen={true}
        growWhenOpen={true}
      >
        <div className="p-3 space-y-3.5 overflow-y-auto flex-1">
          {/* Fall A: Einzelnes Betriebsmittel ausgewählt */}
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

              {/* Ebene zuweisen */}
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

              {/* Position in cm */}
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

              {/* Drehung */}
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

          {/* Fall B: Vollständiger Arbeitsplatz (Gruppe) ausgewählt */}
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
                    Bezeichnung (Etikett)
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
                    title="Etikett wieder zentrieren"
                  >
                    <Crosshair className="w-3 h-3" />
                    Etikett zentrieren
                  </button>
                </div>
              </div>

              {/* Ebene wechseln */}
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

              {/* Gruppe drehen */}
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

          {/* Fall C: Mehrfachauswahl (ungruppiert oder gemischt) */}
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

          {/* Gemeinsame Aktionen für jede Auswahl */}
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

              <p className="text-[11px] text-emerald-900/70">
                Tipp: Ziehe die blauen Endpunkte auf dem Plan, um die Maßlinie nachzujustieren (mit{' '}
                <strong>Shift</strong> waagerecht/senkrecht).
              </p>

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

          {/* Fall E: Nichts ausgewählt */}
          {selectedItems.length === 0 && !selectedDimension && (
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
                    Arbeitsplätze im Projekt ({project.workstations.length})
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

      {/* 2. Bereiche / Zonen (Pastell-Rose, öffnet sich automatisch beim Zonen-Werkzeug) */}
      <ZonesPanel />

      {/* 3. Grundriss (Pastell-Himmel, standardmäßig EINGEKLAPPT) */}
      <PanelBox
        title="Grundriss-Einstellungen"
        icon={<MapIcon className="w-3.5 h-3.5 text-sky-800" />}
        tone="sky"
        defaultOpen={false}
      >
        <div className="p-3 space-y-2.5">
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

      {/* 3. Tastenkürzel (Pastell-Stein, standardmäßig EINGEKLAPPT) */}
      <PanelBox
        title="Tastenkürzel"
        icon={<Keyboard className="w-3.5 h-3.5 text-stone-700" />}
        tone="stone"
        defaultOpen={false}
      >
        <ul className="p-2.5 text-[11px] text-stone-700 space-y-1">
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
    </aside>
  );
};
