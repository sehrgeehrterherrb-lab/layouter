import { create } from 'zustand';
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
} from '../types/layout';
import type { DisplayUnit } from '../utils/units';
import { normalizeAngleDeg } from '../utils/units';
import {
  centerPartsOnBody,
  convertFreeShapeToShapePart,
  convertPlacedItemToWorldShapeParts,
  convertWorldShapePartToFreePolygon,
  getFreeShapeMetrics,
  getPartsBounds,
} from '../utils/geometry';
import {
  LEGACY_DEMO_TEMPLATE_IDS,
  STANDARD_TEMPLATES,
  STANDARD_TEMPLATE_IDS,
} from '../data/defaultTemplates';
import {
  loadLocalLibraryFromDb,
  loadProjectFromDb,
  loadTimeMachineFromDb,
  saveLocalLibraryToDb,
  saveProjectToDb,
  saveTimeMachineToDb,
} from '../utils/storage';
import {
  createTimeMachineSnapshot,
  hydrateSnapshotForPreview,
  pruneTimeMachineSnapshots,
  shouldCreateAutoSnapshot,
  upsertSaveSnapshot,
} from '../utils/timeMachine';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  bringIdsToFrontInList,
  createDefaultLayerTree,
  findDefaultActiveLayerId,
  findStandardLayerInSameVariant,
  getSpecialLayerGuardInfo,
  getSubtreeLayerIds,
  isLayerEffectivelyLocked,
  isLayerEffectivelyVisible,
  isVariantNode,
  normalizeLayerTree,
  syncExclusiveLayerLocks,
} from '../utils/layerTree';
import { smoothZoneCellsToPolygons } from '../utils/zoneSmoothing';
import { unionFreeShapes } from '../utils/polygonUnion';
import { showToast } from './useToastStore';

const MAX_HISTORY = 50;

const ZONE_PALETTE = [
  '#38bdf8', // Himmelblau
  '#34d399', // Smaragd
  '#fbbf24', // Bernstein
  '#f472b6', // Rosa
  '#a78bfa', // Violett
  '#fb923c', // Orange
  '#2dd4bf', // Türkis
  '#f87171', // Koralle
];

export function createEmptyProject(name = 'Neuer Stellplan'): Project {
  return {
    fileType: 'layouter-project',
    version: '2.1.0',
    meta: {
      name,
      updatedAt: new Date().toISOString(),
    },
    floorPlan: {
      mode: 'none',
      opacity: 0.85,
      locked: true,
      offsetX: 0,
      offsetY: 0,
    },
    layers: createDefaultLayerTree(),
    embeddedTemplates: {},
    items: [],
    workstations: [],
    zones: {
      cellSizeMm: 200,
      opacity: 0.38,
      visible: true,
      definitions: [],
    },
    dimensions: [],
    annotations: [],
    polygons: [],
    photos: [],
    photoAssets: {},
  };
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

let saveProjectTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleProjectSave(project: Project) {
  if (saveProjectTimer) clearTimeout(saveProjectTimer);
  saveProjectTimer = setTimeout(() => {
    void saveProjectToDb(project);
  }, 350);
}

let saveTimeMachineTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleTimeMachineSave(snapshots: TimeMachineSnapshot[]) {
  if (saveTimeMachineTimer) clearTimeout(saveTimeMachineTimer);
  saveTimeMachineTimer = setTimeout(() => {
    void saveTimeMachineToDb(snapshots);
  }, 500);
}

interface ClipboardData {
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

interface LayoutState {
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

function normalizeZones(
  rawZones: Project['zones'] | undefined,
  layers: Layer[],
  fallbackLayerId: string,
): Project['zones'] {
  const validLayerIds = new Set(layers.map((l) => l.id));
  const preferredZoneLayerId =
    layers.find((l) => l.type === 'zones')?.id ?? fallbackLayerId;

  // Legacy-Zellen ("gx,gy" -> zoneId) pro Zone sammeln
  const legacyCellsByZone = new Map<string, string[]>();
  if (rawZones?.cells) {
    for (const [cellKey, zId] of Object.entries(rawZones.cells)) {
      const arr = legacyCellsByZone.get(zId) ?? [];
      arr.push(cellKey);
      legacyCellsByZone.set(zId, arr);
    }
  }

  const definitions: ZoneDef[] = (rawZones?.definitions ?? []).map((z) => {
    const existingCells = Array.isArray(z.cells)
      ? z.cells
      : legacyCellsByZone.get(z.id) ?? [];
    return {
      ...z,
      layerId: z.layerId && validLayerIds.has(z.layerId) ? z.layerId : preferredZoneLayerId,
      cells: existingCells,
      smoothLevel: z.smoothLevel ?? 0,
      smoothStyle: z.smoothStyle ?? 'architectural',
    };
  });

  return {
    cellSizeMm: rawZones?.cellSizeMm ?? 200,
    opacity: rawZones?.opacity ?? 0.38,
    visible: rawZones?.visible ?? true,
    definitions,
  };
}

/**
 * Klont ein Projekt für den Undo/Redo-Verlauf ohne den ggf. mehrere MB großen
 * Base64-String des Grundrissbildes (imageDataUrl) jedes Mal im Speicher zu duplizieren.
 * JS-Strings sind unveränderlich – die Referenz wird sicher zwischen Snapshots geteilt.
 */
function cloneProjectForHistory(project: Project): Project {
  const imgUrl = project.floorPlan.imageDataUrl;
  const photoAssets = project.photoAssets;
  if (!imgUrl && !photoAssets) return structuredClone(project);
  const withoutBinaries: Project = {
    ...project,
    floorPlan: { ...project.floorPlan, imageDataUrl: undefined },
    photoAssets: undefined,
  };
  const cloned = structuredClone(withoutBinaries);
  if (imgUrl) cloned.floorPlan.imageDataUrl = imgUrl;
  if (photoAssets) cloned.photoAssets = { ...photoAssets };
  return cloned;
}

export const useLayoutStore = create<LayoutState>((set, get) => {
  const pushSafetySnapshot = (label?: string) => {
    const state = get();
    if (state.timeMachinePreviewId !== null) return;
    const nowMs = Date.now();
    const last = state.timeMachineSnapshots[state.timeMachineSnapshots.length - 1];
    const snap = createTimeMachineSnapshot(state.project, {
      pinned: false,
      label,
      previousProject: last?.project ?? null,
      nowMs,
    });
    const nextSnaps = pruneTimeMachineSnapshots([...state.timeMachineSnapshots, snap], nowMs);
    scheduleTimeMachineSave(nextSnaps);
    set({
      timeMachineSnapshots: nextSnaps,
      timeMachineChangeScore: 0,
      timeMachineLastAutoAt: nowMs,
    });
  };

  const commitProject = (
    updater: (prev: Project) => Project,
    recordHistory = true,
    changeWeight = 1,
  ) => {
    const currentState = get();
    if (currentState.timeMachinePreviewId !== null) {
      showToast(
        'Zeitreise-Vorschau ist schreibgeschützt',
        'info',
        'Objekte können mit Strg+C kopiert werden. Zum Bearbeiten zuerst zu „Aktuell“ zurückkehren.',
      );
      return;
    }

    set((state) => {
      const next = updater(state.project);
      if (next === state.project && !recordHistory) {
        return state;
      }
      const stamped: Project = {
        ...next,
        meta: {
          ...next.meta,
          updatedAt: new Date().toISOString(),
        },
      };
      scheduleProjectSave(stamped);

      if (!recordHistory) {
        return { project: stamped };
      }

      const nextPast = [...state.past, cloneProjectForHistory(state.project)].slice(-MAX_HISTORY);
      const nextScore = state.timeMachineChangeScore + Math.max(1, changeWeight);
      const nowMs = Date.now();

      if (
        shouldCreateAutoSnapshot({
          changeScore: nextScore,
          elapsedMs: nowMs - state.timeMachineLastAutoAt,
        })
      ) {
        const lastSnap = state.timeMachineSnapshots[state.timeMachineSnapshots.length - 1];
        const autoSnap = createTimeMachineSnapshot(stamped, {
          pinned: false,
          previousProject: lastSnap?.project ?? null,
          nowMs,
        });
        const nextSnaps = pruneTimeMachineSnapshots(
          [...state.timeMachineSnapshots, autoSnap],
          nowMs,
        );
        scheduleTimeMachineSave(nextSnaps);
        return {
          project: stamped,
          past: nextPast,
          future: [],
          timeMachineSnapshots: nextSnaps,
          timeMachineChangeScore: 0,
          timeMachineLastAutoAt: nowMs,
        };
      }

      return {
        project: stamped,
        past: nextPast,
        future: [],
        timeMachineChangeScore: nextScore,
      };
    });
  };

  /**
   * Holt selektierte Elemente innerhalb ihrer Ebene dauerhaft nach ganz oben
   * (ohne Undo-Verlauf zuzumüllen), damit aktive/angeklickte Elemente immer
   * über andere Objekte derselben Ebene drübergezogen werden können.
   */
  const bringElementsToFront = (targets: {
    itemIds?: readonly string[];
    polyIds?: readonly string[];
    annotationId?: string | null;
    dimensionId?: string | null;
    photoId?: string | null;
  }) => {
    if (get().timeMachinePreviewId !== null) return;
    commitProject((prev) => {
      const nextItems = targets.itemIds?.length
        ? bringIdsToFrontInList(prev.items, targets.itemIds)
        : prev.items;
      const nextPolygons = targets.polyIds?.length
        ? bringIdsToFrontInList(prev.polygons ?? [], targets.polyIds)
        : prev.polygons;
      const nextAnnotations = targets.annotationId
        ? bringIdsToFrontInList(prev.annotations ?? [], [targets.annotationId])
        : prev.annotations;
      const nextDimensions = targets.dimensionId
        ? bringIdsToFrontInList(prev.dimensions, [targets.dimensionId])
        : prev.dimensions;
      const nextPhotos = targets.photoId
        ? bringIdsToFrontInList(prev.photos ?? [], [targets.photoId])
        : prev.photos;

      if (
        nextItems === prev.items &&
        nextPolygons === prev.polygons &&
        nextAnnotations === prev.annotations &&
        nextDimensions === prev.dimensions &&
        nextPhotos === prev.photos
      ) {
        return prev;
      }

      return {
        ...prev,
        items: nextItems,
        polygons: nextPolygons,
        annotations: nextAnnotations,
        dimensions: nextDimensions,
        photos: nextPhotos,
      };
    }, false);
  };

  /**
   * Hilfsfunktion: Klont eine Menge von Items + zugehörigen Arbeitsplätzen
   * auf eine Ziel-Ebene mit optionalem Versatz.
   */
  const cloneItemsAndGroups = (
    sourceItems: PlacedItem[],
    sourceGroups: WorkstationGroup[],
    targetLayerId: string | null,
    offsetX: number,
    offsetY: number,
  ): { newItems: PlacedItem[]; newGroups: WorkstationGroup[] } => {
    const itemIdMap = new Map<string, string>();
    const groupIdMap = new Map<string, string>();

    const sourceItemSet = new Set(sourceItems.map((i) => i.id));
    const relevantGroups = sourceGroups.filter(
      (g) => g.itemIds.length > 0 && g.itemIds.every((id) => sourceItemSet.has(id)),
    );

    for (const g of relevantGroups) {
      groupIdMap.set(g.id, makeId('ap'));
    }

    const newItems: PlacedItem[] = sourceItems.map((it) => {
      const newId = makeId('item');
      itemIdMap.set(it.id, newId);
      const mappedGroupId = it.groupId ? groupIdMap.get(it.groupId) : undefined;
      return {
        ...it,
        id: newId,
        layerId: targetLayerId ?? it.layerId,
        x: Math.round(it.x + offsetX),
        y: Math.round(it.y + offsetY),
        groupId: mappedGroupId,
      };
    });

    const newGroups: WorkstationGroup[] = relevantGroups.map((g) => ({
      ...g,
      id: groupIdMap.get(g.id)!,
      name: `${g.name} (Kopie)`,
      layerId: targetLayerId ?? g.layerId,
      itemIds: g.itemIds.map((oldId) => itemIdMap.get(oldId)!).filter(Boolean),
      labelOffset: { ...g.labelOffset },
    }));

    return { newItems, newGroups };
  };

  const ensureUnlockedTargetLayer = (layerId: string | null): string | null => {
    if (!layerId) {
      showToast(
        'Keine Ebene auf Grün geschaltet',
        'error',
        'Bitte zuerst im Ebenen-Panel die Ampel der gewünschten Ebene auf Grün stellen.',
      );
      return null;
    }
    const { project } = get();
    const layer = project.layers.find((l) => l.id === layerId);
    if (!layer || isVariantNode(layer)) {
      showToast(
        'Keine Arbeitsebene aktiv',
        'error',
        'Bitte eine Arbeitsebene über die Ampel auf Grün schalten.',
      );
      return null;
    }
    if (isLayerEffectivelyLocked(layer.id, project.layers)) {
      showToast(
        `Ebene „${layer.name}“ ist auf Rot (gesperrt)`,
        'error',
        'Bitte zuerst die Ampel auf Grün schalten.',
      );
      return null;
    }
    return layer.id;
  };

  const replaceSelectionWithItem = (
    tpl: EquipmentTemplate,
    worldParts: ReturnType<typeof convertFreeShapeToShapePart>[],
    selPolys: FreePolygon[],
    selItems: PlacedItem[],
  ) => {
    const bodyParts = worldParts.filter((p) => p.role === 'body');
    const refBounds = getPartsBounds(bodyParts.length > 0 ? bodyParts : worldParts);
    const targetLayerId =
      selPolys[0]?.layerId ??
      selItems[0]?.layerId ??
      get().activeLayerId ??
      findDefaultActiveLayerId(get().project.layers);
    const removePolyIds = new Set(selPolys.map((p) => p.id));
    const removeItemIds = new Set(selItems.map((i) => i.id));
    const newItem: PlacedItem = {
      id: makeId('item'),
      templateId: tpl.id,
      layerId: targetLayerId,
      x: Math.round(refBounds.centerX),
      y: Math.round(refBounds.centerY),
      rotation: 0,
    };

    commitProject((prev) => ({
      ...prev,
      embeddedTemplates: {
        ...prev.embeddedTemplates,
        [tpl.id]: structuredClone(tpl),
      },
      polygons: (prev.polygons ?? []).filter((p) => !removePolyIds.has(p.id)),
      items: [...prev.items.filter((i) => !removeItemIds.has(i.id)), newItem],
      workstations: prev.workstations
        .map((ws) => ({
          ...ws,
          itemIds: ws.itemIds.filter((id) => !removeItemIds.has(id)),
        }))
        .filter((ws) => ws.itemIds.length >= 2),
    }));

    set({
      selectedItemIds: [newItem.id],
      selectedPolygonIds: [],
      activeTool: 'select',
    });
  };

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
    polygonPreset: 'shape',
    dimensionColor: '#0369a1',
    editingGroupId: null,
    clipboard: null,

    activeTool: 'select',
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
    displayUnit: 'cm',

    saveLibraryModalOpen: false,
    exportModalOpen: false,
    exportCropRect: null,

    initFromStorage: async () => {
      const [savedProject, savedLocalRaw] = await Promise.all([
        loadProjectFromDb(),
        loadLocalLibraryFromDb(),
      ]);

      // Lokale Vorlagen ("Eigene") sauber von zentralen Standard- & Demo-IDs trennen
      const localOnly: EquipmentTemplate[] = (savedLocalRaw ?? [])
        .filter(
          (t) =>
            t &&
            t.id &&
            !LEGACY_DEMO_TEMPLATE_IDS.has(t.id) &&
            !STANDARD_TEMPLATE_IDS.has(t.id),
        )
        .map((t) => ({ ...t, scope: 'local' as const }));

      const resolvedLibrary = [...STANDARD_TEMPLATES, ...localOnly];

      const rawProject = savedProject ?? createEmptyProject();
      const rawNormalizedLayers = normalizeLayerTree(rawProject.layers);
      const validLayerIds = new Set(rawNormalizedLayers.map((l) => l.id));
      const fallbackLayerId = findDefaultActiveLayerId(rawNormalizedLayers);
      const normalizedLayers = syncExclusiveLayerLocks(rawNormalizedLayers, fallbackLayerId);

      const normalizedProject: Project = {
        ...createEmptyProject(rawProject.meta?.name),
        ...rawProject,
        floorPlan: {
          ...createEmptyProject().floorPlan,
          ...(rawProject.floorPlan ?? {}),
          locked: fallbackLayerId !== ROOT_FLOORPLAN_LAYER_ID,
        },
        layers: normalizedLayers,
        items: (rawProject.items ?? []).map((it) => ({
          ...it,
          layerId: validLayerIds.has(it.layerId) ? it.layerId : fallbackLayerId,
        })),
        workstations: (rawProject.workstations ?? []).map((ws) => ({
          ...ws,
          layerId: validLayerIds.has(ws.layerId) ? ws.layerId : fallbackLayerId,
        })),
        dimensions: (rawProject.dimensions ?? []).map((d) => ({
          ...d,
          layerId: validLayerIds.has(d.layerId) ? d.layerId : fallbackLayerId,
        })),
        annotations: (rawProject.annotations ?? []).map((a) => ({
          ...a,
          layerId: validLayerIds.has(a.layerId) ? a.layerId : fallbackLayerId,
        })),
        polygons: (rawProject.polygons ?? []).map((p) => ({
          ...p,
          layerId: validLayerIds.has(p.layerId) ? p.layerId : fallbackLayerId,
        })),
        photos: (rawProject.photos ?? []).map((ph) => ({
          ...ph,
          layerId: validLayerIds.has(ph.layerId) ? ph.layerId : fallbackLayerId,
        })),
        photoAssets: rawProject.photoAssets ? { ...rawProject.photoAssets } : {},
        zones: normalizeZones(rawProject.zones, normalizedLayers, fallbackLayerId),
      };

      const savedSnapshots = await loadTimeMachineFromDb();

      set({
        project: normalizedProject,
        library: resolvedLibrary,
        activeLayerId: fallbackLayerId,
        activeZoneId: normalizedProject.zones.definitions[0]?.id ?? null,
        past: [],
        future: [],
        timeMachineSnapshots: savedSnapshots,
        timeMachineOpen: false,
        timeMachinePreviewId: null,
        timeMachinePreviewProject: null,
        timeMachineChangeScore: 0,
        timeMachineLastAutoAt: Date.now(),
        hydrated: true,
      });
    },

    pushHistorySnapshot: () => {
      set((state) => ({
        past: [...state.past, cloneProjectForHistory(state.project)].slice(-MAX_HISTORY),
        future: [],
      }));
    },

    undo: () => {
      const { past, project, future, timeMachinePreviewId } = get();
      if (timeMachinePreviewId !== null || past.length === 0) return;
      const previous = past[past.length - 1];
      const nextPast = past.slice(0, -1);
      scheduleProjectSave(previous);
      set({
        project: previous,
        past: nextPast,
        future: [cloneProjectForHistory(project), ...future].slice(0, MAX_HISTORY),
        selectedItemIds: [],
        selectedPhotoId: null,
        editingGroupId: null,
        activeLayerId: previous.layers.some((l) => l.id === get().activeLayerId)
          ? get().activeLayerId
          : findDefaultActiveLayerId(previous.layers),
      });
    },

    redo: () => {
      const { past, project, future, timeMachinePreviewId } = get();
      if (timeMachinePreviewId !== null || future.length === 0) return;
      const next = future[0];
      const nextFuture = future.slice(1);
      scheduleProjectSave(next);
      set({
        project: next,
        past: [...past, cloneProjectForHistory(project)].slice(-MAX_HISTORY),
        future: nextFuture,
        selectedItemIds: [],
        selectedPhotoId: null,
        editingGroupId: null,
        activeLayerId: next.layers.some((l) => l.id === get().activeLayerId)
          ? get().activeLayerId
          : findDefaultActiveLayerId(next.layers),
      });
    },

    setProjectMeta: (patch) => {
      commitProject((prev) => ({
        ...prev,
        meta: { ...prev.meta, ...patch },
      }), false);
    },

    newProject: () => {
      const fresh = createEmptyProject();
      scheduleProjectSave(fresh);
      scheduleTimeMachineSave([]);
      set({
        project: fresh,
        past: [],
        future: [],
        timeMachineSnapshots: [],
        timeMachineOpen: false,
        timeMachinePreviewId: null,
        timeMachinePreviewProject: null,
        timeMachineChangeScore: 0,
        timeMachineLastAutoAt: Date.now(),
        activeLayerId: findDefaultActiveLayerId(fresh.layers),
        activeZoneId: null,
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        selectedPhotoId: null,
        selectedPolygonIds: [],
        editingGroupId: null,
        activeTool: 'select',
        calibrationPoints: [],
      });
    },

    loadProject: (incoming, incomingSnapshots) => {
      const rawLayers = normalizeLayerTree(incoming.layers);
      const validLayerIds = new Set(rawLayers.map((l) => l.id));
      const fallbackLayerId = findDefaultActiveLayerId(rawLayers);
      const layers = syncExclusiveLayerLocks(rawLayers, fallbackLayerId);

      const normalized: Project = {
        ...createEmptyProject(incoming.meta?.name ?? 'Importiertes Projekt'),
        ...incoming,
        layers,
        floorPlan: {
          ...createEmptyProject().floorPlan,
          ...(incoming.floorPlan ?? {}),
          locked: fallbackLayerId !== ROOT_FLOORPLAN_LAYER_ID,
        },
        embeddedTemplates: incoming.embeddedTemplates ?? {},
        items: (incoming.items ?? []).map((it) => ({
          ...it,
          layerId: validLayerIds.has(it.layerId) ? it.layerId : fallbackLayerId,
        })),
        workstations: (incoming.workstations ?? []).map((ws) => ({
          ...ws,
          layerId: validLayerIds.has(ws.layerId) ? ws.layerId : fallbackLayerId,
        })),
        dimensions: (incoming.dimensions ?? []).map((d) => ({
          ...d,
          layerId: validLayerIds.has(d.layerId) ? d.layerId : fallbackLayerId,
        })),
        annotations: (incoming.annotations ?? []).map((a) => ({
          ...a,
          layerId: validLayerIds.has(a.layerId) ? a.layerId : fallbackLayerId,
        })),
        polygons: (incoming.polygons ?? []).map((p) => ({
          ...p,
          layerId: validLayerIds.has(p.layerId) ? p.layerId : fallbackLayerId,
        })),
        photos: (incoming.photos ?? []).map((ph) => ({
          ...ph,
          layerId: validLayerIds.has(ph.layerId) ? ph.layerId : fallbackLayerId,
        })),
        photoAssets: incoming.photoAssets ? { ...incoming.photoAssets } : {},
        zones: normalizeZones(incoming.zones, layers, fallbackLayerId),
      };
      const snapshots = Array.isArray(incomingSnapshots) ? incomingSnapshots : [];
      scheduleProjectSave(normalized);
      scheduleTimeMachineSave(snapshots);
      set({
        project: normalized,
        past: [],
        future: [],
        timeMachineSnapshots: snapshots,
        timeMachineOpen: false,
        timeMachinePreviewId: null,
        timeMachinePreviewProject: null,
        timeMachineChangeScore: 0,
        timeMachineLastAutoAt: Date.now(),
        activeLayerId: fallbackLayerId,
        activeZoneId: normalized.zones.definitions[0]?.id ?? null,
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        selectedPhotoId: null,
        selectedPolygonIds: [],
        editingGroupId: null,
        activeTool: 'select',
        calibrationPoints: [],
      });
    },

    // --- Zeitreise (Time Machine) ---
    toggleTimeMachine: (open) => {
      const state = get();
      const nextOpen = open !== undefined ? open : !state.timeMachineOpen;
      if (!nextOpen) {
        set({
          timeMachineOpen: false,
          timeMachinePreviewId: null,
          timeMachinePreviewProject: null,
          selectedItemIds: [],
          selectedDimensionId: null,
          selectedAnnotationId: null,
          selectedPhotoId: null,
          selectedPolygonIds: [],
          editingGroupId: null,
        });
      } else {
        set({
          timeMachineOpen: true,
          activeTool: 'select',
        });
      }
    },

    setTimeMachinePreview: (snapshotId) => {
      const state = get();
      if (!snapshotId) {
        set({
          timeMachinePreviewId: null,
          timeMachinePreviewProject: null,
          selectedItemIds: [],
          selectedDimensionId: null,
          selectedAnnotationId: null,
          selectedPhotoId: null,
          selectedPolygonIds: [],
          editingGroupId: null,
        });
        return;
      }
      const snap = state.timeMachineSnapshots.find((s) => s.id === snapshotId);
      if (!snap) return;
      const hydrated = hydrateSnapshotForPreview(snap, state.project);
      set({
        timeMachinePreviewId: snap.id,
        timeMachinePreviewProject: hydrated,
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        selectedPhotoId: null,
        selectedPolygonIds: [],
        editingGroupId: null,
        activeTool: 'select',
      });
    },

    createMilestone: (label) => {
      const state = get();
      const nowMs = Date.now();
      const last = state.timeMachineSnapshots[state.timeMachineSnapshots.length - 1];
      const snap = createTimeMachineSnapshot(state.project, {
        pinned: true,
        label: label?.trim() || 'Meilenstein',
        previousProject: last?.project ?? null,
        nowMs,
      });
      const nextSnaps = pruneTimeMachineSnapshots([...state.timeMachineSnapshots, snap], nowMs);
      scheduleTimeMachineSave(nextSnaps);
      set({
        timeMachineSnapshots: nextSnaps,
        timeMachineChangeScore: 0,
        timeMachineLastAutoAt: nowMs,
      });
      return snap;
    },

    toggleSnapshotPin: (snapshotId) => {
      set((state) => {
        const nextSnaps = state.timeMachineSnapshots.map((s) =>
          s.id === snapshotId ? { ...s, pinned: !s.pinned } : s,
        );
        scheduleTimeMachineSave(nextSnaps);
        return { timeMachineSnapshots: nextSnaps };
      });
    },

    renameSnapshot: (snapshotId, label) => {
      set((state) => {
        const nextSnaps = state.timeMachineSnapshots.map((s) =>
          s.id === snapshotId ? { ...s, label: label.trim() || undefined } : s,
        );
        scheduleTimeMachineSave(nextSnaps);
        return { timeMachineSnapshots: nextSnaps };
      });
    },

    deleteSnapshot: (snapshotId) => {
      const state = get();
      const nextSnaps = state.timeMachineSnapshots.filter((s) => s.id !== snapshotId);
      scheduleTimeMachineSave(nextSnaps);
      const wasPreviewed = state.timeMachinePreviewId === snapshotId;
      set({
        timeMachineSnapshots: nextSnaps,
        ...(wasPreviewed
          ? {
              timeMachinePreviewId: null,
              timeMachinePreviewProject: null,
              selectedItemIds: [],
              selectedPhotoId: null,
            }
          : {}),
      });
    },

    restoreSnapshot: (snapshotId) => {
      const state = get();
      const snap = state.timeMachineSnapshots.find((s) => s.id === snapshotId);
      if (!snap) return;

      // Sicherheits-Stand vom aktuellen Zustand sichern, damit nichts verloren geht
      const nowMs = Date.now();
      const last = state.timeMachineSnapshots[state.timeMachineSnapshots.length - 1];
      const safetySnap = createTimeMachineSnapshot(state.project, {
        pinned: false,
        label: 'Vor Wiederherstellung',
        previousProject: last?.project ?? null,
        nowMs,
      });
      const nextSnaps = pruneTimeMachineSnapshots(
        [...state.timeMachineSnapshots, safetySnap],
        nowMs,
      );

      const restoredRaw = hydrateSnapshotForPreview(snap, state.project);
      const rawLayers = normalizeLayerTree(restoredRaw.layers);
      const fallbackLayerId = findDefaultActiveLayerId(rawLayers);
      const normalizedLayers = syncExclusiveLayerLocks(rawLayers, fallbackLayerId);
      const restored: Project = {
        ...restoredRaw,
        layers: normalizedLayers,
        floorPlan: {
          ...restoredRaw.floorPlan,
          locked: fallbackLayerId !== ROOT_FLOORPLAN_LAYER_ID,
        },
        meta: {
          ...restoredRaw.meta,
          updatedAt: new Date(nowMs).toISOString(),
        },
      };

      scheduleProjectSave(restored);
      scheduleTimeMachineSave(nextSnaps);
      set({
        project: restored,
        past: [...state.past, cloneProjectForHistory(state.project)].slice(-MAX_HISTORY),
        future: [],
        timeMachineSnapshots: nextSnaps,
        timeMachinePreviewId: null,
        timeMachinePreviewProject: null,
        timeMachineChangeScore: 0,
        timeMachineLastAutoAt: nowMs,
        activeLayerId: fallbackLayerId,
        activeZoneId: restored.zones.definitions[0]?.id ?? null,
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        selectedPhotoId: null,
        selectedPolygonIds: [],
        editingGroupId: null,
      });
    },

    recordSaveSnapshot: () => {
      const state = get();
      const nowMs = Date.now();
      const nextSnaps = upsertSaveSnapshot(
        state.timeMachineSnapshots,
        state.project,
        state.timeMachineChangeScore,
        nowMs,
      );
      if (nextSnaps !== state.timeMachineSnapshots) {
        scheduleTimeMachineSave(nextSnaps);
        set({
          timeMachineSnapshots: nextSnaps,
          timeMachineChangeScore: 0,
          timeMachineLastAutoAt: nowMs,
        });
      }
      return nextSnaps;
    },

    tickTimeMachineAutoCheck: () => {
      const state = get();
      if (state.timeMachinePreviewId !== null) return;
      const nowMs = Date.now();
      if (
        !shouldCreateAutoSnapshot({
          changeScore: state.timeMachineChangeScore,
          elapsedMs: nowMs - state.timeMachineLastAutoAt,
        })
      ) {
        return;
      }
      const last = state.timeMachineSnapshots[state.timeMachineSnapshots.length - 1];
      const snap = createTimeMachineSnapshot(state.project, {
        pinned: false,
        previousProject: last?.project ?? null,
        nowMs,
      });
      const nextSnaps = pruneTimeMachineSnapshots([...state.timeMachineSnapshots, snap], nowMs);
      scheduleTimeMachineSave(nextSnaps);
      set({
        timeMachineSnapshots: nextSnaps,
        timeMachineChangeScore: 0,
        timeMachineLastAutoAt: nowMs,
      });
    },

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

    // --- Baumartiges Ebenen-System (Ampel-Logik: genau eine grüne Ebene oder alle Rot) ---
    setActiveLayer: (layerId) => {
      const state = get();
      if (layerId === null) {
        commitProject(
          (prev) => ({
            ...prev,
            floorPlan: { ...prev.floorPlan, locked: true },
            layers: syncExclusiveLayerLocks(prev.layers, null),
          }),
          false,
        );
        set({
          activeLayerId: null,
          editingGroupId: null,
          selectedItemIds: [],
          selectedPolygonIds: [],
          selectedDimensionId: null,
          selectedAnnotationId: null,
        });
        return;
      }

      const target = state.project.layers.find((l) => l.id === layerId);
      if (!target || isVariantNode(target)) return;

      // Beim Grün-Schalten sicherstellen, dass Ebene (und ggf. Eltern-Variante) sichtbar ist
      const ancestorIdsToShow = new Set<string>([layerId]);
      const layerMap = new Map(state.project.layers.map((l) => [l.id, l]));
      let curr: Layer | undefined = target;
      while (curr && curr.parentId) {
        const parent = layerMap.get(curr.parentId);
        if (!parent || parent.type === 'floorplan') break;
        ancestorIdsToShow.add(parent.id);
        curr = parent;
      }

      commitProject(
        (prev) => {
          const withVisible = prev.layers.map((l) =>
            ancestorIdsToShow.has(l.id) && !l.visible ? { ...l, visible: true } : l,
          );
          return {
            ...prev,
            floorPlan: {
              ...prev.floorPlan,
              locked: layerId !== ROOT_FLOORPLAN_LAYER_ID,
            },
            layers: syncExclusiveLayerLocks(withVisible, layerId),
          };
        },
        false,
      );

      // Selektionen bereinigen, die nicht mehr auf der grünen Ebene liegen
      const { project, selectedItemIds, selectedPolygonIds, selectedDimensionId, selectedAnnotationId } =
        get();
      const nextItems = selectedItemIds.filter((id) => {
        const it = project.items.find((x) => x.id === id);
        return it ? it.layerId === layerId : false;
      });
      const nextPolys = selectedPolygonIds.filter((id) => {
        const p = (project.polygons ?? []).find((x) => x.id === id);
        return p ? p.layerId === layerId : false;
      });
      const selDim = selectedDimensionId
        ? project.dimensions.find((d) => d.id === selectedDimensionId)
        : null;
      const selAnn = selectedAnnotationId
        ? (project.annotations ?? []).find((a) => a.id === selectedAnnotationId)
        : null;

      set({
        activeLayerId: layerId,
        editingGroupId: null,
        selectedItemIds: nextItems,
        selectedPolygonIds: nextPolys,
        selectedDimensionId: selDim && selDim.layerId === layerId ? selectedDimensionId : null,
        selectedAnnotationId: selAnn && selAnn.layerId === layerId ? selectedAnnotationId : null,
      });
    },

    toggleLayerAmpel: (layerId) => {
      const state = get();
      const target = state.project.layers.find((l) => l.id === layerId);
      if (!target || isVariantNode(target)) return;
      if (state.activeLayerId === layerId) {
        state.setActiveLayer(null);
      } else {
        state.setActiveLayer(layerId);
      }
    },

    requestStandardLayerAction: (expectedType, actionLabel, proceed) => {
      const state = get();
      if (!state.activeLayerId) {
        showToast(
          'Keine Ebene auf Grün geschaltet',
          'error',
          'Bitte zuerst im Ebenen-Panel die Ampel einer Ebene auf Grün stellen.',
        );
        return;
      }

      const activeLayer = state.project.layers.find((l) => l.id === state.activeLayerId);
      if (!activeLayer || isVariantNode(activeLayer)) {
        showToast(
          'Keine Arbeitsebene aktiv',
          'error',
          'Bitte eine Arbeitsebene über die Ampel auf Grün schalten.',
        );
        return;
      }

      const match = findStandardLayerInSameVariant(
        state.project.layers,
        state.activeLayerId,
        expectedType,
      );
      if (!match) {
        proceed(state.activeLayerId);
        return;
      }

      const currentActiveId = state.activeLayerId;
      set({
        pendingStandardLayerPrompt: {
          mode: 'suggest-standard',
          actionLabel,
          variantName: match.variant.name,
          standardLayerId: match.standardLayer.id,
          standardLayerName: match.standardLayer.name,
          currentLayerName: activeLayer.name,
          onUseStandard: () => {
            set({ pendingStandardLayerPrompt: null });
            get().setActiveLayer(match.standardLayer.id);
            proceed(match.standardLayer.id);
          },
          onContinueHere: () => {
            set({ pendingStandardLayerPrompt: null });
            proceed(currentActiveId);
          },
        },
      });
    },

    requestObjectLayerAction: (proceed) => {
      const state = get();
      if (!state.activeLayerId) {
        showToast(
          'Keine Ebene auf Grün geschaltet',
          'error',
          'Bitte zuerst im Ebenen-Panel die Ampel einer Ebene auf Grün stellen.',
        );
        return;
      }

      const guard = getSpecialLayerGuardInfo(state.project.layers, state.activeLayerId);
      if (!guard) {
        proceed(state.activeLayerId);
        return;
      }

      const currentActiveId = state.activeLayerId;
      const suggested = guard.suggestedLayer;
      set({
        pendingStandardLayerPrompt: {
          mode: 'special-layer-guard',
          actionLabel: guard.purposeLabel,
          standardLayerId: suggested?.id,
          standardLayerName: suggested?.name,
          currentLayerName: guard.activeLayer.name,
          onUseStandard: suggested
            ? () => {
                set({ pendingStandardLayerPrompt: null });
                get().setActiveLayer(suggested.id);
                proceed(suggested.id);
              }
            : undefined,
          onContinueHere: () => {
            set({ pendingStandardLayerPrompt: null });
            proceed(currentActiveId);
          },
        },
      });
    },

    dismissStandardLayerPrompt: () => set({ pendingStandardLayerPrompt: null }),

    addLayer: (parentId, name) => {
      const siblings = get().project.layers.filter((l) => l.parentId === parentId);
      const isVariant = parentId === ROOT_FLOORPLAN_LAYER_ID;
      const defaultName =
        name?.trim() ||
        (isVariant ? `Variante ${siblings.length + 1}` : `Unterebene ${siblings.length + 1}`);

      const newLayer: Layer = {
        id: makeId('layer'),
        parentId,
        name: defaultName,
        type: isVariant ? 'variant' : 'custom',
        visible: true,
        locked: isVariant ? false : true,
        opacity: 1,
        order: siblings.length,
        collapsed: false,
      };

      commitProject((prev) => ({
        ...prev,
        layers: [
          ...prev.layers.map((l) => (l.id === parentId ? { ...l, collapsed: false } : l)),
          newLayer,
        ],
      }));
      // Neue Arbeitsebene direkt auf Grün schalten; Varianten-Knoten bleiben reine Ordner
      if (!isVariant) {
        get().setActiveLayer(newLayer.id);
      }
      return newLayer;
    },

    renameLayer: (layerId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      commitProject((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => (l.id === layerId ? { ...l, name: trimmed } : l)),
      }));
    },

    toggleLayerVisibility: (layerId) => {
      commitProject((prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === layerId ? { ...l, visible: !l.visible } : l,
        ),
      }));
      const { activeLayerId, project } = get();
      if (activeLayerId && !isLayerEffectivelyVisible(activeLayerId, project.layers)) {
        get().setActiveLayer(null);
      }
    },

    toggleLayerLock: (layerId) => {
      get().toggleLayerAmpel(layerId);
    },

    toggleLayerCollapsed: (layerId) => {
      commitProject(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.id === layerId ? { ...l, collapsed: !l.collapsed } : l,
          ),
        }),
        false,
      );
    },

    setLayerOpacity: (layerId, opacity) => {
      commitProject(
        (prev) => ({
          ...prev,
          floorPlan:
            layerId === ROOT_FLOORPLAN_LAYER_ID
              ? { ...prev.floorPlan, opacity }
              : prev.floorPlan,
          layers: prev.layers.map((l) => (l.id === layerId ? { ...l, opacity } : l)),
        }),
        false,
      );
    },

    moveLayerOrder: (layerId, direction) => {
      const state = get();
      const target = state.project.layers.find((l) => l.id === layerId);
      if (!target || target.type === 'floorplan') return;

      const siblings = state.project.layers
        .filter((l) => l.parentId === target.parentId)
        .sort((a, b) => a.order - b.order);

      const idx = siblings.findIndex((l) => l.id === layerId);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;

      const reordered = [...siblings];
      [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];

      const newOrderMap = new Map<string, number>();
      reordered.forEach((l, i) => newOrderMap.set(l.id, i));

      commitProject((prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          newOrderMap.has(l.id) ? { ...l, order: newOrderMap.get(l.id)! } : l,
        ),
      }));
    },

    duplicateLayerSubtree: (layerId) => {
      const state = get();
      const sourceRoot = state.project.layers.find((l) => l.id === layerId);
      if (!sourceRoot || sourceRoot.type === 'floorplan') return;

      const subtreeIds = getSubtreeLayerIds(layerId, state.project.layers);
      const subtreeSet = new Set(subtreeIds);
      const layerIdMap = new Map<string, string>();
      for (const oldId of subtreeIds) {
        layerIdMap.set(oldId, makeId('layer'));
      }

      const siblings = state.project.layers.filter((l) => l.parentId === sourceRoot.parentId);
      const isTopLevelVariant = sourceRoot.parentId === ROOT_FLOORPLAN_LAYER_ID;

      // Intelligenter Name: "Variante 1" -> "Variante 2" wenn passend, sonst "(Kopie)"
      let newRootName = `${sourceRoot.name} (Kopie)`;
      const variantMatch = /^Variante\s+(\d+)$/i.exec(sourceRoot.name.trim());
      if (variantMatch) {
        let num = siblings.length + 1;
        while (siblings.some((s) => s.name.toLowerCase() === `variante ${num}`)) {
          num++;
        }
        newRootName = `Variante ${num}`;
      }

      const clonedLayers: Layer[] = subtreeIds.map((oldId) => {
        const orig = state.project.layers.find((l) => l.id === oldId)!;
        const isRootOfClone = oldId === layerId;
        return {
          ...orig,
          id: layerIdMap.get(oldId)!,
          parentId: isRootOfClone ? orig.parentId : layerIdMap.get(orig.parentId!)!,
          name: isRootOfClone ? newRootName : orig.name,
          visible: isRootOfClone ? true : orig.visible,
          locked: false,
          order: isRootOfClone ? siblings.length : orig.order,
          collapsed: false,
        };
      });

      // Items, Arbeitsplätze, Maßlinien, Beschriftungen & Zonen im Teilbaum 1:1 klonen
      const sourceItems = state.project.items.filter((it) => subtreeSet.has(it.layerId));
      const sourceGroups = state.project.workstations.filter((ws) => subtreeSet.has(ws.layerId));
      const sourceDims = state.project.dimensions.filter((d) => subtreeSet.has(d.layerId));
      const sourceAnns = (state.project.annotations ?? []).filter((a) => subtreeSet.has(a.layerId));
      const sourcePolys = (state.project.polygons ?? []).filter((p) => subtreeSet.has(p.layerId));
      const sourceZones = state.project.zones.definitions.filter((z) => subtreeSet.has(z.layerId));

      const itemIdMap = new Map<string, string>();
      const groupIdMap = new Map<string, string>();
      for (const g of sourceGroups) {
        groupIdMap.set(g.id, makeId('ap'));
      }

      const clonedItems: PlacedItem[] = sourceItems.map((it) => {
        const newId = makeId('item');
        itemIdMap.set(it.id, newId);
        return {
          ...it,
          id: newId,
          layerId: layerIdMap.get(it.layerId)!,
          groupId: it.groupId ? groupIdMap.get(it.groupId) : undefined,
        };
      });

      const clonedGroups: WorkstationGroup[] = sourceGroups.map((g) => ({
        ...g,
        id: groupIdMap.get(g.id)!,
        layerId: layerIdMap.get(g.layerId)!,
        itemIds: g.itemIds.map((id) => itemIdMap.get(id)!).filter(Boolean),
        labelOffset: { ...g.labelOffset },
      }));

      const clonedDims: DimensionLine[] = sourceDims.map((d) => ({
        ...d,
        id: makeId('dim'),
        layerId: layerIdMap.get(d.layerId)!,
      }));

      const clonedAnns: Annotation[] = sourceAnns.map((a) => ({
        ...a,
        id: makeId('ann'),
        layerId: layerIdMap.get(a.layerId)!,
      }));

      const clonedPolys: FreePolygon[] = sourcePolys.map((p) => ({
        ...p,
        id: makeId('poly'),
        layerId: layerIdMap.get(p.layerId)!,
        points: [...p.points],
      }));

      const sourcePhotos = (state.project.photos ?? []).filter((ph) =>
        subtreeSet.has(ph.layerId),
      );
      const clonedPhotos: PlanPhoto[] = sourcePhotos.map((ph) => ({
        ...ph,
        id: makeId('photo'),
        layerId: layerIdMap.get(ph.layerId)!,
        crop: ph.crop ? { ...ph.crop } : undefined,
      }));

      const clonedZones: ZoneDef[] = sourceZones.map((z) => ({
        ...z,
        id: makeId('zone'),
        layerId: layerIdMap.get(z.layerId)!,
        cells: [...z.cells],
        smoothedPolygons: z.smoothedPolygons ? z.smoothedPolygons.map((p) => [...p]) : undefined,
        labelOffset: z.labelOffset ? { ...z.labelOffset } : undefined,
      }));

      commitProject((prev) => ({
        ...prev,
        layers: [
          ...prev.layers.map((l) =>
            isTopLevelVariant && l.id === layerId ? { ...l, visible: false } : l,
          ),
          ...clonedLayers,
        ],
        items: [...prev.items, ...clonedItems],
        workstations: [...prev.workstations, ...clonedGroups],
        dimensions: [...prev.dimensions, ...clonedDims],
        annotations: [...(prev.annotations ?? []), ...clonedAnns],
        polygons: [...(prev.polygons ?? []), ...clonedPolys],
        photos: [...(prev.photos ?? []), ...clonedPhotos],
        zones: {
          ...prev.zones,
          definitions: [...prev.zones.definitions, ...clonedZones],
        },
      }), true, 12);

      // Aktivieren: erste Arbeits-Ebene der neuen Kopie auf Grün schalten
      const firstWorkLayer = clonedLayers.find((l) => !isVariantNode(l));
      if (firstWorkLayer) {
        get().setActiveLayer(firstWorkLayer.id);
      } else {
        set({ selectedItemIds: [], editingGroupId: null });
      }
    },

    deleteLayerSubtree: (layerId) => {
      const state = get();
      const target = state.project.layers.find((l) => l.id === layerId);
      if (!target || target.type === 'floorplan') return;

      pushSafetySnapshot(`Vor Löschen: ${target.name}`);

      const subtreeIds = new Set(getSubtreeLayerIds(layerId, state.project.layers));
      const remainingLayers = state.project.layers.filter((l) => !subtreeIds.has(l.id));
      const hasWorkLayer = remainingLayers.some((l) => l.type !== 'floorplan');

      const finalLayers = hasWorkLayer
        ? remainingLayers
        : [
            ...remainingLayers,
            {
              id: makeId('layer'),
              parentId: ROOT_FLOORPLAN_LAYER_ID,
              name: 'Variante 1',
              type: 'variant' as const,
              visible: true,
              locked: false,
              opacity: 1,
              order: 0,
              collapsed: false,
            },
          ];

      commitProject((prev) => ({
        ...prev,
        layers: finalLayers,
        items: prev.items.filter((it) => !subtreeIds.has(it.layerId)),
        workstations: prev.workstations.filter((ws) => !subtreeIds.has(ws.layerId)),
        dimensions: prev.dimensions.filter((d) => !subtreeIds.has(d.layerId)),
        annotations: (prev.annotations ?? []).filter((a) => !subtreeIds.has(a.layerId)),
        polygons: (prev.polygons ?? []).filter((p) => !subtreeIds.has(p.layerId)),
        photos: (prev.photos ?? []).filter((ph) => !subtreeIds.has(ph.layerId)),
        zones: {
          ...prev.zones,
          definitions: prev.zones.definitions.filter((z) => !subtreeIds.has(z.layerId)),
        },
      }), true, 15);

      const nextActive =
        state.activeLayerId && !subtreeIds.has(state.activeLayerId)
          ? state.activeLayerId
          : null;
      get().setActiveLayer(nextActive);
    },

    // --- Bibliothek (Standard schreibgeschützt + Eigene lokal) ---
    addTemplateToLibrary: (data) => {
      const template: EquipmentTemplate = {
        id: makeId('tpl'),
        name: data.name.trim() || 'Unbenanntes Betriebsmittel',
        category: data.category.trim() || 'Allgemein',
        scope: 'local',
        parts: centerPartsOnBody(data.parts),
        createdAt: new Date().toISOString(),
      };
      set((state) => {
        const nextLib = [...state.library, template];
        const localOnly = nextLib.filter((t) => t.scope === 'local');
        void saveLocalLibraryToDb(localOnly);
        return { library: nextLib };
      });
      return template;
    },

    deleteTemplateFromLibrary: (templateId) => {
      // Zentrale Standard-Bibliothek ist schreibgeschützt
      if (STANDARD_TEMPLATE_IDS.has(templateId)) return;
      set((state) => {
        const nextLib = state.library.filter(
          (t) => t.id !== templateId || t.scope === 'global',
        );
        const localOnly = nextLib.filter((t) => t.scope === 'local');
        void saveLocalLibraryToDb(localOnly);
        return { library: nextLib };
      });
    },

    importLibraryTemplates: (incoming) => {
      const existingIds = new Set(get().library.map((t) => t.id));
      const validNew: EquipmentTemplate[] = [];
      for (const tpl of incoming) {
        if (!tpl || !tpl.id || !Array.isArray(tpl.parts)) continue;
        if (!existingIds.has(tpl.id) && !STANDARD_TEMPLATE_IDS.has(tpl.id)) {
          validNew.push({
            ...tpl,
            scope: 'local',
            parts: centerPartsOnBody(tpl.parts),
          });
          existingIds.add(tpl.id);
        }
      }
      if (validNew.length > 0) {
        set((state) => {
          const nextLib = [...state.library, ...validNew];
          const localOnly = nextLib.filter((t) => t.scope === 'local');
          void saveLocalLibraryToDb(localOnly);
          return { library: nextLib };
        });
      }
      return validNew.length;
    },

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

    // --- Copy / Paste & Duplizieren (inkl. kompletter Arbeitsplätze, Fotos & aus der Zeitreise!) ---
    copySelection: () => {
      const state = get();
      const sourceProject = state.timeMachinePreviewProject ?? state.project;

      if (state.selectedPhotoId) {
        const ph = (sourceProject.photos ?? []).find((p) => p.id === state.selectedPhotoId);
        if (ph) {
          const dataUrl =
            sourceProject.photoAssets?.[ph.assetId] ?? state.project.photoAssets?.[ph.assetId];
          set({
            clipboard: {
              items: [],
              workstations: [],
              templates: {},
              photo: structuredClone(ph),
              photoAssetDataUrl: dataUrl,
              pasteCount: 0,
            },
          });
          showToast('Foto kopiert', 'info', 'Mit Strg+V auf dem Plan einfügen');
          return;
        }
      }

      const selectedItems = sourceProject.items.filter((it) =>
        state.selectedItemIds.includes(it.id),
      );
      if (selectedItems.length === 0) return;

      const itemSet = new Set(selectedItems.map((i) => i.id));
      const fullGroups = sourceProject.workstations.filter(
        (ws) => ws.itemIds.length > 0 && ws.itemIds.every((id) => itemSet.has(id)),
      );

      const templates: Record<string, EquipmentTemplate> = {};
      for (const it of selectedItems) {
        const tpl =
          sourceProject.embeddedTemplates[it.templateId] ?? state.resolveTemplate(it.templateId);
        if (tpl) templates[tpl.id] = structuredClone(tpl);
      }

      set({
        clipboard: {
          items: structuredClone(selectedItems),
          workstations: structuredClone(fullGroups),
          templates,
          pasteCount: 0,
        },
      });
      if (state.timeMachinePreviewProject) {
        showToast(
          `${selectedItems.length} Objekt${selectedItems.length === 1 ? '' : 'e'} aus Zeitreise kopiert`,
          'success',
          'Zurück zu „Aktuell“ wechseln und mit Strg+V einfügen.',
        );
      }
    },

    pasteClipboard: () => {
      const state = get();
      if (state.timeMachinePreviewId !== null) {
        showToast(
          'Einfügen in der Zeitreise nicht möglich',
          'info',
          'Bitte erst zu „Aktuell“ zurückkehren und dann Strg+V drücken.',
        );
        return;
      }
      if (!state.clipboard) return;

      const targetLayerId = ensureUnlockedTargetLayer(state.activeLayerId);
      if (!targetLayerId) return;

      const nextPasteCount = state.clipboard.pasteCount + 1;
      const offset = nextPasteCount * 400; // 40 cm Versatz pro Einfügevorgang

      if (state.clipboard.photo) {
        const src = state.clipboard.photo;
        const newPhoto: PlanPhoto = {
          ...structuredClone(src),
          id: makeId('photo'),
          layerId: targetLayerId,
          x: Math.round(src.x + offset),
          y: Math.round(src.y + offset),
          pointerX: src.pointerX !== undefined ? Math.round(src.pointerX + offset) : undefined,
          pointerY: src.pointerY !== undefined ? Math.round(src.pointerY + offset) : undefined,
        };
        const assetUrl = state.clipboard.photoAssetDataUrl;
        commitProject((prev) => ({
          ...prev,
          photos: [...(prev.photos ?? []), newPhoto],
          photoAssets:
            assetUrl && !prev.photoAssets?.[newPhoto.assetId]
              ? { ...(prev.photoAssets ?? {}), [newPhoto.assetId]: assetUrl }
              : prev.photoAssets,
        }));
        set({
          clipboard: { ...state.clipboard, pasteCount: nextPasteCount },
          selectedPhotoId: newPhoto.id,
          selectedItemIds: [],
          selectedPolygonIds: [],
          selectedDimensionId: null,
          selectedAnnotationId: null,
          editingGroupId: null,
        });
        return;
      }

      if (state.clipboard.items.length === 0) return;

      const { newItems, newGroups } = cloneItemsAndGroups(
        state.clipboard.items,
        state.clipboard.workstations,
        targetLayerId,
        offset,
        offset,
      );

      commitProject((prev) => ({
        ...prev,
        embeddedTemplates: {
          ...state.clipboard!.templates,
          ...prev.embeddedTemplates,
        },
        items: [...prev.items, ...newItems],
        workstations: [...prev.workstations, ...newGroups],
      }), true, Math.min(8, newItems.length));

      set({
        clipboard: { ...state.clipboard, pasteCount: nextPasteCount },
        selectedItemIds: newItems.map((i) => i.id),
        selectedPhotoId: null,
        editingGroupId: null,
      });
    },

    duplicateSelection: () => {
      const state = get();
      const selectedItems = state.project.items.filter(
        (it) =>
          state.selectedItemIds.includes(it.id) &&
          !isLayerEffectivelyLocked(it.layerId, state.project.layers),
      );
      if (selectedItems.length === 0) return;

      const { newItems, newGroups } = cloneItemsAndGroups(
        selectedItems,
        state.project.workstations,
        null, // Auf derselben Ebene duplizieren
        400,
        400,
      );

      commitProject((prev) => ({
        ...prev,
        items: [...prev.items, ...newItems],
        workstations: [...prev.workstations, ...newGroups],
      }));

      set({
        selectedItemIds: newItems.map((i) => i.id),
        editingGroupId: null,
      });
    },

    // --- Zonen (Ebenen-gebundene Entities + Glätten) ---
    setActiveZoneId: (zoneId) => set({ activeZoneId: zoneId }),

    setZoneBrushRadiusCells: (radius) =>
      set({ zoneBrushRadiusCells: Math.max(1, Math.min(15, Math.round(radius))) }),

    addZoneDef: (name, color, explicitLayerId) => {
      const state = get();
      const targetLayerId = ensureUnlockedTargetLayer(explicitLayerId ?? state.activeLayerId);
      if (!targetLayerId) return null;

      const existing = state.project.zones.definitions;
      const nextColor = color ?? ZONE_PALETTE[existing.length % ZONE_PALETTE.length];

      const newZone: ZoneDef = {
        id: makeId('zone'),
        layerId: targetLayerId,
        name: name?.trim() || `Bereich ${existing.length + 1}`,
        color: nextColor,
        visible: true,
        cells: [],
        smoothLevel: 0,
        smoothStyle: 'architectural',
        labelOffset: { x: 0, y: 0 },
      };
      commitProject((prev) => ({
        ...prev,
        zones: {
          ...prev.zones,
          visible: true,
          definitions: [...prev.zones.definitions, newZone],
        },
      }));
      set({
        activeZoneId: newZone.id,
        activeTool: 'zone-paint',
        selectedItemIds: [],
        selectedDimensionId: null,
      });
      return newZone;
    },

    updateZoneDef: (zoneId, patch) => {
      commitProject((prev) => ({
        ...prev,
        zones: {
          ...prev.zones,
          definitions: prev.zones.definitions.map((z) =>
            z.id === zoneId ? { ...z, ...patch } : z,
          ),
        },
      }));
    },

    deleteZoneDef: (zoneId) => {
      commitProject((prev) => ({
        ...prev,
        zones: {
          ...prev.zones,
          definitions: prev.zones.definitions.filter((z) => z.id !== zoneId),
        },
      }));
      const remaining = get().project.zones.definitions;
      if (get().activeZoneId === zoneId) {
        set({ activeZoneId: remaining[0]?.id ?? null });
      }
    },

    clearZoneCells: (zoneId) => {
      commitProject((prev) => ({
        ...prev,
        zones: {
          ...prev.zones,
          definitions: prev.zones.definitions.map((z) =>
            z.id === zoneId
              ? { ...z, cells: [], smoothedPolygons: undefined, smoothLevel: 0 }
              : z,
          ),
        },
      }));
    },

    paintZoneCells: (cellKeys, zoneId) => {
      if (cellKeys.length === 0) return;
      const paintSet = new Set(cellKeys);

      commitProject(
        (prev) => {
          const layers = prev.layers;
          if (zoneId === null) {
            // Radiergummi: entfernt Zellen nur von sichtbaren, ungesperrten Zonen
            let anyChanged = false;
            const nextDefs = prev.zones.definitions.map((z) => {
              if (
                z.visible === false ||
                !isLayerEffectivelyVisible(z.layerId, layers) ||
                isLayerEffectivelyLocked(z.layerId, layers)
              ) {
                return z;
              }
              const filtered = z.cells.filter((k) => !paintSet.has(k));
              if (filtered.length === z.cells.length) return z;
              anyChanged = true;
              // Falls Zone geglättet war, Glättung direkt neu berechnen oder zurück ins Raster
              const nextLevel = z.smoothLevel ?? 0;
              return {
                ...z,
                cells: filtered,
                smoothedPolygons:
                  nextLevel > 0 && filtered.length > 0
                    ? smoothZoneCellsToPolygons(
                        filtered,
                        prev.zones.cellSizeMm,
                        nextLevel,
                        z.smoothStyle ?? 'architectural',
                      )
                    : undefined,
                smoothLevel: filtered.length === 0 ? 0 : nextLevel,
              };
            });
            if (!anyChanged) return prev;
            return {
              ...prev,
              zones: { ...prev.zones, definitions: nextDefs },
            };
          }

          // Malen: prüfe ob Zielzone sichtbar & ungesperrt ist
          const targetZone = prev.zones.definitions.find((z) => z.id === zoneId);
          if (
            !targetZone ||
            isLayerEffectivelyLocked(targetZone.layerId, layers) ||
            !isLayerEffectivelyVisible(targetZone.layerId, layers)
          ) {
            return prev;
          }

          let anyChanged = false;
          const nextDefs = prev.zones.definitions.map((z) => {
            if (z.id === zoneId) {
              const existingSet = new Set(z.cells);
              const prevSize = existingSet.size;
              for (const k of cellKeys) existingSet.add(k);
              if (existingSet.size === prevSize) return z;
              anyChanged = true;
              const nextCells = Array.from(existingSet);
              return {
                ...z,
                cells: nextCells,
                // Beim manuellen Nachmalen direkt auf Roh-Raster wechseln für sofortiges Feedback
                smoothedPolygons: undefined,
                smoothLevel: 0,
              };
            }

            // Andere sichtbare, ungesperrte Zonen auf DERSELBEN Ebene sauber abgrenzen
            // (Zonen in anderen Varianten bleiben 100 % unberührt!)
            if (
              z.layerId === targetZone.layerId &&
              z.visible !== false &&
              !isLayerEffectivelyLocked(z.layerId, layers)
            ) {
              const filtered = z.cells.filter((k) => !paintSet.has(k));
              if (filtered.length === z.cells.length) return z;
              anyChanged = true;
              const nextLevel = z.smoothLevel ?? 0;
              return {
                ...z,
                cells: filtered,
                smoothedPolygons:
                  nextLevel > 0 && filtered.length > 0
                    ? smoothZoneCellsToPolygons(
                        filtered,
                        prev.zones.cellSizeMm,
                        nextLevel,
                        z.smoothStyle ?? 'architectural',
                      )
                    : undefined,
                smoothLevel: filtered.length === 0 ? 0 : nextLevel,
              };
            }
            return z;
          });

          if (!anyChanged) return prev;
          return {
            ...prev,
            zones: { ...prev.zones, definitions: nextDefs },
          };
        },
        false,
      );
    },

    smoothZone: (zoneId, level, style) => {
      commitProject((prev) => ({
        ...prev,
        zones: {
          ...prev.zones,
          definitions: prev.zones.definitions.map((z) => {
            if (z.id !== zoneId) return z;
            const nextStyle: ZoneSmoothStyle = style ?? z.smoothStyle ?? 'architectural';
            if (level <= 0 || z.cells.length === 0) {
              return {
                ...z,
                smoothLevel: 0,
                smoothStyle: nextStyle,
                smoothedPolygons: undefined,
              };
            }
            const clamped = Math.max(1, Math.min(3, level));
            const polygons = smoothZoneCellsToPolygons(
              z.cells,
              prev.zones.cellSizeMm,
              clamped,
              nextStyle,
            );
            return {
              ...z,
              smoothLevel: clamped,
              smoothStyle: nextStyle,
              smoothedPolygons: polygons,
            };
          }),
        },
      }));
    },

    setZonesOpacity: (opacity) => {
      commitProject(
        (prev) => ({
          ...prev,
          zones: { ...prev.zones, opacity },
        }),
        false,
      );
    },

    toggleZonesVisible: () => {
      commitProject(
        (prev) => ({
          ...prev,
          zones: { ...prev.zones, visible: !(prev.zones.visible ?? true) },
        }),
        false,
      );
    },

    setZoneCellSizeMm: (cellSizeMm) => {
      commitProject((prev) => ({
        ...prev,
        zones: {
          ...prev.zones,
          cellSizeMm,
          definitions: prev.zones.definitions.map((z) => ({
            ...z,
            cells: [],
            smoothedPolygons: undefined,
            smoothLevel: 0,
          })),
        },
      }));
    },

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

    // --- Referenzfotos auf Ebenen (v3.0+) ---
    selectPhoto: (photoId) => {
      if (photoId) {
        bringElementsToFront({ photoId });
      }
      set({
        selectedPhotoId: photoId,
        selectedItemIds: photoId ? [] : get().selectedItemIds,
        selectedDimensionId: photoId ? null : get().selectedDimensionId,
        selectedAnnotationId: photoId ? null : get().selectedAnnotationId,
        selectedPolygonIds: photoId ? [] : get().selectedPolygonIds,
        editingGroupId: photoId ? null : get().editingGroupId,
      });
    },

    addPhoto: ({ dataUrl, widthMm, heightMm, xMm, yMm, caption, layerId }) => {
      const state = get();
      const targetLayerId = ensureUnlockedTargetLayer(layerId ?? state.activeLayerId);
      if (!targetLayerId) return null;

      const assetId = makeId('img');
      const newPhoto: PlanPhoto = {
        id: makeId('photo'),
        layerId: targetLayerId,
        assetId,
        x: Math.round(xMm),
        y: Math.round(yMm),
        width: Math.max(200, Math.round(widthMm)),
        height: Math.max(200, Math.round(heightMm)),
        rotation: 0,
        opacity: 1,
        caption: caption?.trim() || undefined,
        borderColor: '#334155',
        borderWidth: 2,
        hasPointer: false,
      };

      commitProject(
        (prev) => ({
          ...prev,
          photos: [...(prev.photos ?? []), newPhoto],
          photoAssets: {
            ...(prev.photoAssets ?? {}),
            [assetId]: dataUrl,
          },
        }),
        true,
        3,
      );
      set({
        selectedPhotoId: newPhoto.id,
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        selectedPolygonIds: [],
        editingGroupId: null,
        activeTool: 'select',
      });
      return newPhoto;
    },

    updatePhoto: (photoId, patch, recordHistory = true) => {
      commitProject(
        (prev) => ({
          ...prev,
          photos: (prev.photos ?? []).map((ph) =>
            ph.id === photoId
              ? {
                  ...ph,
                  ...patch,
                  width: patch.width !== undefined ? Math.max(200, Math.round(patch.width)) : ph.width,
                  height: patch.height !== undefined ? Math.max(200, Math.round(patch.height)) : ph.height,
                  rotation:
                    patch.rotation !== undefined
                      ? normalizeAngleDeg(patch.rotation)
                      : ph.rotation,
                }
              : ph,
          ),
        }),
        recordHistory,
      );
    },

    replacePhotoAsset: (photoId, newDataUrl, newWidthMm, newHeightMm) => {
      const newAssetId = makeId('img');
      commitProject((prev) => ({
        ...prev,
        photoAssets: {
          ...(prev.photoAssets ?? {}),
          [newAssetId]: newDataUrl,
        },
        photos: (prev.photos ?? []).map((ph) =>
          ph.id === photoId
            ? {
                ...ph,
                assetId: newAssetId,
                crop: undefined,
                width: newWidthMm !== undefined ? Math.max(200, Math.round(newWidthMm)) : ph.width,
                height: newHeightMm !== undefined ? Math.max(200, Math.round(newHeightMm)) : ph.height,
              }
            : ph,
        ),
      }));
    },

    deletePhoto: (photoId) => {
      commitProject((prev) => ({
        ...prev,
        photos: (prev.photos ?? []).filter((ph) => ph.id !== photoId),
      }));
      if (get().selectedPhotoId === photoId) {
        set({ selectedPhotoId: null });
      }
    },

    duplicatePhoto: (photoId) => {
      const state = get();
      const src = (state.project.photos ?? []).find((ph) => ph.id === photoId);
      if (!src) return;
      if (isLayerEffectivelyLocked(src.layerId, state.project.layers)) return;
      const copy: PlanPhoto = {
        ...structuredClone(src),
        id: makeId('photo'),
        x: Math.round(src.x + 400),
        y: Math.round(src.y + 400),
        pointerX: src.pointerX !== undefined ? Math.round(src.pointerX + 400) : undefined,
        pointerY: src.pointerY !== undefined ? Math.round(src.pointerY + 400) : undefined,
      };
      commitProject((prev) => ({
        ...prev,
        photos: [...(prev.photos ?? []), copy],
      }));
      set({
        selectedPhotoId: copy.id,
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        selectedPolygonIds: [],
      });
    },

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

    // --- Direkt aus der Auswahl im Plan in die Bibliothek speichern, im Plan zu Objekt bündeln & zerlegen ---
    openSaveLibraryModal: () => set({ saveLibraryModalOpen: true }),
    closeSaveLibraryModal: () => set({ saveLibraryModalOpen: false }),

    saveSelectionToLibrary: (name, category, replaceOnCanvas) => {
      const state = get();
      const selPolys = (state.project.polygons ?? []).filter((p) =>
        state.selectedPolygonIds.includes(p.id),
      );
      const selItems = state.project.items.filter((it) =>
        state.selectedItemIds.includes(it.id),
      );
      if (selPolys.length === 0 && selItems.length === 0) return null;

      const worldParts = [
        ...selItems.flatMap((it) => {
          const tpl = state.resolveTemplate(it.templateId);
          return tpl ? convertPlacedItemToWorldShapeParts(tpl, it) : [];
        }),
        ...selPolys.map((p) => convertFreeShapeToShapePart(p)),
      ];
      if (worldParts.length === 0) return null;

      const newTpl = state.addTemplateToLibrary({
        name: name.trim() || 'Eigenes Betriebsmittel',
        category: category.trim() || 'Allgemein',
        parts: worldParts,
      });

      if (replaceOnCanvas) {
        replaceSelectionWithItem(newTpl, worldParts, selPolys, selItems);
      }
      set({ saveLibraryModalOpen: false });
      return newTpl;
    },

    convertSelectionToPlanObject: (name) => {
      const state = get();
      const selPolys = (state.project.polygons ?? []).filter((p) =>
        state.selectedPolygonIds.includes(p.id),
      );
      const selItems = state.project.items.filter((it) =>
        state.selectedItemIds.includes(it.id),
      );
      if (selPolys.length === 0 && selItems.length === 0) return null;

      const targetLayerId =
        selPolys[0]?.layerId ??
        selItems[0]?.layerId ??
        state.activeLayerId ??
        findDefaultActiveLayerId(state.project.layers);
      if (!ensureUnlockedTargetLayer(targetLayerId)) return null;

      const worldParts = [
        ...selItems.flatMap((it) => {
          const tpl = state.resolveTemplate(it.templateId);
          return tpl ? convertPlacedItemToWorldShapeParts(tpl, it) : [];
        }),
        ...selPolys.map((p) => convertFreeShapeToShapePart(p)),
      ];
      if (worldParts.length === 0) return null;

      const defaultName =
        name?.trim() ||
        selPolys.find((p) => p.label?.trim())?.label?.trim() ||
        'Sonderobjekt';

      const newTpl: EquipmentTemplate = {
        id: makeId('tpl'),
        name: defaultName,
        category: 'Allgemein',
        scope: 'local',
        createdAt: new Date().toISOString(),
        parts: centerPartsOnBody(worldParts),
      };

      replaceSelectionWithItem(newTpl, worldParts, selPolys, selItems);
      showToast(
        `Zu Objekt „${defaultName}“ umgewandelt`,
        'success',
        'Nur in diesem Plan gespeichert (Bibliothek bleibt unverändert).',
      );
      return newTpl;
    },

    explodeItemToShapes: (itemId) => {
      const state = get();
      const item = state.project.items.find((i) => i.id === itemId);
      if (!item || isLayerEffectivelyLocked(item.layerId, state.project.layers)) return;
      const tpl = state.resolveTemplate(item.templateId);
      if (!tpl) return;

      const worldParts = convertPlacedItemToWorldShapeParts(tpl, item);
      const shapes = worldParts.map((p) =>
        convertWorldShapePartToFreePolygon(
          p,
          item.layerId,
          makeId(p.kind === 'polygon' ? 'poly' : 'shape'),
        ),
      );
      if (shapes.length === 0) return;

      commitProject((prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.id !== itemId),
        workstations: prev.workstations
          .map((ws) => ({
            ...ws,
            itemIds: ws.itemIds.filter((id) => id !== itemId),
          }))
          .filter((ws) => ws.itemIds.length >= 2),
        polygons: [...(prev.polygons ?? []), ...shapes],
      }));

      set({
        selectedItemIds: [],
        selectedPolygonIds: shapes.map((s) => s.id),
        editingGroupId: null,
        activeTool: 'select',
      });
    },

    placeTemplateAsShapes: (templateId, xMm, yMm) => {
      const state = get();
      const tpl =
        state.project.embeddedTemplates[templateId] ??
        state.library.find((t) => t.id === templateId);
      if (!tpl) return;

      const targetLayerId = ensureUnlockedTargetLayer(state.activeLayerId);
      if (!targetLayerId) return;

      const dummyItem: PlacedItem = {
        id: 'tmp',
        templateId: tpl.id,
        layerId: targetLayerId,
        x: Math.round(xMm),
        y: Math.round(yMm),
        rotation: 0,
      };
      const worldParts = convertPlacedItemToWorldShapeParts(tpl, dummyItem);
      const shapes = worldParts.map((p) =>
        convertWorldShapePartToFreePolygon(
          p,
          targetLayerId,
          makeId(p.kind === 'polygon' ? 'poly' : 'shape'),
        ),
      );
      if (shapes.length === 0) return;

      commitProject((prev) => ({
        ...prev,
        polygons: [...(prev.polygons ?? []), ...shapes],
      }));
      set({
        selectedItemIds: [],
        selectedPolygonIds: shapes.map((s) => s.id),
        selectedDimensionId: null,
        selectedAnnotationId: null,
        activeTool: 'select',
      });
    },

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
});
