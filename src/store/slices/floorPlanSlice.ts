import { ROOT_FLOORPLAN_LAYER_ID } from "../../utils/layerTree";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "importFloorPlanImage"
  | "setFloorPlanCalibration"
  | "updateFloorPlanSettings"
  | "addFloorPlanEraseOp"
  | "clearFloorPlanEraseOps"
  | "setFloorPlanEraserSizeMm"
  | "removeFloorPlan"
  | "setActiveTool"
  | "addCalibrationPoint"
  | "clearCalibration";

export function createFloorPlanSlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { pushSafetySnapshot, commitProject } = helpers;

  return {
    importFloorPlanImage: (imageDataUrl, widthPx, heightPx) => {
      if (get().project.floorPlan.imageDataUrl) {
        pushSafetySnapshot('Vor Grundriss-Wechsel');
      }
      const provisionalPxPerMm = widthPx > 0 ? widthPx / 20000 : 0.1;
      commitProject((prev) => ({
        ...prev,
        floorPlan: {
          ...prev.floorPlan,
          mode: 'import',
          imageDataUrl,
          imageWidthPx: widthPx,
          imageHeightPx: heightPx,
          pxPerMm: provisionalPxPerMm,
          offsetX: 0,
          offsetY: 0,
          locked: true,
          displayMode: 'color',
          eraserOps: [],
        },
      }));
      set({ activeTool: 'calibrate', calibrationPoints: [], selectedItemIds: [], editingGroupId: null });
    },

    setFloorPlanCalibration: (pxPerMm) => {
      if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) return;
      commitProject((prev) => ({
        ...prev,
        floorPlan: {
          ...prev.floorPlan,
          pxPerMm,
        },
      }));
      set({ activeTool: 'select', calibrationPoints: [] });
    },

    updateFloorPlanSettings: (patch) => {
      commitProject(
        (prev) => ({
          ...prev,
          floorPlan: {
            ...prev.floorPlan,
            ...patch,
          },
          layers:
            patch.locked !== undefined
              ? prev.layers.map((l) =>
                  l.id === ROOT_FLOORPLAN_LAYER_ID ? { ...l, locked: patch.locked! } : l,
                )
              : prev.layers,
        }),
        false,
      );
    },

    addFloorPlanEraseOp: (op) => {
      commitProject((prev) => ({
        ...prev,
        floorPlan: {
          ...prev.floorPlan,
          eraserOps: [...(prev.floorPlan.eraserOps ?? []), op],
        },
      }));
    },

    clearFloorPlanEraseOps: () => {
      if ((get().project.floorPlan.eraserOps?.length ?? 0) === 0) return;
      commitProject((prev) => ({
        ...prev,
        floorPlan: {
          ...prev.floorPlan,
          eraserOps: [],
        },
      }));
    },

    setFloorPlanEraserSizeMm: (sizeMm) =>
      set({ floorPlanEraserSizeMm: Math.max(50, Math.min(3000, Math.round(sizeMm))) }),

    removeFloorPlan: () => {
      commitProject((prev) => ({
        ...prev,
        floorPlan: {
          mode: 'none',
          opacity: 0.85,
          locked: true,
          offsetX: 0,
          offsetY: 0,
        },
      }));
      set({ activeTool: 'select', calibrationPoints: [] });
    },

    setActiveTool: (tool) => {
      set({
        activeTool: tool,
        calibrationPoints: [],
        selectedItemIds: tool === 'calibrate' ? [] : get().selectedItemIds,
        editingGroupId: tool === 'calibrate' ? null : get().editingGroupId,
      });
    },

    addCalibrationPoint: (point) => {
      set((state) => {
        if (state.calibrationPoints.length >= 2) {
          return { calibrationPoints: [point] };
        }
        return { calibrationPoints: [...state.calibrationPoints, point] };
      });
    },

    clearCalibration: () => {
      set({ calibrationPoints: [], activeTool: 'select' });
    },
  };
}
