import type { EquipmentTemplate, Project } from "../../types/layout";
import {
  LEGACY_DEMO_TEMPLATE_IDS,
  STANDARD_TEMPLATES,
  STANDARD_TEMPLATE_IDS,
} from "../../data/defaultTemplates";
import {
  loadLocalLibraryFromDb,
  loadProjectFromDb,
  loadTimeMachineFromDb,
} from "../../utils/storage";
import {
  ROOT_FLOORPLAN_LAYER_ID,
  findDefaultActiveLayerId,
  normalizeLayerTree,
  syncExclusiveLayerLocks,
} from "../../utils/layerTree";
import {
  MAX_HISTORY,
  cloneProjectForHistory,
  createEmptyProject,
  normalizeZones,
  scheduleProjectSave,
  scheduleTimeMachineSave,
} from "./helpers";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "initFromStorage"
  | "pushHistorySnapshot"
  | "undo"
  | "redo"
  | "setProjectMeta"
  | "newProject"
  | "loadProject";

export function createProjectHistorySlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { commitProject } = helpers;

  return {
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
  };
}
