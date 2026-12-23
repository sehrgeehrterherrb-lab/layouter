import type { FreePolygon } from "../../types/layout";
import { normalizeAngleDeg } from "../../utils/units";
import { getFreeShapeMetrics } from "../../utils/geometry";
import { isLayerEffectivelyLocked } from "../../utils/layerTree";
import { unionFreeShapes } from "../../utils/polygonUnion";
import { showToast } from "../useToastStore";
import { makeId } from "./helpers";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "setPolygonPreset"
  | "selectPolygon"
  | "selectPolygons"
  | "togglePolygonSelection"
  | "selectItemsAndPolygons"
  | "addPolygon"
  | "addFreeRectOrCircle"
  | "updatePolygon"
  | "movePolygonBy"
  | "movePolygonsBy"
  | "movePolygonsToLayer"
  | "updatePolygonVertex"
  | "insertPolygonVertex"
  | "removePolygonVertex"
  | "flipPolygon"
  | "duplicatePolygon"
  | "duplicateSelectedPolygons"
  | "deletePolygon"
  | "deleteSelectedPolygons"
  | "mergeSelectedPolygons";

export function createPolygonSlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { commitProject, bringElementsToFront, ensureUnlockedTargetLayer } = helpers;

  return {
    // --- Freie Formen & Polygone (direkt im Haupt-Canvas auf allen Ebenen, mit Mehrfachauswahl) ---
    setPolygonPreset: (preset) => set({ polygonPreset: preset }),

    selectPolygon: (polyId) => {
      if (polyId) {
        bringElementsToFront({ polyIds: [polyId] });
      }
      set({
        selectedPolygonIds: polyId ? [polyId] : [],
        selectedItemIds: polyId ? [] : get().selectedItemIds,
        selectedDimensionId: polyId ? null : get().selectedDimensionId,
        selectedAnnotationId: polyId ? null : get().selectedAnnotationId,
        selectedPhotoId: polyId ? null : get().selectedPhotoId,
        editingGroupId: polyId ? null : get().editingGroupId,
      });
    },

    selectPolygons: (polyIds) => {
      const unique = Array.from(new Set(polyIds));
      if (unique.length > 0) {
        bringElementsToFront({ polyIds: unique });
      }
      set({
        selectedPolygonIds: unique,
        selectedItemIds: unique.length > 0 ? [] : get().selectedItemIds,
        selectedDimensionId: unique.length > 0 ? null : get().selectedDimensionId,
        selectedAnnotationId: unique.length > 0 ? null : get().selectedAnnotationId,
        selectedPhotoId: unique.length > 0 ? null : get().selectedPhotoId,
        editingGroupId: unique.length > 0 ? null : get().editingGroupId,
      });
    },

    togglePolygonSelection: (polyId) => {
      const current = get().selectedPolygonIds;
      const removing = current.includes(polyId);
      const next = removing ? current.filter((id) => id !== polyId) : [...current, polyId];
      if (!removing) {
        bringElementsToFront({ polyIds: [polyId] });
      }
      set({
        selectedPolygonIds: next,
        selectedDimensionId: null,
        selectedAnnotationId: null,
        editingGroupId: null,
      });
    },

    selectItemsAndPolygons: (itemIds, polyIds) => {
      const uniqueItems = Array.from(new Set(itemIds));
      const uniquePolys = Array.from(new Set(polyIds));
      const any = uniqueItems.length > 0 || uniquePolys.length > 0;
      if (any) {
        bringElementsToFront({ itemIds: uniqueItems, polyIds: uniquePolys });
      }
      set({
        selectedItemIds: uniqueItems,
        selectedPolygonIds: uniquePolys,
        selectedDimensionId: any ? null : get().selectedDimensionId,
        selectedAnnotationId: any ? null : get().selectedAnnotationId,
        editingGroupId: any ? null : get().editingGroupId,
      });
    },

    addPolygon: (points, closed, preset) => {
      if (points.length < 4) return null;
      const state = get();
      const targetLayerId = ensureUnlockedTargetLayer(state.activeLayerId);
      if (!targetLayerId) return null;

      const stylePreset = preset ?? state.polygonPreset;
      const style =
        stylePreset === 'clearance'
          ? {
              role: 'clearance' as const,
              fill: '#38bdf8' as string | null,
              fillOpacity: 0.22,
              stroke: '#0284c7',
              strokeWidthMm: 35,
              dashed: true,
              hatched: false,
              label: undefined as string | undefined,
              labelColor: '#0369a1',
            }
          : stylePreset === 'shape'
            ? {
                role: 'body' as const,
                fill: '#cbd5e1' as string | null,
                fillOpacity: 0.9,
                stroke: '#334155',
                strokeWidthMm: 35,
                dashed: false,
                hatched: false,
                label: undefined as string | undefined,
                labelColor: '#1e293b',
              }
            : stylePreset === 'wall'
              ? {
                  role: 'body' as const,
                  fill: (closed ? '#ffffff' : null) as string | null,
                  fillOpacity: closed ? 0.75 : 0,
                  stroke: '#1e293b',
                  strokeWidthMm: 250,
                  dashed: false,
                  hatched: false,
                  label: undefined as string | undefined,
                  labelColor: '#334155',
                }
              : {
                  role: 'body' as const,
                  fill: '#ef4444' as string | null,
                  fillOpacity: 0.22,
                  stroke: '#dc2626',
                  strokeWidthMm: 45,
                  dashed: true,
                  hatched: true,
                  label: 'Fluchtweg' as string | undefined,
                  labelColor: '#991b1b',
                };

      const newPoly: FreePolygon = {
        id: makeId('poly'),
        layerId: targetLayerId,
        kind: 'polygon',
        points: points.map((v) => Math.round(v)),
        closed,
        ...style,
      };

      commitProject((prev) => ({
        ...prev,
        polygons: [...(prev.polygons ?? []), newPoly],
      }));
      set({
        selectedPolygonIds: [newPoly.id],
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        activeTool: 'select',
      });
      return newPoly;
    },

    addFreeRectOrCircle: (kind, cxMm, cyMm, widthMm, heightMm, preset) => {
      const state = get();
      const targetLayerId = ensureUnlockedTargetLayer(state.activeLayerId);
      if (!targetLayerId) return null;

      const stylePreset = preset ?? state.polygonPreset;
      const style =
        stylePreset === 'clearance'
          ? {
              role: 'clearance' as const,
              fill: '#38bdf8' as string | null,
              fillOpacity: 0.22,
              stroke: '#0284c7',
              strokeWidthMm: 35,
              dashed: true,
              hatched: false,
              label: undefined as string | undefined,
              labelColor: '#0369a1',
            }
          : stylePreset === 'shape'
            ? {
                role: 'body' as const,
                fill: '#cbd5e1' as string | null,
                fillOpacity: 0.9,
                stroke: '#334155',
                strokeWidthMm: 35,
                dashed: false,
                hatched: false,
                label: undefined as string | undefined,
                labelColor: '#1e293b',
              }
            : stylePreset === 'wall'
              ? {
                  role: 'body' as const,
                  fill: '#475569' as string | null,
                  fillOpacity: 0.92,
                  stroke: '#0f172a',
                  strokeWidthMm: 40,
                  dashed: false,
                  hatched: false,
                  label: undefined as string | undefined,
                  labelColor: '#334155',
                }
              : {
                  role: 'body' as const,
                  fill: '#ef4444' as string | null,
                  fillOpacity: 0.22,
                  stroke: '#dc2626',
                  strokeWidthMm: 45,
                  dashed: true,
                  hatched: true,
                  label: 'Fluchtweg' as string | undefined,
                  labelColor: '#991b1b',
                };

      const newShape: FreePolygon = {
        id: makeId('shape'),
        layerId: targetLayerId,
        kind,
        points: [],
        x: Math.round(cxMm),
        y: Math.round(cyMm),
        width: Math.max(50, Math.round(widthMm)),
        height: Math.max(50, Math.round(heightMm)),
        rotation: 0,
        closed: true,
        ...style,
      };

      commitProject((prev) => ({
        ...prev,
        polygons: [...(prev.polygons ?? []), newShape],
      }));
      set({
        selectedPolygonIds: [newShape.id],
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        activeTool: 'select',
      });
      return newShape;
    },

    updatePolygon: (polyId, patch, recordHistory = true) => {
      commitProject(
        (prev) => ({
          ...prev,
          polygons: (prev.polygons ?? []).map((p) =>
            p.id === polyId
              ? {
                  ...p,
                  ...patch,
                  rotation:
                    patch.rotation !== undefined
                      ? normalizeAngleDeg(patch.rotation)
                      : p.rotation,
                }
              : p,
          ),
        }),
        recordHistory,
      );
    },

    movePolygonBy: (polyId, dxMm, dyMm, recordHistory = true) => {
      get().movePolygonsBy([polyId], dxMm, dyMm, recordHistory);
    },

    movePolygonsBy: (polyIds, dxMm, dyMm, recordHistory = true) => {
      if (polyIds.length === 0 || (dxMm === 0 && dyMm === 0)) return;
      const idSet = new Set(polyIds);
      commitProject(
        (prev) => ({
          ...prev,
          polygons: (prev.polygons ?? []).map((p) => {
            if (!idSet.has(p.id)) return p;
            const kind = p.kind ?? 'polygon';
            if (kind === 'rect' || kind === 'circle') {
              return {
                ...p,
                x: Math.round((p.x ?? 0) + dxMm),
                y: Math.round((p.y ?? 0) + dyMm),
              };
            }
            const moved: number[] = [];
            for (let i = 0; i < p.points.length; i += 2) {
              moved.push(Math.round(p.points[i] + dxMm), Math.round(p.points[i + 1] + dyMm));
            }
            return { ...p, points: moved };
          }),
        }),
        recordHistory,
      );
    },

    movePolygonsToLayer: (polyIds, targetLayerId) => {
      if (polyIds.length === 0) return;
      const idSet = new Set(polyIds);
      commitProject((prev) => ({
        ...prev,
        polygons: (prev.polygons ?? []).map((p) =>
          idSet.has(p.id) ? { ...p, layerId: targetLayerId } : p,
        ),
      }));
    },

    updatePolygonVertex: (polyId, vertexIndex, xMm, yMm, recordHistory = true) => {
      commitProject(
        (prev) => ({
          ...prev,
          polygons: (prev.polygons ?? []).map((p) => {
            if (p.id !== polyId) return p;
            const next = [...p.points];
            const idx = vertexIndex * 2;
            if (idx < 0 || idx + 1 >= next.length) return p;
            next[idx] = Math.round(xMm);
            next[idx + 1] = Math.round(yMm);
            return { ...p, points: next };
          }),
        }),
        recordHistory,
      );
    },

    insertPolygonVertex: (polyId, afterIndex, xMm, yMm) => {
      commitProject((prev) => ({
        ...prev,
        polygons: (prev.polygons ?? []).map((p) => {
          if (p.id !== polyId) return p;
          const next = [...p.points];
          const insertAt = Math.min(next.length, (afterIndex + 1) * 2);
          next.splice(insertAt, 0, Math.round(xMm), Math.round(yMm));
          return { ...p, points: next };
        }),
      }));
    },

    removePolygonVertex: (polyId, vertexIndex) => {
      commitProject((prev) => ({
        ...prev,
        polygons: (prev.polygons ?? []).map((p) => {
          if (p.id !== polyId) return p;
          const minPts = p.closed ? 3 : 2;
          if (p.points.length / 2 <= minPts) return p;
          const next = [...p.points];
          next.splice(vertexIndex * 2, 2);
          return { ...p, points: next };
        }),
      }));
    },

    flipPolygon: (polyId, axis) => {
      const state = get();
      const target = (state.project.polygons ?? []).find((p) => p.id === polyId);
      if (!target || isLayerEffectivelyLocked(target.layerId, state.project.layers)) return;

      const kind = target.kind ?? 'polygon';
      if (kind === 'rect' || kind === 'circle') {
        get().updatePolygon(polyId, {
          rotation: normalizeAngleDeg(-(target.rotation ?? 0)),
        });
        return;
      }

      const m = getFreeShapeMetrics(target);
      const cx = (m.minX + m.maxX) / 2;
      const cy = (m.minY + m.maxY) / 2;
      const mirrored: number[] = [];
      for (let i = 0; i < target.points.length; i += 2) {
        const vx = target.points[i];
        const vy = target.points[i + 1];
        mirrored.push(
          axis === 'x' ? Math.round(2 * cx - vx) : vx,
          axis === 'y' ? Math.round(2 * cy - vy) : vy,
        );
      }
      get().updatePolygon(polyId, { points: mirrored });
    },

    duplicatePolygon: (polyId) => {
      const orig = (get().project.polygons ?? []).find((p) => p.id === polyId);
      if (!orig) return;
      const offset = 400;
      const kind = orig.kind ?? 'polygon';
      const copy: FreePolygon =
        kind === 'rect' || kind === 'circle'
          ? {
              ...orig,
              id: makeId('shape'),
              x: (orig.x ?? 0) + offset,
              y: (orig.y ?? 0) + offset,
              points: [],
            }
          : {
              ...orig,
              id: makeId('poly'),
              points: orig.points.map((v) => v + offset),
            };
      commitProject((prev) => ({
        ...prev,
        polygons: [...(prev.polygons ?? []), copy],
      }));
      set({ selectedPolygonIds: [copy.id] });
    },

    duplicateSelectedPolygons: () => {
      const state = get();
      const origs = (state.project.polygons ?? []).filter((p) =>
        state.selectedPolygonIds.includes(p.id),
      );
      if (origs.length === 0) return;
      const offset = 400;
      const copies: FreePolygon[] = origs.map((orig) => {
        const kind = orig.kind ?? 'polygon';
        return kind === 'rect' || kind === 'circle'
          ? {
              ...orig,
              id: makeId('shape'),
              x: (orig.x ?? 0) + offset,
              y: (orig.y ?? 0) + offset,
              points: [],
            }
          : {
              ...orig,
              id: makeId('poly'),
              points: orig.points.map((v) => v + offset),
            };
      });
      commitProject((prev) => ({
        ...prev,
        polygons: [...(prev.polygons ?? []), ...copies],
      }));
      set({ selectedPolygonIds: copies.map((c) => c.id) });
    },

    deletePolygon: (polyId) => {
      commitProject((prev) => ({
        ...prev,
        polygons: (prev.polygons ?? []).filter((p) => p.id !== polyId),
      }));
      set((s) => ({
        selectedPolygonIds: s.selectedPolygonIds.filter((id) => id !== polyId),
      }));
    },

    deleteSelectedPolygons: () => {
      const state = get();
      const deletableIds = new Set(
        (state.project.polygons ?? [])
          .filter(
            (p) =>
              state.selectedPolygonIds.includes(p.id) &&
              !isLayerEffectivelyLocked(p.layerId, state.project.layers),
          )
          .map((p) => p.id),
      );
      if (deletableIds.size === 0) return;
      commitProject((prev) => ({
        ...prev,
        polygons: (prev.polygons ?? []).filter((p) => !deletableIds.has(p.id)),
      }));
      set({ selectedPolygonIds: [] });
    },

    mergeSelectedPolygons: () => {
      const state = get();
      const selSet = new Set(state.selectedPolygonIds);
      const selected = (state.project.polygons ?? []).filter(
        (p) => selSet.has(p.id) && !isLayerEffectivelyLocked(p.layerId, state.project.layers),
      );
      const closedShapes = selected.filter(
        (p) => (p.kind ?? 'polygon') !== 'polygon' || p.closed,
      );
      if (closedShapes.length < 2) {
        showToast(
          'Mindestens 2 geschlossene Formen auswählen',
          'error',
          'Offene Linien können nicht verschmolzen werden.',
        );
        return false;
      }

      const result = unionFreeShapes(closedShapes);
      if (!result.ok) {
        showToast('Formen nicht verschmolzen', 'error', result.reason);
        return false;
      }

      const base = closedShapes[0];
      const mergedIds = new Set(closedShapes.map((p) => p.id));
      const newPolys: FreePolygon[] = result.polygons.map((pts, idx) => ({
        id: makeId('poly'),
        layerId: base.layerId,
        kind: 'polygon',
        role: base.role,
        points: pts,
        closed: true,
        stroke: base.stroke,
        strokeWidthMm: base.strokeWidthMm,
        fill: base.fill,
        fillOpacity: base.fillOpacity,
        dashed: base.dashed,
        hatched: base.hatched,
        label: idx === 0 ? base.label : undefined,
        labelColor: base.labelColor,
      }));

      commitProject((prev) => ({
        ...prev,
        polygons: [
          ...(prev.polygons ?? []).filter((p) => !mergedIds.has(p.id)),
          ...newPolys,
        ],
      }));
      set({
        selectedPolygonIds: newPolys.map((p) => p.id),
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
      });
      showToast(
        newPolys.length === 1
          ? `${closedShapes.length} Formen zu 1 Polygon verschmolzen`
          : `${closedShapes.length} Formen zu ${newPolys.length} Polygonen verschmolzen`,
        'success',
      );
      return true;
    },
  };
}
