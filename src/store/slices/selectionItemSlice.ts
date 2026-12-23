import type { PlacedItem, WorkstationGroup } from "../../types/layout";
import { normalizeAngleDeg } from "../../utils/units";
import { getFreeShapeMetrics } from "../../utils/geometry";
import { isLayerEffectivelyLocked } from "../../utils/layerTree";
import { makeId } from "./helpers";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "selectItems"
  | "selectItemWithGroupExpansion"
  | "selectWorkstation"
  | "enterGroupEdit"
  | "exitGroupEdit"
  | "groupSelectedItems"
  | "ungroupSelected"
  | "updateWorkstation"
  | "placeItem"
  | "updateItem"
  | "moveItemsBy"
  | "rotateSelectionBy"
  | "flipSelection"
  | "moveSelectionToLayer"
  | "deleteSelectedItems";

export function createSelectionItemSlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { commitProject, bringElementsToFront, ensureUnlockedTargetLayer } = helpers;

  return {
    // --- Auswahl & Arbeitsplätze ---
    selectItems: (itemIds) => {
      const unique = Array.from(new Set(itemIds));
      if (unique.length > 0) {
        bringElementsToFront({ itemIds: unique });
      }
      set({
        selectedItemIds: unique,
        selectedDimensionId: unique.length > 0 ? null : get().selectedDimensionId,
        selectedAnnotationId: unique.length > 0 ? null : get().selectedAnnotationId,
        selectedPhotoId: unique.length > 0 ? null : get().selectedPhotoId,
        selectedPolygonIds: unique.length > 0 ? [] : get().selectedPolygonIds,
      });
    },

    selectItemWithGroupExpansion: (itemId, additive = false) => {
      const state = get();
      const activeProject = state.timeMachinePreviewProject ?? state.project;
      const item = activeProject.items.find((i) => i.id === itemId);
      if (!item) return;

      // Wenn wir NICHT im Bearbeitungsmodus dieser Gruppe sind, wählt ein Klick die ganze Gruppe aus
      let targetIds = [itemId];
      if (item.groupId && state.editingGroupId !== item.groupId) {
        const grp = activeProject.workstations.find((w) => w.id === item.groupId);
        if (grp) {
          targetIds = grp.itemIds;
        }
      }

      if (additive) {
        const current = new Set(state.selectedItemIds);
        const allPresent = targetIds.every((id) => current.has(id));
        if (allPresent) {
          targetIds.forEach((id) => current.delete(id));
        } else {
          targetIds.forEach((id) => current.add(id));
          bringElementsToFront({ itemIds: targetIds });
        }
        set({ selectedItemIds: Array.from(current), selectedPhotoId: null });
      } else {
        bringElementsToFront({ itemIds: targetIds });
        // Beim Anklicken eines Elements außerhalb der aktuell bearbeiteten Gruppe -> Bearbeitungsmodus verlassen
        const nextEditing =
          state.editingGroupId && item.groupId === state.editingGroupId
            ? state.editingGroupId
            : null;
        set({
          selectedItemIds: targetIds,
          selectedDimensionId: null,
          selectedAnnotationId: null,
          selectedPhotoId: null,
          editingGroupId: nextEditing,
        });
      }
    },

    selectWorkstation: (groupId) => {
      const state = get();
      const activeProject = state.timeMachinePreviewProject ?? state.project;
      const grp = activeProject.workstations.find((w) => w.id === groupId);
      if (!grp) return;
      bringElementsToFront({ itemIds: grp.itemIds });
      set({ selectedItemIds: [...grp.itemIds], selectedPhotoId: null, editingGroupId: null });
    },

    enterGroupEdit: (groupId) => {
      const grp = get().project.workstations.find((w) => w.id === groupId);
      if (!grp) return;
      set({ editingGroupId: groupId, selectedItemIds: [] });
    },

    exitGroupEdit: () => {
      const { editingGroupId, project } = get();
      if (!editingGroupId) return;
      const grp = project.workstations.find((w) => w.id === editingGroupId);
      set({
        editingGroupId: null,
        selectedItemIds: grp ? [...grp.itemIds] : [],
      });
    },

    groupSelectedItems: (name) => {
      const state = get();
      const selected = state.project.items.filter((it) =>
        state.selectedItemIds.includes(it.id),
      );
      if (selected.length < 2) return null;

      // Alle Objekte müssen ungesperrt sein
      if (selected.some((it) => isLayerEffectivelyLocked(it.layerId, state.project.layers))) {
        return null;
      }

      // Entscheidung 2a.2: Ein Arbeitsplatz liegt immer auf genau einer Ebene
      const targetLayerId = selected[0].layerId;
      const selectedSet = new Set(selected.map((i) => i.id));
      const groupId = makeId('ap');
      const nextNum = state.project.workstations.length + 1;

      const newGroup: WorkstationGroup = {
        id: groupId,
        name: name?.trim() || `Arbeitsplatz ${nextNum}`,
        layerId: targetLayerId,
        itemIds: selected.map((i) => i.id),
        labelOffset: { x: 0, y: 0 },
        showBorder: true,
      };

      commitProject((prev) => {
        // Vorherige Gruppenzugehörigkeiten bereinigen
        const cleanedGroups = prev.workstations
          .map((ws) => ({
            ...ws,
            itemIds: ws.itemIds.filter((id) => !selectedSet.has(id)),
          }))
          .filter((ws) => ws.itemIds.length >= 2);

        return {
          ...prev,
          items: prev.items.map((it) =>
            selectedSet.has(it.id)
              ? { ...it, layerId: targetLayerId, groupId }
              : it,
          ),
          workstations: [...cleanedGroups, newGroup],
        };
      });

      set({ selectedItemIds: newGroup.itemIds, editingGroupId: null });
      return newGroup;
    },

    ungroupSelected: () => {
      const state = get();
      const selectedItems = state.project.items.filter((it) =>
        state.selectedItemIds.includes(it.id),
      );
      const groupIds = new Set(
        selectedItems.map((i) => i.groupId).filter((id): id is string => Boolean(id)),
      );
      if (groupIds.size === 0) return;

      commitProject((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.groupId && groupIds.has(it.groupId) ? { ...it, groupId: undefined } : it,
        ),
        workstations: prev.workstations.filter((ws) => !groupIds.has(ws.id)),
      }));
      set({ editingGroupId: null });
    },

    updateWorkstation: (groupId, patch) => {
      commitProject((prev) => {
        const nextLayerId = patch.layerId;
        return {
          ...prev,
          workstations: prev.workstations.map((ws) =>
            ws.id === groupId ? { ...ws, ...patch } : ws,
          ),
          items: nextLayerId
            ? prev.items.map((it) =>
                it.groupId === groupId ? { ...it, layerId: nextLayerId } : it,
              )
            : prev.items,
        };
      });
    },

    // --- Platzierte Betriebsmittel ---
    placeItem: (templateId, xMm, yMm) => {
      const state = get();
      const tpl =
        state.project.embeddedTemplates[templateId] ??
        state.library.find((t) => t.id === templateId);
      if (!tpl) return null;

      const targetLayerId = ensureUnlockedTargetLayer(state.activeLayerId);
      if (!targetLayerId) return null;

      const newItem: PlacedItem = {
        id: makeId('item'),
        templateId: tpl.id,
        layerId: targetLayerId,
        x: Math.round(xMm),
        y: Math.round(yMm),
        rotation: 0,
      };

      commitProject((prev) => ({
        ...prev,
        embeddedTemplates: prev.embeddedTemplates[tpl.id]
          ? prev.embeddedTemplates
          : {
              ...prev.embeddedTemplates,
              [tpl.id]: structuredClone(tpl),
            },
        items: [...prev.items, newItem],
      }));

      set({
        activeLayerId: targetLayerId,
        selectedItemIds: [newItem.id],
        editingGroupId: null,
        activeTool: 'select',
      });
      return newItem;
    },

    updateItem: (itemId, patch, recordHistory = true) => {
      commitProject(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === itemId
              ? {
                  ...it,
                  ...patch,
                  rotation:
                    patch.rotation !== undefined
                      ? normalizeAngleDeg(patch.rotation)
                      : it.rotation,
                }
              : it,
          ),
        }),
        recordHistory,
      );
    },

    moveItemsBy: (itemIds, dxMm, dyMm, recordHistory = true) => {
      if (itemIds.length === 0 || (dxMm === 0 && dyMm === 0)) return;
      const idSet = new Set(itemIds);
      commitProject(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            idSet.has(it.id)
              ? {
                  ...it,
                  x: Math.round(it.x + dxMm),
                  y: Math.round(it.y + dyMm),
                }
              : it,
          ),
        }),
        recordHistory,
      );
    },

    rotateSelectionBy: (deltaDeg, recordHistory = true) => {
      const { selectedItemIds, selectedPolygonIds, project } = get();
      const selectedItems = project.items.filter(
        (it) =>
          selectedItemIds.includes(it.id) &&
          !isLayerEffectivelyLocked(it.layerId, project.layers),
      );
      const selectedPolys = (project.polygons ?? []).filter(
        (p) =>
          selectedPolygonIds.includes(p.id) &&
          !isLayerEffectivelyLocked(p.layerId, project.layers),
      );
      if (selectedItems.length === 0 && selectedPolys.length === 0) return;

      // Einzeln ausgewähltes Item
      if (selectedItems.length === 1 && selectedPolys.length === 0) {
        const only = selectedItems[0];
        get().updateItem(
          only.id,
          { rotation: normalizeAngleDeg(only.rotation + deltaDeg) },
          recordHistory,
        );
        return;
      }

      // Gemeinsamen Mittelpunkt über alle ausgewählten Items & freien Formen bestimmen
      const centers: [number, number][] = [];
      for (const it of selectedItems) centers.push([it.x, it.y]);
      for (const p of selectedPolys) {
        const m = getFreeShapeMetrics(p);
        centers.push([(m.minX + m.maxX) / 2, (m.minY + m.maxY) / 2]);
      }
      const cx = centers.reduce((s, c) => s + c[0], 0) / centers.length;
      const cy = centers.reduce((s, c) => s + c[1], 0) / centers.length;
      const rad = (deltaDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const itemIdSet = new Set(selectedItems.map((s) => s.id));
      const polyIdSet = new Set(selectedPolys.map((p) => p.id));

      commitProject(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) => {
            if (!itemIdSet.has(it.id)) return it;
            const dx = it.x - cx;
            const dy = it.y - cy;
            return {
              ...it,
              x: Math.round(cx + dx * cos - dy * sin),
              y: Math.round(cy + dx * sin + dy * cos),
              rotation: normalizeAngleDeg(it.rotation + deltaDeg),
            };
          }),
          polygons: (prev.polygons ?? []).map((p) => {
            if (!polyIdSet.has(p.id)) return p;
            const kind = p.kind ?? 'polygon';
            if (kind === 'rect' || kind === 'circle') {
              const dx = (p.x ?? 0) - cx;
              const dy = (p.y ?? 0) - cy;
              return {
                ...p,
                x: Math.round(cx + dx * cos - dy * sin),
                y: Math.round(cy + dx * sin + dy * cos),
                rotation: normalizeAngleDeg((p.rotation ?? 0) + deltaDeg),
              };
            }
            const rotPts: number[] = [];
            for (let i = 0; i < p.points.length; i += 2) {
              const dx = p.points[i] - cx;
              const dy = p.points[i + 1] - cy;
              rotPts.push(
                Math.round(cx + dx * cos - dy * sin),
                Math.round(cy + dx * sin + dy * cos),
              );
            }
            return { ...p, points: rotPts };
          }),
          workstations: prev.workstations.map((ws) => {
            if (ws.itemIds.length === 0 || !ws.itemIds.every((id) => itemIdSet.has(id))) {
              return ws;
            }
            const lox = ws.labelOffset.x;
            const loy = ws.labelOffset.y;
            return {
              ...ws,
              rotation: normalizeAngleDeg((ws.rotation ?? 0) + deltaDeg),
              labelOffset: {
                x: Math.round(lox * cos - loy * sin),
                y: Math.round(lox * sin + loy * cos),
              },
            };
          }),
        }),
        recordHistory,
      );
    },

    flipSelection: (axis) => {
      const { selectedItemIds, selectedPolygonIds, project } = get();
      const selectedItems = project.items.filter(
        (it) =>
          selectedItemIds.includes(it.id) &&
          !isLayerEffectivelyLocked(it.layerId, project.layers),
      );
      const selectedPolys = (project.polygons ?? []).filter(
        (p) =>
          selectedPolygonIds.includes(p.id) &&
          !isLayerEffectivelyLocked(p.layerId, project.layers),
      );
      if (selectedItems.length === 0 && selectedPolys.length === 0) return;

      if (selectedItems.length === 0 && selectedPolys.length === 1) {
        get().flipPolygon(selectedPolys[0].id, axis);
        return;
      }

      if (selectedItems.length === 1 && selectedPolys.length === 0) {
        const only = selectedItems[0];
        get().updateItem(only.id, {
          rotation: normalizeAngleDeg(-only.rotation),
          flipX: axis === 'x' ? !only.flipX : only.flipX,
          flipY: axis === 'y' ? !only.flipY : only.flipY,
        });
        return;
      }

      // Gemeinsamer Schwerpunkt aller ausgewählten Items & freien Formen
      const centers: [number, number][] = [];
      for (const it of selectedItems) centers.push([it.x, it.y]);
      for (const p of selectedPolys) {
        const m = getFreeShapeMetrics(p);
        centers.push([(m.minX + m.maxX) / 2, (m.minY + m.maxY) / 2]);
      }
      const cx = centers.reduce((s, c) => s + c[0], 0) / centers.length;
      const cy = centers.reduce((s, c) => s + c[1], 0) / centers.length;
      const itemIdSet = new Set(selectedItems.map((s) => s.id));
      const polyIdSet = new Set(selectedPolys.map((p) => p.id));

      commitProject((prev) => ({
        ...prev,
        items: prev.items.map((it) => {
          if (!itemIdSet.has(it.id)) return it;
          return {
            ...it,
            x: axis === 'x' ? Math.round(2 * cx - it.x) : it.x,
            y: axis === 'y' ? Math.round(2 * cy - it.y) : it.y,
            rotation: normalizeAngleDeg(-it.rotation),
            flipX: axis === 'x' ? !it.flipX : it.flipX,
            flipY: axis === 'y' ? !it.flipY : it.flipY,
          };
        }),
        polygons: (prev.polygons ?? []).map((p) => {
          if (!polyIdSet.has(p.id)) return p;
          const kind = p.kind ?? 'polygon';
          if (kind === 'rect' || kind === 'circle') {
            return {
              ...p,
              x: axis === 'x' ? Math.round(2 * cx - (p.x ?? 0)) : p.x,
              y: axis === 'y' ? Math.round(2 * cy - (p.y ?? 0)) : p.y,
              rotation: normalizeAngleDeg(-(p.rotation ?? 0)),
            };
          }
          const mirrored: number[] = [];
          for (let i = 0; i < p.points.length; i += 2) {
            mirrored.push(
              axis === 'x' ? Math.round(2 * cx - p.points[i]) : p.points[i],
              axis === 'y' ? Math.round(2 * cy - p.points[i + 1]) : p.points[i + 1],
            );
          }
          return { ...p, points: mirrored };
        }),
        workstations: prev.workstations.map((ws) => {
          if (ws.itemIds.length === 0 || !ws.itemIds.every((id) => itemIdSet.has(id))) return ws;
          return {
            ...ws,
            rotation: normalizeAngleDeg(-(ws.rotation ?? 0)),
            labelOffset: {
              x: axis === 'x' ? -ws.labelOffset.x : ws.labelOffset.x,
              y: axis === 'y' ? -ws.labelOffset.y : ws.labelOffset.y,
            },
          };
        }),
      }));
    },

    moveSelectionToLayer: (targetLayerId) => {
      const state = get();
      if (state.selectedItemIds.length === 0) return;
      const layer = state.project.layers.find((l) => l.id === targetLayerId);
      if (!layer) return;

      const selectedSet = new Set(state.selectedItemIds);
      // Falls ein Objekt zu einer Gruppe gehört, ganze Gruppe mitverschieben (1-Ebenen-Invariante)
      const affectedGroupIds = new Set<string>();
      for (const it of state.project.items) {
        if (selectedSet.has(it.id) && it.groupId) {
          affectedGroupIds.add(it.groupId);
        }
      }

      commitProject((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          selectedSet.has(it.id) || (it.groupId && affectedGroupIds.has(it.groupId))
            ? { ...it, layerId: targetLayerId }
            : it,
        ),
        workstations: prev.workstations.map((ws) =>
          affectedGroupIds.has(ws.id) ? { ...ws, layerId: targetLayerId } : ws,
        ),
      }));
    },

    deleteSelectedItems: () => {
      const { selectedItemIds, project } = get();
      if (selectedItemIds.length === 0) return;

      const removableSet = new Set(
        project.items
          .filter(
            (it) =>
              selectedItemIds.includes(it.id) &&
              !isLayerEffectivelyLocked(it.layerId, project.layers),
          )
          .map((it) => it.id),
      );
      if (removableSet.size === 0) return;

      commitProject((prev) => {
        const remainingItems = prev.items.filter((it) => !removableSet.has(it.id));
        const updatedGroups = prev.workstations
          .map((ws) => ({
            ...ws,
            itemIds: ws.itemIds.filter((id) => !removableSet.has(id)),
          }))
          .filter((ws) => ws.itemIds.length >= 2);
        const survivingGroupIds = new Set(updatedGroups.map((g) => g.id));

        return {
          ...prev,
          items: remainingItems.map((it) =>
            it.groupId && !survivingGroupIds.has(it.groupId)
              ? { ...it, groupId: undefined }
              : it,
          ),
          workstations: updatedGroups,
        };
      });

      set({ selectedItemIds: [], editingGroupId: null });
    },
  };
}
