import type { Project } from "../../types/layout";
import {
  createTimeMachineSnapshot,
  hydrateSnapshotForPreview,
  pruneTimeMachineSnapshots,
  shouldCreateAutoSnapshot,
  upsertSaveSnapshot,
} from "../../utils/timeMachine";
import {
  ROOT_FLOORPLAN_LAYER_ID,
  findDefaultActiveLayerId,
  normalizeLayerTree,
  syncExclusiveLayerLocks,
} from "../../utils/layerTree";
import {
  MAX_HISTORY,
  cloneProjectForHistory,
  scheduleProjectSave,
  scheduleTimeMachineSave,
} from "./helpers";
import type { LayoutState, StoreGet, StoreSet } from "./types";

type SliceKeys =
  | "toggleTimeMachine"
  | "setTimeMachinePreview"
  | "createMilestone"
  | "toggleSnapshotPin"
  | "renameSnapshot"
  | "deleteSnapshot"
  | "restoreSnapshot"
  | "recordSaveSnapshot"
  | "tickTimeMachineAutoCheck";

export function createTimeMachineSlice(
  set: StoreSet,
  get: StoreGet,
): Pick<LayoutState, SliceKeys> {
  return {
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
  };
}
