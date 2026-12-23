import type { LayoutState, StoreGet, StoreSet } from "./types";

type SliceKeys =
  | "toggleClearance"
  | "toggleSnap"
  | "togglePolygonAngleSnap"
  | "toggleLiveDragDistances"
  | "setGridSizeMm"
  | "toggleGrid"
  | "setGridOpacity"
  | "setGridLineStepMm"
  | "setDisplayUnit"
  | "openExportModal"
  | "closeExportModal"
  | "startExportCropSelection"
  | "setExportCropRect"
  | "resolveTemplate";

export function createViewSettingsSlice(
  set: StoreSet,
  get: StoreGet,
): Pick<LayoutState, SliceKeys> {
  return {
    toggleClearance: () => set((s) => ({ showClearance: !s.showClearance })),
    toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
    togglePolygonAngleSnap: () => set((s) => ({ polygonAngleSnap: !s.polygonAngleSnap })),
    toggleLiveDragDistances: () =>
      set((s) => ({ showLiveDragDistances: !s.showLiveDragDistances })),
    setGridSizeMm: (mm) => set({ gridSizeMm: mm }),
    toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
    setGridOpacity: (opacity) =>
      set({ gridOpacity: Math.max(0, Math.min(1, opacity)) }),
    setGridLineStepMm: (mm) => set({ gridLineStepMm: Math.max(50, mm) }),
    setDisplayUnit: (unit) => set({ displayUnit: unit }),

    openExportModal: () => set({ exportModalOpen: true, activeTool: 'select' }),
    closeExportModal: () => set({ exportModalOpen: false }),
    startExportCropSelection: () =>
      set({
        exportModalOpen: false,
        activeTool: 'export-area',
        selectedItemIds: [],
        selectedDimensionId: null,
        editingGroupId: null,
      }),
    setExportCropRect: (rect) => set({ exportCropRect: rect }),

    resolveTemplate: (templateId) => {
      const state = get();
      return (
        state.timeMachinePreviewProject?.embeddedTemplates[templateId] ??
        state.project.embeddedTemplates[templateId] ??
        state.library.find((t) => t.id === templateId)
      );
    },
  };
}
