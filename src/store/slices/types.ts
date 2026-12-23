import type { StoreApi } from "zustand";
import type {
  ActiveTool,
  Annotation,
  AnnotationKind,
  CalibrationPoint,
  CropRectMm,
  DimensionLine,
  EquipmentTemplate,
  FloorPlanData,
  FloorPlanEraseOp,
  FreePolygon,
  Layer,
  PlacedItem,
  PlanPhoto,
  PolygonPreset,
  Project,
  TimeMachineSnapshot,
  WorkstationGroup,
  ZoneDef,
  ZoneSmoothStyle,
} from "../../types/layout";
import type { DisplayUnit } from "../../utils/units";
import type { convertFreeShapeToShapePart } from "../../utils/geometry";

export interface ClipboardData {
  items: PlacedItem[];
  workstations: WorkstationGroup[];
  templates: Record<string, EquipmentTemplate>;
  photo?: PlanPhoto;
  photoAssetDataUrl?: string;
  pasteCount: number;
}

export interface StandardLayerPromptState {
  mode: 'suggest-standard' | 'special-layer-guard';
  actionLabel: string;
  variantName?: string;
  standardLayerId?: string;
  standardLayerName?: string;
  currentLayerName: string;
  onUseStandard?: () => void;
  onContinueHere: () => void;
}

export interface LayoutState {
  hydrated: boolean;
  project: Project;
  library: EquipmentTemplate[];

  // History (Undo / Redo)
  past: Project[];
  future: Project[];

  // Zeitreise (Time Machine)
  timeMachineSnapshots: TimeMachineSnapshot[];
  timeMachineOpen: boolean;
  timeMachinePreviewId: string | null;
  timeMachinePreviewProject: Project | null;
  timeMachineChangeScore: number;
  timeMachineLastAutoAt: number;

  // Selection & Layers (Ampel-System: genau eine grüne Ebene oder null = alle Rot)
  activeLayerId: string | null;
  pendingStandardLayerPrompt: StandardLayerPromptState | null;
  selectedItemIds: string[];
  selectedDimensionId: string | null;
  selectedAnnotationId: string | null;
  selectedPhotoId: string | null;
  selectedPolygonIds: string[];
  polygonPreset: PolygonPreset;
  dimensionColor: string;
  /** Wenn gesetzt, bearbeitet der Nutzer gerade einzelne Objekte innerhalb dieser Gruppe */
  editingGroupId: string | null;

  // Clipboard (Copy / Paste für Einzelobjekte & komplette Arbeitsplätze)
  clipboard: ClipboardData | null;

  // Tools
  activeTool: ActiveTool;
  calibrationPoints: CalibrationPoint[];
  /** Pinsel-Durchmesser für den Grundriss-Radiergummi in mm */
  floorPlanEraserSizeMm: number;

  // Zone brush state
  activeZoneId: string | null;
  zoneBrushRadiusCells: number; // 1..12 Zellen

  // View settings
  showClearance: boolean;
  snapEnabled: boolean;
  polygonAngleSnap: boolean;
  showLiveDragDistances: boolean;
  gridSizeMm: number;
  /** Visuelles Raster über dem Grundriss */
  showGrid: boolean;
  gridOpacity: number; // 0..1
  gridLineStepMm: number; // z. B. 250, 500, 1000, 2000, 5000
  displayUnit: DisplayUnit;

  saveLibraryModalOpen: boolean;

  // Export & Druckausschnitt
  exportModalOpen: boolean;
  exportCropRect: CropRectMm | null;

  // Lifecycle
  initFromStorage: () => Promise<void>;

  // History
  undo: () => void;
  redo: () => void;
  pushHistorySnapshot: () => void;

  // Project actions
  setProjectMeta: (patch: Partial<Project['meta']>) => void;
  newProject: () => void;
  loadProject: (project: Project, snapshots?: TimeMachineSnapshot[]) => void;

  // Zeitreise (Time Machine)
  toggleTimeMachine: (open?: boolean) => void;
  setTimeMachinePreview: (snapshotId: string | null) => void;
  createMilestone: (label?: string) => TimeMachineSnapshot;
  toggleSnapshotPin: (snapshotId: string) => void;
  renameSnapshot: (snapshotId: string, label: string) => void;
  deleteSnapshot: (snapshotId: string) => void;
  restoreSnapshot: (snapshotId: string) => void;
  recordSaveSnapshot: () => TimeMachineSnapshot[];
  tickTimeMachineAutoCheck: () => void;

  // Floorplan actions
  importFloorPlanImage: (imageDataUrl: string, widthPx: number, heightPx: number) => void;
  setFloorPlanCalibration: (pxPerMm: number) => void;
  updateFloorPlanSettings: (patch: Partial<FloorPlanData>) => void;
  addFloorPlanEraseOp: (op: FloorPlanEraseOp) => void;
  clearFloorPlanEraseOps: () => void;
  setFloorPlanEraserSizeMm: (sizeMm: number) => void;
  removeFloorPlan: () => void;

  // Calibration tool
  setActiveTool: (tool: ActiveTool) => void;
  addCalibrationPoint: (point: CalibrationPoint) => void;
  clearCalibration: () => void;

  // Hierarchical Layer Tree actions (Ampel-System)
  setActiveLayer: (layerId: string | null) => void;
  toggleLayerAmpel: (layerId: string) => void;
  requestStandardLayerAction: (
    expectedType: 'dimensions' | 'annotations' | 'zones',
    actionLabel: string,
    proceed: (targetLayerId: string) => void,
  ) => void;
  requestObjectLayerAction: (proceed: (targetLayerId: string) => void) => void;
  dismissStandardLayerPrompt: () => void;
  addLayer: (parentId: string, name?: string) => Layer;
  renameLayer: (layerId: string, name: string) => void;
  toggleLayerVisibility: (layerId: string) => void;
  toggleLayerLock: (layerId: string) => void;
  toggleLayerCollapsed: (layerId: string) => void;
  setLayerOpacity: (layerId: string, opacity: number) => void;
  moveLayerOrder: (layerId: string, direction: 'up' | 'down') => void;
  duplicateLayerSubtree: (layerId: string) => void;
  deleteLayerSubtree: (layerId: string) => void;

  // Library (Immutable templates)
  addTemplateToLibrary: (
    data: Omit<EquipmentTemplate, 'id' | 'createdAt'>,
  ) => EquipmentTemplate;
  deleteTemplateFromLibrary: (templateId: string) => void;
  importLibraryTemplates: (templates: EquipmentTemplate[]) => number;

  // Selection & Groups (Workstations)
  selectItems: (itemIds: string[]) => void;
  selectItemWithGroupExpansion: (itemId: string, additive?: boolean) => void;
  selectWorkstation: (groupId: string) => void;
  enterGroupEdit: (groupId: string) => void;
  exitGroupEdit: () => void;
  groupSelectedItems: (name?: string) => WorkstationGroup | null;
  ungroupSelected: () => void;
  updateWorkstation: (groupId: string, patch: Partial<WorkstationGroup>) => void;

  // Placed items
  placeItem: (templateId: string, xMm: number, yMm: number) => PlacedItem | null;
  updateItem: (itemId: string, patch: Partial<PlacedItem>, recordHistory?: boolean) => void;
  moveItemsBy: (itemIds: string[], dxMm: number, dyMm: number, recordHistory?: boolean) => void;
  rotateSelectionBy: (deltaDeg: number, recordHistory?: boolean) => void;
  flipSelection: (axis: 'x' | 'y') => void;
  moveSelectionToLayer: (targetLayerId: string) => void;
  deleteSelectedItems: () => void;

  // Copy / Paste & Duplicate
  copySelection: () => void;
  pasteClipboard: () => void;
  duplicateSelection: () => void;

  // Zones (Ebenen-gebundene Entities + Glätten)
  setActiveZoneId: (zoneId: string | null) => void;
  setZoneBrushRadiusCells: (radius: number) => void;
  addZoneDef: (name?: string, color?: string, layerId?: string) => ZoneDef | null;
  updateZoneDef: (zoneId: string, patch: Partial<ZoneDef>) => void;
  deleteZoneDef: (zoneId: string) => void;
  clearZoneCells: (zoneId: string) => void;
  paintZoneCells: (cellKeys: string[], zoneId: string | null) => void;
  smoothZone: (zoneId: string, level: number, style?: ZoneSmoothStyle) => void;
  setZonesOpacity: (opacity: number) => void;
  toggleZonesVisible: () => void;
  setZoneCellSizeMm: (cellSizeMm: number) => void;

  // Dimensions (Maßlinien für Handwerker – Sichtbarkeit rein über Ebenen-Logik!)
  setDimensionColor: (color: string) => void;
  selectDimension: (dimId: string | null) => void;
  addDimension: (x1: number, y1: number, x2: number, y2: number, label?: string) => DimensionLine | null;
  updateDimension: (dimId: string, patch: Partial<DimensionLine>, recordHistory?: boolean) => void;
  deleteDimension: (dimId: string) => void;

  // Annotations (Beschriftungen, Kommentare & Sprechblasen – rein über Ebenen-Logik!)
  selectAnnotation: (annId: string | null) => void;
  addAnnotation: (
    kind: AnnotationKind,
    xMm: number,
    yMm: number,
    preset?: 'plain' | 'box' | 'filled' | 'callout',
  ) => Annotation | null;
  updateAnnotation: (annId: string, patch: Partial<Annotation>, recordHistory?: boolean) => void;
  deleteAnnotation: (annId: string) => void;

  // Referenzfotos auf Ebenen (v3.0+)
  selectPhoto: (photoId: string | null) => void;
  addPhoto: (params: {
    dataUrl: string;
    widthMm: number;
    heightMm: number;
    xMm: number;
    yMm: number;
    caption?: string;
    layerId?: string;
  }) => PlanPhoto | null;
  updatePhoto: (photoId: string, patch: Partial<PlanPhoto>, recordHistory?: boolean) => void;
  replacePhotoAsset: (
    photoId: string,
    newDataUrl: string,
    newWidthMm?: number,
    newHeightMm?: number,
  ) => void;
  deletePhoto: (photoId: string) => void;
  duplicatePhoto: (photoId: string) => void;

  // Free Shapes & Polygons (direkt auf dem Haupt-Canvas in allen Ebenen, mit Mehrfachauswahl)
  setPolygonPreset: (preset: PolygonPreset) => void;
  selectPolygon: (polyId: string | null) => void;
  selectPolygons: (polyIds: string[]) => void;
  togglePolygonSelection: (polyId: string) => void;
  selectItemsAndPolygons: (itemIds: string[], polyIds: string[]) => void;
  addPolygon: (points: number[], closed: boolean, preset?: PolygonPreset) => FreePolygon | null;
  addFreeRectOrCircle: (
    kind: 'rect' | 'circle',
    cxMm: number,
    cyMm: number,
    widthMm: number,
    heightMm: number,
    preset?: PolygonPreset,
  ) => FreePolygon | null;
  updatePolygon: (polyId: string, patch: Partial<FreePolygon>, recordHistory?: boolean) => void;
  movePolygonBy: (polyId: string, dxMm: number, dyMm: number, recordHistory?: boolean) => void;
  movePolygonsBy: (polyIds: string[], dxMm: number, dyMm: number, recordHistory?: boolean) => void;
  movePolygonsToLayer: (polyIds: string[], targetLayerId: string) => void;
  updatePolygonVertex: (
    polyId: string,
    vertexIndex: number,
    xMm: number,
    yMm: number,
    recordHistory?: boolean,
  ) => void;
  insertPolygonVertex: (polyId: string, afterIndex: number, xMm: number, yMm: number) => void;
  removePolygonVertex: (polyId: string, vertexIndex: number) => void;
  flipPolygon: (polyId: string, axis: 'x' | 'y') => void;
  duplicatePolygon: (polyId: string) => void;
  duplicateSelectedPolygons: () => void;
  deletePolygon: (polyId: string) => void;
  deleteSelectedPolygons: () => void;
  mergeSelectedPolygons: () => boolean;

  // Speichern der Auswahl in die Bibliothek + Zerlegen in bearbeitbare Einzelformen
  openSaveLibraryModal: () => void;
  closeSaveLibraryModal: () => void;
  saveSelectionToLibrary: (
    name: string,
    category: string,
    replaceOnCanvas: boolean,
  ) => EquipmentTemplate | null;
  convertSelectionToPlanObject: (name?: string) => EquipmentTemplate | null;
  explodeItemToShapes: (itemId: string) => void;
  placeTemplateAsShapes: (templateId: string, xMm: number, yMm: number) => void;

  // View & settings
  toggleClearance: () => void;
  toggleSnap: () => void;
  togglePolygonAngleSnap: () => void;
  toggleLiveDragDistances: () => void;
  setGridSizeMm: (mm: number) => void;
  toggleGrid: () => void;
  setGridOpacity: (opacity: number) => void;
  setGridLineStepMm: (mm: number) => void;
  setDisplayUnit: (unit: DisplayUnit) => void;

  // Export modal & crop area
  openExportModal: () => void;
  closeExportModal: () => void;
  startExportCropSelection: () => void;
  setExportCropRect: (rect: CropRectMm | null) => void;

  // Helper
  resolveTemplate: (templateId: string) => EquipmentTemplate | undefined;
}

export type StoreSet = StoreApi<LayoutState>["setState"];
export type StoreGet = StoreApi<LayoutState>["getState"];

export interface StoreHelpers {
  pushSafetySnapshot: (label?: string) => void;
  commitProject: (
    updater: (prev: Project) => Project,
    recordHistory?: boolean,
    changeWeight?: number,
  ) => void;
  bringElementsToFront: (targets: {
    itemIds?: readonly string[];
    polyIds?: readonly string[];
    annotationId?: string | null;
    dimensionId?: string | null;
    photoId?: string | null;
  }) => void;
  cloneItemsAndGroups: (
    sourceItems: PlacedItem[],
    sourceGroups: WorkstationGroup[],
    targetLayerId: string | null,
    offsetX: number,
    offsetY: number,
  ) => { newItems: PlacedItem[]; newGroups: WorkstationGroup[] };
  ensureUnlockedTargetLayer: (layerId: string | null) => string | null;
  replaceSelectionWithItem: (
    tpl: EquipmentTemplate,
    worldParts: ReturnType<typeof convertFreeShapeToShapePart>[],
    selPolys: FreePolygon[],
    selItems: PlacedItem[],
  ) => void;
}
