import type { ZoneDef, ZoneSmoothStyle } from "../../types/layout";
import {
  isLayerEffectivelyLocked,
  isLayerEffectivelyVisible,
} from "../../utils/layerTree";
import { smoothZoneCellsToPolygons } from "../../utils/zoneSmoothing";
import { ZONE_PALETTE, makeId } from "./helpers";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "setActiveZoneId"
  | "setZoneBrushRadiusCells"
  | "addZoneDef"
  | "updateZoneDef"
  | "deleteZoneDef"
  | "clearZoneCells"
  | "paintZoneCells"
  | "smoothZone"
  | "setZonesOpacity"
  | "toggleZonesVisible"
  | "setZoneCellSizeMm";

export function createZoneSlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { commitProject, ensureUnlockedTargetLayer } = helpers;

  return {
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
  };
}
