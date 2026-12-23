import type {
  EquipmentTemplate,
  FreePolygon,
  Layer,
  PlacedItem,
  Project,
  TimeMachineSnapshot,
  WorkstationGroup,
  ZoneDef,
} from "../../types/layout";
import {
  convertFreeShapeToShapePart,
  getPartsBounds,
} from "../../utils/geometry";
import {
  saveProjectToDb,
  saveTimeMachineToDb,
} from "../../utils/storage";
import {
  createTimeMachineSnapshot,
  pruneTimeMachineSnapshots,
  shouldCreateAutoSnapshot,
} from "../../utils/timeMachine";
import {
  bringIdsToFrontInList,
  createDefaultLayerTree,
  findDefaultActiveLayerId,
  isLayerEffectivelyLocked,
  isVariantNode,
} from "../../utils/layerTree";
import { showToast } from "../useToastStore";
import type { StoreGet, StoreHelpers, StoreSet } from "./types";

export const MAX_HISTORY = 50;

export const ZONE_PALETTE = [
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

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

let saveProjectTimer: ReturnType<typeof setTimeout> | null = null;
export function scheduleProjectSave(project: Project) {
  if (saveProjectTimer) clearTimeout(saveProjectTimer);
  saveProjectTimer = setTimeout(() => {
    void saveProjectToDb(project);
  }, 350);
}

let saveTimeMachineTimer: ReturnType<typeof setTimeout> | null = null;
export function scheduleTimeMachineSave(snapshots: TimeMachineSnapshot[]) {
  if (saveTimeMachineTimer) clearTimeout(saveTimeMachineTimer);
  saveTimeMachineTimer = setTimeout(() => {
    void saveTimeMachineToDb(snapshots);
  }, 500);
}

export function normalizeZones(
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
export function cloneProjectForHistory(project: Project): Project {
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

export function createStoreHelpers(set: StoreSet, get: StoreGet): StoreHelpers {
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

  return {
    pushSafetySnapshot,
    commitProject,
    bringElementsToFront,
    cloneItemsAndGroups,
    ensureUnlockedTargetLayer,
    replaceSelectionWithItem,
  };
}
