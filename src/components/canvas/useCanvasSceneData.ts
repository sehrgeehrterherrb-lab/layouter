import { useMemo } from 'react';
import type { EquipmentTemplate, Project } from '../../types/layout';
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getWorldBoundsForParts,
} from '../../utils/geometry';
import { formatLengthMm } from '../../utils/units';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  getLayerEffectiveOpacity,
  getLayerZOrderMap,
  isLayerEffectivelyLocked,
  isLayerEffectivelyVisible,
} from '../../utils/layerTree';
import {
  computeSingleZoneStats,
  renderRasterZoneToOffscreenCanvas,
} from '../../utils/zoneCanvas';
import {
  buildProcessedFloorPlanSource,
  DEFAULT_FLOORPLAN_BW_THRESHOLD,
} from '../../utils/floorPlanFilter';
import type {
  MultiSelectionPivot,
  VisibleWorkstationEntry,
  VisibleZoneEntry,
} from './types';

interface UseCanvasSceneDataParams {
  project: Project;
  floorPlanImg: HTMLImageElement | null;
  selectedItemIds: string[];
  selectedPolygonIds: string[];
  editingGroupId: string | null;
  activeZoneId: string | null;
  showClearance: boolean;
  scale: number;
  resolveTemplate: (templateId: string) => EquipmentTemplate | undefined;
}

export function useCanvasSceneData({
  project,
  floorPlanImg,
  selectedItemIds,
  selectedPolygonIds,
  editingGroupId,
  activeZoneId,
  showClearance,
  scale,
  resolveTemplate,
}: UseCanvasSceneDataParams) {
  const selectedSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const selectedPolygonSet = useMemo(() => new Set(selectedPolygonIds), [selectedPolygonIds]);
  const layerZOrder = useMemo(() => getLayerZOrderMap(project.layers), [project.layers]);

  // Sichtbare Zonen (rein über Ebenen-Sichtbarkeit gesteuert!)
  const visibleZonesData = useMemo<VisibleZoneEntry[]>(() => {
    return project.zones.definitions
      .filter((z) => isLayerEffectivelyVisible(z.layerId, project.layers))
      .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0))
      .map((z) => {
        const isSmoothed =
          Boolean(z.smoothedPolygons && z.smoothedPolygons.length > 0) && (z.smoothLevel ?? 0) > 0;
        const raster = !isSmoothed
          ? renderRasterZoneToOffscreenCanvas(z, project.zones.cellSizeMm)
          : null;
        const stats = computeSingleZoneStats(z, project.zones.cellSizeMm);
        const layerOpacity = getLayerEffectiveOpacity(z.layerId, project.layers);
        const locked = isLayerEffectivelyLocked(z.layerId, project.layers);
        return { zone: z, isSmoothed, raster, stats, layerOpacity, locked };
      });
  }, [layerZOrder, project.layers, project.zones.cellSizeMm, project.zones.definitions]);

  const visibleItems = useMemo(
    () =>
      project.items
        .filter((it) => isLayerEffectivelyVisible(it.layerId, project.layers))
        .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0)),
    [layerZOrder, project.items, project.layers],
  );

  const visibleDimensions = useMemo(
    () =>
      project.dimensions
        .filter((d) => isLayerEffectivelyVisible(d.layerId, project.layers))
        .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0)),
    [layerZOrder, project.dimensions, project.layers],
  );

  const visibleAnnotations = useMemo(
    () =>
      (project.annotations ?? [])
        .filter((a) => isLayerEffectivelyVisible(a.layerId, project.layers))
        .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0)),
    [layerZOrder, project.annotations, project.layers],
  );

  const visiblePhotos = useMemo(
    () =>
      (project.photos ?? [])
        .filter((ph) => isLayerEffectivelyVisible(ph.layerId, project.layers))
        .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0)),
    [layerZOrder, project.photos, project.layers],
  );

  const visiblePolygons = useMemo(
    () =>
      (project.polygons ?? [])
        .filter(
          (p) =>
            isLayerEffectivelyVisible(p.layerId, project.layers) &&
            (p.role !== 'clearance' || showClearance),
        )
        .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0)),
    [layerZOrder, project.layers, project.polygons, showClearance],
  );

  const floorplanPolygons = useMemo(
    () => visiblePolygons.filter((p) => p.layerId === ROOT_FLOORPLAN_LAYER_ID),
    [visiblePolygons],
  );
  const foregroundPolygons = useMemo(
    () => visiblePolygons.filter((p) => p.layerId !== ROOT_FLOORPLAN_LAYER_ID),
    [visiblePolygons],
  );

  // Gefiltertes & radiertes Grundriss-Bild (zerstörungsfrei gecacht für Canvas + Lineal)
  const processedFloorPlanImg = useMemo(() => {
    if (!floorPlanImg) return null;
    const fpData = project.floorPlan;
    return buildProcessedFloorPlanSource(floorPlanImg, {
      mode: fpData.displayMode ?? 'color',
      bwThreshold: fpData.bwThreshold ?? DEFAULT_FLOORPLAN_BW_THRESHOLD,
      eraserOps: fpData.eraserOps,
    });
  }, [
    floorPlanImg,
    project.floorPlan.displayMode,
    project.floorPlan.bwThreshold,
    project.floorPlan.eraserOps,
  ]);

  // Geometrie aller sichtbaren Arbeitsplatz-Gruppen berechnen (ebenfalls nach Z-Reihenfolge sortiert)
  const visibleWorkstations = useMemo<VisibleWorkstationEntry[]>(() => {
    return project.workstations
      .filter((ws) => isLayerEffectivelyVisible(ws.layerId, project.layers))
      .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0))
      .map((ws) => {
        const wsItems = visibleItems.filter((it) => ws.itemIds.includes(it.id));
        if (wsItems.length === 0) return null;

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        for (const it of wsItems) {
          const tpl = resolveTemplate(it.templateId);
          if (!tpl) continue;
          const effParts = getItemEffectiveParts(tpl, it);
          const body = effParts.filter((p) => p.role === 'body');
          const b = getWorldBoundsForParts(
            body.length > 0 ? body : effParts,
            it.x,
            it.y,
            it.rotation,
          );
          minX = Math.min(minX, b.minX);
          minY = Math.min(minY, b.minY);
          maxX = Math.max(maxX, b.maxX);
          maxY = Math.max(maxY, b.maxY);
        }

        if (!Number.isFinite(minX)) return null;

        const isFullySelected = wsItems.every((it) => selectedSet.has(it.id));
        const isEditing = editingGroupId === ws.id;
        const locked = isLayerEffectivelyLocked(ws.layerId, project.layers);

        return {
          ws,
          bounds: {
            minX,
            minY,
            maxX,
            maxY,
            width: maxX - minX,
            height: maxY - minY,
            centerX: (minX + maxX) / 2,
            centerY: (minY + maxY) / 2,
          },
          isFullySelected,
          isEditing,
          locked,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [
    editingGroupId,
    layerZOrder,
    project.layers,
    project.workstations,
    resolveTemplate,
    selectedSet,
    visibleItems,
  ]);

  // Gemeinsamer Dreh-Griff für Mehrfachauswahl / Arbeitsplatz (>= 2 Objekte/Formen ausgewählt)
  const multiSelectionPivot = useMemo<MultiSelectionPivot | null>(() => {
    const selItems = visibleItems.filter(
      (it) => selectedSet.has(it.id) && !isLayerEffectivelyLocked(it.layerId, project.layers),
    );
    const selPolys = visiblePolygons.filter(
      (p) => selectedPolygonSet.has(p.id) && !isLayerEffectivelyLocked(p.layerId, project.layers),
    );
    if (selItems.length + selPolys.length < 2) return null;

    let minY = Infinity;
    let sumX = 0;
    let sumY = 0;
    let count = 0;

    for (const it of selItems) {
      sumX += it.x;
      sumY += it.y;
      count++;
      const tpl = resolveTemplate(it.templateId);
      if (tpl) {
        const effParts = getItemEffectiveParts(tpl, it);
        const body = effParts.filter((p) => p.role === 'body');
        const b = getWorldBoundsForParts(
          body.length > 0 ? body : effParts,
          it.x,
          it.y,
          it.rotation,
        );
        minY = Math.min(minY, b.minY);
      }
    }

    for (const poly of selPolys) {
      const m = getFreeShapeMetrics(poly);
      sumX += (m.minX + m.maxX) / 2;
      sumY += (m.minY + m.maxY) / 2;
      count++;
      minY = Math.min(minY, m.minY);
    }

    if (count < 2 || !Number.isFinite(minY)) return null;
    const cx = sumX / count;
    const cy = sumY / count;
    const handleY = minY - 30 / scale;
    return {
      cx,
      cy,
      handleY,
      handleOffsetY: handleY - cy,
    };
  }, [
    project.layers,
    resolveTemplate,
    scale,
    selectedPolygonSet,
    selectedSet,
    visibleItems,
    visiblePolygons,
  ]);

  // Maßstabsbalken
  const scaleBar = useMemo(() => {
    const candidatesMm = [500, 1000, 2000, 5000, 10000, 20000, 50000];
    let chosen = candidatesMm[0];
    for (const c of candidatesMm) {
      const px = c * scale;
      if (px >= 60 && px <= 160) {
        chosen = c;
        break;
      }
      if (px < 60) chosen = c;
    }
    return {
      mm: chosen,
      widthPx: Math.max(40, Math.round(chosen * scale)),
      label: formatLengthMm(chosen, chosen >= 1000 ? 'm' : 'cm'),
    };
  }, [scale]);

  const fp = project.floorPlan;
  const fpVisible = isLayerEffectivelyVisible(ROOT_FLOORPLAN_LAYER_ID, project.layers);
  const fpLocked = isLayerEffectivelyLocked(ROOT_FLOORPLAN_LAYER_ID, project.layers) || fp.locked;
  const fpWidthMm = fp.imageWidthPx && fp.pxPerMm ? fp.imageWidthPx / fp.pxPerMm : 0;
  const fpHeightMm = fp.imageHeightPx && fp.pxPerMm ? fp.imageHeightPx / fp.pxPerMm : 0;

  const editingGroup = editingGroupId
    ? project.workstations.find((w) => w.id === editingGroupId) ?? null
    : null;

  const activeZoneDef = activeZoneId
    ? project.zones.definitions.find((z) => z.id === activeZoneId) ?? null
    : null;

  return {
    selectedSet,
    selectedPolygonSet,
    visibleZonesData,
    visibleItems,
    visibleDimensions,
    visibleAnnotations,
    visiblePhotos,
    visiblePolygons,
    floorplanPolygons,
    foregroundPolygons,
    processedFloorPlanImg,
    visibleWorkstations,
    multiSelectionPivot,
    scaleBar,
    fp,
    fpVisible,
    fpLocked,
    fpWidthMm,
    fpHeightMm,
    editingGroup,
    activeZoneDef,
  };
}
