import { create } from "zustand";
import { STANDARD_TEMPLATES } from "../data/defaultTemplates";
import { findDefaultActiveLayerId } from "../utils/layerTree";
import type { LayoutState } from "./slices/types";
import { createEmptyProject, createStoreHelpers } from "./slices/helpers";
import { createProjectHistorySlice } from "./slices/projectHistorySlice";
import { createTimeMachineSlice } from "./slices/timeMachineSlice";
import { createFloorPlanSlice } from "./slices/floorPlanSlice";
import { createLayerSlice } from "./slices/layerSlice";
import { createLibrarySlice } from "./slices/librarySlice";
import { createSelectionItemSlice } from "./slices/selectionItemSlice";
import { createClipboardSlice } from "./slices/clipboardSlice";
import { createZoneSlice } from "./slices/zoneSlice";
import { createAnnotationSlice } from "./slices/annotationSlice";
import { createPhotoSlice } from "./slices/photoSlice";
import { createPolygonSlice } from "./slices/polygonSlice";
import { createTemplateConversionSlice } from "./slices/templateConversionSlice";
import { createViewSettingsSlice } from "./slices/viewSettingsSlice";

export { createEmptyProject } from "./slices/helpers";
export type { StandardLayerPromptState } from "./slices/types";

export const useLayoutStore = create<LayoutState>((set, get) => {
  const helpers = createStoreHelpers(set, get);
  const initialProject = createEmptyProject();

  return {
    hydrated: false,
    project: initialProject,
    library: STANDARD_TEMPLATES,

    past: [],
    future: [],

    timeMachineSnapshots: [],
    timeMachineOpen: false,
    timeMachinePreviewId: null,
    timeMachinePreviewProject: null,
    timeMachineChangeScore: 0,
    timeMachineLastAutoAt: Date.now(),

    activeLayerId: findDefaultActiveLayerId(initialProject.layers),
    pendingStandardLayerPrompt: null,
    selectedItemIds: [],
    selectedDimensionId: null,
    selectedAnnotationId: null,
    selectedPhotoId: null,
    selectedPolygonIds: [],
    polygonPreset: "shape",
    dimensionColor: "#0369a1",
    editingGroupId: null,
    clipboard: null,

    activeTool: "select",
    calibrationPoints: [],

    activeZoneId: null,
    zoneBrushRadiusCells: 3,
    floorPlanEraserSizeMm: 450,

    showClearance: true,
    snapEnabled: true,
    polygonAngleSnap: true,
    showLiveDragDistances: false,
    gridSizeMm: 100,
    showGrid: true,
    gridOpacity: 0.45,
    gridLineStepMm: 1000,
    displayUnit: "cm",

    saveLibraryModalOpen: false,
    exportModalOpen: false,
    exportCropRect: null,

    ...createProjectHistorySlice(set, get, helpers),
    ...createTimeMachineSlice(set, get),
    ...createFloorPlanSlice(set, get, helpers),
    ...createLayerSlice(set, get, helpers),
    ...createLibrarySlice(set, get),
    ...createSelectionItemSlice(set, get, helpers),
    ...createClipboardSlice(set, get, helpers),
    ...createZoneSlice(set, get, helpers),
    ...createAnnotationSlice(set, get, helpers),
    ...createPhotoSlice(set, get, helpers),
    ...createPolygonSlice(set, get, helpers),
    ...createTemplateConversionSlice(set, get, helpers),
    ...createViewSettingsSlice(set, get),
  };
});
