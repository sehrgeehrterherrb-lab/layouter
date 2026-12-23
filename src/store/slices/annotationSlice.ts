import type { Annotation, DimensionLine } from "../../types/layout";
import { normalizeAngleDeg } from "../../utils/units";
import { makeId } from "./helpers";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "setDimensionColor"
  | "selectDimension"
  | "addDimension"
  | "updateDimension"
  | "deleteDimension"
  | "selectAnnotation"
  | "addAnnotation"
  | "updateAnnotation"
  | "deleteAnnotation";

export function createAnnotationSlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { commitProject, bringElementsToFront, ensureUnlockedTargetLayer } = helpers;

  return {
    // --- Bemaßung (Maßlinien für Handwerker – rein ebenengesteuert) ---
    setDimensionColor: (color) => set({ dimensionColor: color }),

    selectDimension: (dimId) => {
      if (dimId) {
        bringElementsToFront({ dimensionId: dimId });
      }
      set({
        selectedDimensionId: dimId,
        selectedItemIds: dimId ? [] : get().selectedItemIds,
        selectedAnnotationId: dimId ? null : get().selectedAnnotationId,
        selectedPhotoId: dimId ? null : get().selectedPhotoId,
        selectedPolygonIds: dimId ? [] : get().selectedPolygonIds,
        editingGroupId: dimId ? null : get().editingGroupId,
      });
    },

    addDimension: (x1, y1, x2, y2, label) => {
      const state = get();
      if (Math.hypot(x2 - x1, y2 - y1) < 10) return null;

      const targetLayerId = ensureUnlockedTargetLayer(state.activeLayerId);
      if (!targetLayerId) return null;

      const newDim: DimensionLine = {
        id: makeId('dim'),
        layerId: targetLayerId,
        x1: Math.round(x1),
        y1: Math.round(y1),
        x2: Math.round(x2),
        y2: Math.round(y2),
        label: label?.trim() || undefined,
        color: state.dimensionColor,
      };

      commitProject((prev) => ({
        ...prev,
        dimensions: [...prev.dimensions, newDim],
      }));
      set({
        selectedDimensionId: newDim.id,
        selectedItemIds: [],
        selectedAnnotationId: null,
      });
      return newDim;
    },

    updateDimension: (dimId, patch, recordHistory = true) => {
      commitProject(
        (prev) => ({
          ...prev,
          dimensions: prev.dimensions.map((d) => (d.id === dimId ? { ...d, ...patch } : d)),
        }),
        recordHistory,
      );
    },

    deleteDimension: (dimId) => {
      commitProject((prev) => ({
        ...prev,
        dimensions: prev.dimensions.filter((d) => d.id !== dimId),
      }));
      if (get().selectedDimensionId === dimId) {
        set({ selectedDimensionId: null });
      }
    },

    // --- Beschriftungen, Kommentare & Sprechblasen (rein ebenengesteuert) ---
    selectAnnotation: (annId) => {
      if (annId) {
        bringElementsToFront({ annotationId: annId });
      }
      set({
        selectedAnnotationId: annId,
        selectedItemIds: annId ? [] : get().selectedItemIds,
        selectedDimensionId: annId ? null : get().selectedDimensionId,
        selectedPhotoId: annId ? null : get().selectedPhotoId,
        selectedPolygonIds: annId ? [] : get().selectedPolygonIds,
        editingGroupId: annId ? null : get().editingGroupId,
      });
    },

    addAnnotation: (kind, xMm, yMm, preset) => {
      const state = get();
      const targetLayerId = ensureUnlockedTargetLayer(state.activeLayerId);
      if (!targetLayerId) return null;

      const mode = preset ?? (kind === 'callout' ? 'callout' : 'plain');
      const isCallout = kind === 'callout' || mode === 'callout';

      const newAnn: Annotation = {
        id: makeId('ann'),
        layerId: targetLayerId,
        kind: isCallout ? 'callout' : 'text',
        text: isCallout ? 'Kommentar / Hinweis' : 'Beschriftung',
        x: Math.round(xMm),
        y: Math.round(yMm),
        width: isCallout ? 2800 : 2400,
        pointerX: isCallout ? Math.round(xMm - 1200) : undefined,
        pointerY: isCallout ? Math.round(yMm + 1400) : undefined,
        fontFamily: 'sans',
        fontSizeMm: 280,
        bold: mode === 'plain',
        italic: false,
        align: mode === 'plain' ? 'center' : 'left',
        verticalAlign: 'middle',
        textColor: '#0f172a',
        backgroundColor:
          mode === 'plain'
            ? null
            : mode === 'filled'
              ? '#fef3c7'
              : '#ffffff',
        borderColor:
          mode === 'plain'
            ? null
            : mode === 'callout'
              ? '#334155'
              : mode === 'filled'
                ? '#d97706'
                : '#475569',
        borderWidth: mode === 'plain' ? 0 : 2,
        rotation: 0,
      };

      commitProject((prev) => ({
        ...prev,
        annotations: [...(prev.annotations ?? []), newAnn],
      }));
      set({
        selectedAnnotationId: newAnn.id,
        selectedItemIds: [],
        selectedDimensionId: null,
        activeTool: 'select',
      });
      return newAnn;
    },

    updateAnnotation: (annId, patch, recordHistory = true) => {
      commitProject(
        (prev) => ({
          ...prev,
          annotations: (prev.annotations ?? []).map((a) =>
            a.id === annId
              ? {
                  ...a,
                  ...patch,
                  rotation:
                    patch.rotation !== undefined
                      ? normalizeAngleDeg(patch.rotation)
                      : a.rotation,
                }
              : a,
          ),
        }),
        recordHistory,
      );
    },

    deleteAnnotation: (annId) => {
      commitProject((prev) => ({
        ...prev,
        annotations: (prev.annotations ?? []).filter((a) => a.id !== annId),
      }));
      if (get().selectedAnnotationId === annId) {
        set({ selectedAnnotationId: null });
      }
    },
  };
}
