import type {
  Annotation,
  DimensionLine,
  FreePolygon,
  Layer,
  PlacedItem,
  PlanPhoto,
  WorkstationGroup,
  ZoneDef,
} from "../../types/layout";
import {
  ROOT_FLOORPLAN_LAYER_ID,
  findStandardLayerInSameVariant,
  getSpecialLayerGuardInfo,
  getSubtreeLayerIds,
  isLayerEffectivelyVisible,
  isVariantNode,
  syncExclusiveLayerLocks,
} from "../../utils/layerTree";
import { showToast } from "../useToastStore";
import { makeId } from "./helpers";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "setActiveLayer"
  | "toggleLayerAmpel"
  | "requestStandardLayerAction"
  | "requestObjectLayerAction"
  | "dismissStandardLayerPrompt"
  | "addLayer"
  | "renameLayer"
  | "toggleLayerVisibility"
  | "toggleLayerLock"
  | "toggleLayerCollapsed"
  | "setLayerOpacity"
  | "moveLayerOrder"
  | "duplicateLayerSubtree"
  | "deleteLayerSubtree";

export function createLayerSlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { pushSafetySnapshot, commitProject } = helpers;

  return {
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
  };
}
