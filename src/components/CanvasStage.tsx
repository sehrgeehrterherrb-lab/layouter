import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Stage } from 'react-konva';
import Konva from 'konva';

// Verhindert, dass Konva bei Mittel- oder Rechtsklick Shapes/Grundriss zieht (nur Linksklick)
Konva.dragButtons = [0];

import { useLayoutStore } from '../store/useLayoutStore';
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getWorldBoundsForParts,
} from '../utils/geometry';
import { formatLengthMm } from '../utils/units';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  getLayerEffectiveOpacity,
  getLayerZOrderMap,
  isLayerEffectivelyLocked,
  isLayerEffectivelyVisible,
} from '../utils/layerTree';
import {
  computeSingleZoneStats,
  renderRasterZoneToOffscreenCanvas,
} from '../utils/zoneCanvas';
import type { RulerAutoResult } from '../utils/rulerGeometry';
import {
  buildProcessedFloorPlanSource,
  DEFAULT_FLOORPLAN_BW_THRESHOLD,
} from '../utils/floorPlanFilter';
import { computeAutoContentBoundsMm } from '../utils/planExport';
import {
  DEFAULT_SCALE,
  MAX_SCALE,
  MIN_SCALE,
  type CanvasNodeRefs,
  type CanvasStageHandle,
  type DragRulerState,
  type RulerMeasureState,
  type WsBoundsEntry,
} from './canvas/types';
import { useSnapGuides } from './canvas/useSnapGuides';
import { useRulerInteraction } from './canvas/useRulerInteraction';
import { useMultiDragSession } from './canvas/useMultiDragSession';
import { useRotationInteraction } from './canvas/useRotationInteraction';
import { useZoneBrushInteraction } from './canvas/useZoneBrushInteraction';
import { useDrawingInteractions } from './canvas/useDrawingInteractions';
import { CanvasHudFooter, CanvasTopBanners } from './canvas/CanvasBanners';
import { BackgroundLayer } from './canvas/BackgroundLayer';
import { UnderlayShapesLayer } from './canvas/UnderlayShapesLayer';
import { ItemsLayer } from './canvas/ItemsLayer';
import { ForegroundLayer } from './canvas/ForegroundLayer';
import { OverlayLayer } from './canvas/OverlayLayer';

export type { CanvasStageHandle } from './canvas/types';

export const CanvasStage = React.forwardRef<CanvasStageHandle>((_, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);

  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [stagePos, setStagePos] = useState({ x: 120, y: 120 });

  const [isSpaceDown, setIsSpaceDown] = useState(false);
  const [isAltDown, setIsAltDown] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; stageX: number; stageY: number } | null>(null);

  // Konva Layer- & Node-Refs für synchrone Zero-Render Multi-Drag / Live-Rotation / Lineal / Pinsel
  const bgLayerRef = useRef<Konva.Layer>(null);
  const itemsLayerRef = useRef<Konva.Layer>(null);
  const fgLayerRef = useRef<Konva.Layer>(null);
  const itemNodeRefs = useRef<Map<string, Konva.Group>>(new Map());
  const itemLabelNodeRefs = useRef<Map<string, Konva.Group>>(new Map());
  const polyNodeRefs = useRef<Map<string, Konva.Group>>(new Map());
  const wsBorderNodeRefs = useRef<Map<string, Konva.Rect>>(new Map());
  const wsLabelNodeRefs = useRef<Map<string, Konva.Group>>(new Map());
  const pivotGroupRef = useRef<Konva.Group | null>(null);
  const pivotStemRef = useRef<Konva.Line | null>(null);
  const wsBoundsMapRef = useRef<Map<string, WsBoundsEntry>>(new Map());
  const pivotBaseRef = useRef<{ cx: number; cy: number } | null>(null);
  const rulerShapeRef = useRef<Konva.Shape | null>(null);
  const rulerAutoRef = useRef<RulerAutoResult | null>(null);
  const rulerMeasureRef = useRef<RulerMeasureState | null>(null);
  const dragRulerRef = useRef<DragRulerState | null>(null);
  const zoneCursorRef = useRef<Konva.Circle | null>(null);
  const fpEraseRectRef = useRef<Konva.Rect | null>(null);
  const fpEraseBrushLineRef = useRef<Konva.Line | null>(null);
  const fpEraseCursorRef = useRef<Konva.Circle | null>(null);

  // Zero-Render Cursor-Koordinaten im DOM
  const coordContainerRef = useRef<HTMLDivElement | null>(null);
  const coordTextRef = useRef<HTMLSpanElement | null>(null);

  const nodeRefs = useMemo<CanvasNodeRefs>(
    () => ({
      stageRef,
      bgLayerRef,
      itemsLayerRef,
      fgLayerRef,
      itemNodeRefs,
      itemLabelNodeRefs,
      polyNodeRefs,
      wsBorderNodeRefs,
      wsLabelNodeRefs,
      pivotGroupRef,
      pivotStemRef,
      wsBoundsMapRef,
      pivotBaseRef,
      rulerShapeRef,
      rulerAutoRef,
      rulerMeasureRef,
      dragRulerRef,
      zoneCursorRef,
      fpEraseRectRef,
      fpEraseBrushLineRef,
      fpEraseCursorRef,
    }),
    [],
  );

  const [floorPlanImg, setFloorPlanImg] = useState<HTMLImageElement | null>(null);

  const liveProject = useLayoutStore((s) => s.project);
  const timeMachinePreviewProject = useLayoutStore((s) => s.timeMachinePreviewProject);
  const isTimeMachinePreview = timeMachinePreviewProject !== null;
  const project = timeMachinePreviewProject ?? liveProject;
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
  const selectedAnnotationId = useLayoutStore((s) => s.selectedAnnotationId);
  const selectedPhotoId = useLayoutStore((s) => s.selectedPhotoId);
  const selectedPolygonIds = useLayoutStore((s) => s.selectedPolygonIds);
  const editingGroupId = useLayoutStore((s) => s.editingGroupId);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const dimensionColor = useLayoutStore((s) => s.dimensionColor);
  const activeZoneId = useLayoutStore((s) => s.activeZoneId);
  const zoneBrushRadiusCells = useLayoutStore((s) => s.zoneBrushRadiusCells);
  const calibrationPoints = useLayoutStore((s) => s.calibrationPoints);
  const showClearance = useLayoutStore((s) => s.showClearance);
  const snapEnabled = useLayoutStore((s) => s.snapEnabled);
  const polygonAngleSnap = useLayoutStore((s) => s.polygonAngleSnap);
  const showLiveDragDistances = useLayoutStore((s) => s.showLiveDragDistances);
  const gridSizeMm = useLayoutStore((s) => s.gridSizeMm);
  const showGrid = useLayoutStore((s) => s.showGrid);
  const gridOpacity = useLayoutStore((s) => s.gridOpacity);
  const gridLineStepMm = useLayoutStore((s) => s.gridLineStepMm);
  const floorPlanEraserSizeMm = useLayoutStore((s) => s.floorPlanEraserSizeMm);

  const selectItems = useLayoutStore((s) => s.selectItems);
  const selectDimension = useLayoutStore((s) => s.selectDimension);
  const selectAnnotation = useLayoutStore((s) => s.selectAnnotation);
  const selectPhoto = useLayoutStore((s) => s.selectPhoto);
  const selectPolygon = useLayoutStore((s) => s.selectPolygon);
  const selectPolygons = useLayoutStore((s) => s.selectPolygons);
  const togglePolygonSelection = useLayoutStore((s) => s.togglePolygonSelection);
  const selectItemsAndPolygons = useLayoutStore((s) => s.selectItemsAndPolygons);
  const addDimension = useLayoutStore((s) => s.addDimension);
  const updateDimension = useLayoutStore((s) => s.updateDimension);
  const updateAnnotation = useLayoutStore((s) => s.updateAnnotation);
  const updatePhoto = useLayoutStore((s) => s.updatePhoto);
  const addPolygon = useLayoutStore((s) => s.addPolygon);
  const addFreeRectOrCircle = useLayoutStore((s) => s.addFreeRectOrCircle);
  const updatePolygon = useLayoutStore((s) => s.updatePolygon);
  const movePolygonsBy = useLayoutStore((s) => s.movePolygonsBy);
  const updatePolygonVertex = useLayoutStore((s) => s.updatePolygonVertex);
  const insertPolygonVertex = useLayoutStore((s) => s.insertPolygonVertex);
  const removePolygonVertex = useLayoutStore((s) => s.removePolygonVertex);
  const selectItemWithGroupExpansion = useLayoutStore((s) => s.selectItemWithGroupExpansion);
  const selectWorkstation = useLayoutStore((s) => s.selectWorkstation);
  const enterGroupEdit = useLayoutStore((s) => s.enterGroupEdit);
  const exitGroupEdit = useLayoutStore((s) => s.exitGroupEdit);
  const placeItem = useLayoutStore((s) => s.placeItem);
  const updateItem = useLayoutStore((s) => s.updateItem);
  const moveItemsBy = useLayoutStore((s) => s.moveItemsBy);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);
  const updateWorkstation = useLayoutStore((s) => s.updateWorkstation);
  const pushHistorySnapshot = useLayoutStore((s) => s.pushHistorySnapshot);
  const addCalibrationPoint = useLayoutStore((s) => s.addCalibrationPoint);
  const paintZoneCells = useLayoutStore((s) => s.paintZoneCells);
  const setZoneBrushRadiusCells = useLayoutStore((s) => s.setZoneBrushRadiusCells);
  const updateZoneDef = useLayoutStore((s) => s.updateZoneDef);
  const setExportCropRect = useLayoutStore((s) => s.setExportCropRect);
  const openExportModal = useLayoutStore((s) => s.openExportModal);
  const resolveTemplate = useLayoutStore((s) => s.resolveTemplate);
  const updateFloorPlanSettings = useLayoutStore((s) => s.updateFloorPlanSettings);
  const addFloorPlanEraseOp = useLayoutStore((s) => s.addFloorPlanEraseOp);

  const isPanTool = activeTool === 'pan';
  const isRulerTool = activeTool === 'ruler';
  const isFloorPlanEraseTool =
    activeTool === 'floorplan-erase-rect' || activeTool === 'floorplan-erase-brush';
  const isZoneTool = activeTool === 'zone-paint' || activeTool === 'zone-erase';
  const isDimensionTool = activeTool === 'dimension';
  const isPolygonTool = activeTool === 'polygon';
  const isShapeDrawTool =
    activeTool === 'shape-rect' || activeTool === 'shape-circle' || activeTool === 'shape-line';
  const isExportCropTool = activeTool === 'export-area';
  const zonesOpacity = project.zones.opacity ?? 0.38;

  const selectedSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const selectedPolygonSet = useMemo(() => new Set(selectedPolygonIds), [selectedPolygonIds]);
  const layerZOrder = useMemo(() => getLayerZOrderMap(project.layers), [project.layers]);

  // Sichtbare Zonen (rein über Ebenen-Sichtbarkeit gesteuert!)
  const visibleZonesData = useMemo(() => {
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

  // Modulare Interaktions-Hooks (alle hochfrequenten Pfade 100 % Zero-Render)
  const snap = useSnapGuides({
    scale,
    snapEnabled,
    isAltDown,
    polygonAngleSnap,
    showClearance,
    gridSizeMm,
    projectItems: project.items,
    visibleItems,
    visiblePolygons,
    resolveTemplate,
  });

  const ruler = useRulerInteraction({
    nodeRefs,
    isRulerTool,
    showLiveDragDistances,
    showClearance,
    scale,
    floorPlan: project.floorPlan,
    processedFloorPlanImg,
    layers: project.layers,
    visibleItems,
    visiblePolygons,
    resolveTemplate,
    snapPointForDimension: snap.snapPointForDimension,
  });

  const multiDrag = useMultiDragSession({
    nodeRefs,
    visibleItems,
    visiblePolygons,
    resolveTemplate,
    showClearance,
    floorPlanEdgeMap: ruler.floorPlanEdgeMap,
    rulerFloorPlanMode: ruler.rulerFloorPlanMode,
    snapTargetsCacheRef: snap.snapTargetsCacheRef,
    buildSnapTargetsCache: snap.buildSnapTargetsCache,
    updateSnapGuidesDeduped: snap.updateSnapGuidesDeduped,
    moveItemsBy,
    movePolygonsBy,
  });

  const rotation = useRotationInteraction({
    nodeRefs,
    scale,
    stagePos,
    updateItem,
    rotateSelectionBy,
  });

  const zoneBrush = useZoneBrushInteraction({
    nodeRefs,
    activeTool,
    activeZoneId,
    zoneCellSizeMm: project.zones.cellSizeMm,
    zoneBrushRadiusCells,
    floorPlan: project.floorPlan,
    floorPlanEraserSizeMm,
    pushHistorySnapshot,
    paintZoneCells,
    addFloorPlanEraseOp,
  });

  const drawing = useDrawingInteractions({
    activeTool,
    isDimensionTool,
    isPolygonTool,
    isShapeDrawTool,
    scale,
    floorPlan: project.floorPlan,
    layers: project.layers,
    workstations: project.workstations,
    visibleItems,
    visiblePolygons,
    editingGroupId,
    resolveTemplate,
    snapPointForDimension: snap.snapPointForDimension,
    snapPointForPolygon: snap.snapPointForPolygon,
    addDimension,
    addPolygon,
    addFreeRectOrCircle,
    addCalibrationPoint,
    setExportCropRect,
    openExportModal,
    selectItemsAndPolygons,
  });

  const { clearMarquee } = drawing;

  // Grundriss-Bild laden
  useEffect(() => {
    const url = project.floorPlan.imageDataUrl;
    if (!url) {
      setFloorPlanImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setFloorPlanImg(img);
    img.src = url;
  }, [project.floorPlan.imageDataUrl]);

  // Container-Größe beobachten
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setStageSize({
          width: Math.max(200, Math.floor(rect.width)),
          height: Math.max(200, Math.floor(rect.height)),
        });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Space & Alt Tasten
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (e.code === 'Space' && !inInput) {
        e.preventDefault();
        setIsSpaceDown(true);
      }
      if (e.key === 'Alt') setIsAltDown(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setIsSpaceDown(false);
      if (e.key === 'Alt') setIsAltDown(false);
    };
    const onBlur = () => {
      setIsSpaceDown(false);
      setIsAltDown(false);
      setIsPanning(false);
      clearMarquee();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [clearMarquee]);

  const resetView = useCallback(() => {
    const state = useLayoutStore.getState();
    const fp = state.project.floorPlan;
    if (fp.imageWidthPx && fp.imageHeightPx && fp.pxPerMm) {
      const wMm = fp.imageWidthPx / fp.pxPerMm;
      const hMm = fp.imageHeightPx / fp.pxPerMm;
      const fitScale = Math.min(
        (stageSize.width - 80) / wMm,
        (stageSize.height - 80) / hMm,
      );
      const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, fitScale));
      setScale(clamped);
      setStagePos({
        x: (stageSize.width - wMm * clamped) / 2 - fp.offsetX * clamped,
        y: (stageSize.height - hMm * clamped) / 2 - fp.offsetY * clamped,
      });
    } else {
      const hasAnyContent =
        state.project.items.length > 0 ||
        (state.project.polygons?.length ?? 0) > 0 ||
        state.project.dimensions.length > 0 ||
        (state.project.annotations?.length ?? 0) > 0 ||
        state.project.zones.definitions.length > 0;
      if (!hasAnyContent) {
        setScale(DEFAULT_SCALE);
        setStagePos({
          x: stageSize.width / 2 - 5000 * DEFAULT_SCALE,
          y: stageSize.height / 2 - 3000 * DEFAULT_SCALE,
        });
        return;
      }
      const bounds = computeAutoContentBoundsMm(state.project, state.resolveTemplate, {
        includeFloorPlan: true,
        includeZones: true,
        includeDimensions: true,
      });
      const fitScale = Math.min(
        (stageSize.width - 80) / Math.max(1000, bounds.width),
        (stageSize.height - 80) / Math.max(1000, bounds.height),
      );
      const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, fitScale));
      setScale(clamped);
      setStagePos({
        x: (stageSize.width - bounds.width * clamped) / 2 - bounds.x * clamped,
        y: (stageSize.height - bounds.height * clamped) / 2 - bounds.y * clamped,
      });
    }
  }, [stageSize.height, stageSize.width]);

  const getViewportCenterMm = useCallback(() => {
    return {
      x: Math.round((stageSize.width / 2 - stagePos.x) / scale),
      y: Math.round((stageSize.height / 2 - stagePos.y) / scale),
    };
  }, [scale, stagePos.x, stagePos.y, stageSize.height, stageSize.width]);

  useImperativeHandle(ref, () => ({ resetView, getViewportCenterMm }), [
    resetView,
    getViewportCenterMm,
  ]);

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();

    // Shift + Mausrad ändert im Zonen-Modus die Pinselgröße!
    if (isZoneTool && e.evt.shiftKey) {
      const delta = e.evt.deltaY > 0 ? -1 : 1;
      setZoneBrushRadiusCells(zoneBrushRadiusCells + delta);
      return;
    }

    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const scaleBy = 1.12;
    const direction = e.evt.deltaY > 0 ? -1 : 1;
    const nextScale = Math.max(
      MIN_SCALE,
      Math.min(MAX_SCALE, direction > 0 ? scale * scaleBy : scale / scaleBy),
    );

    const mousePointTo = {
      x: (pointer.x - stagePos.x) / scale,
      y: (pointer.y - stagePos.y) / scale,
    };

    setScale(nextScale);
    setStagePos({
      x: pointer.x - mousePointTo.x * nextScale,
      y: pointer.y - mousePointTo.y * nextScale,
    });
  };

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const isMiddle = e.evt.button === 1;
    const isPanLeft = (isSpaceDown || isPanTool) && e.evt.button === 0;
    if (isMiddle || isPanLeft) {
      e.evt.preventDefault();
      setIsPanning(true);
      panStartRef.current = {
        x: e.evt.clientX,
        y: e.evt.clientY,
        stageX: stagePos.x,
        stageY: stagePos.y,
      };
      return;
    }

    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const xMm = (pointer.x - stagePos.x) / scale;
    const yMm = (pointer.y - stagePos.y) / scale;

    if (isRulerTool && e.evt.button === 0) {
      ruler.handleRulerMouseDown(xMm, yMm);
      return;
    }

    if (isZoneTool && (e.evt.button === 0 || e.evt.button === 2)) {
      zoneBrush.handleZoneMouseDown(xMm, yMm, e.evt.button);
      return;
    }

    if (isExportCropTool && e.evt.button === 0) {
      drawing.startExportCrop(xMm, yMm);
      return;
    }

    if (isDimensionTool && e.evt.button === 0) {
      drawing.handleDimensionClick(xMm, yMm, e.evt.shiftKey);
      return;
    }

    if (isShapeDrawTool && e.evt.button === 0) {
      drawing.startShapeDraw(xMm, yMm);
      return;
    }

    if (isPolygonTool && e.evt.button === 0) {
      drawing.handlePolygonClick(xMm, yMm, e.evt.detail, e.evt.shiftKey);
      return;
    }

    if (activeTool === 'calibrate' && e.evt.button === 0) {
      drawing.handleCalibrationClick(xMm, yMm);
      return;
    }

    if (isFloorPlanEraseTool && e.evt.button === 0) {
      zoneBrush.handleFloorPlanEraseMouseDown(xMm, yMm);
      return;
    }

    const clickedEmpty =
      e.target === e.target.getStage() ||
      e.target.name() === 'floorplan-image' ||
      e.target.name() === 'zones-overlay';

    if (clickedEmpty && e.evt.button === 0 && activeTool === 'select') {
      if (editingGroupId) {
        exitGroupEdit();
      }
      if (!e.evt.shiftKey) {
        selectItems([]);
        selectDimension(null);
        selectAnnotation(null);
        selectPhoto(null);
        selectPolygons([]);
      }
      drawing.startMarquee(xMm, yMm);
    }
  };

  const handleStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const stage = stageRef.current;
    if (isPanning && panStartRef.current) {
      const dx = e.evt.clientX - panStartRef.current.x;
      const dy = e.evt.clientY - panStartRef.current.y;
      setStagePos({
        x: panStartRef.current.stageX + dx,
        y: panStartRef.current.stageY + dy,
      });
      return;
    }

    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const xMm = (pointer.x - stagePos.x) / scale;
    const yMm = (pointer.y - stagePos.y) / scale;

    // Zero-Render Update der Koordinatenanzeige im DOM
    if (coordTextRef.current) {
      coordTextRef.current.textContent = `X: ${formatLengthMm(Math.round(xMm), 'm')} · Y: ${formatLengthMm(Math.round(yMm), 'm')}`;
    }
    if (coordContainerRef.current && coordContainerRef.current.style.display === 'none') {
      coordContainerRef.current.style.display = '';
    }

    // Zero-Render Update für das PowerToys-Lineal
    if (isRulerTool && !isSpaceDown && !isPanning) {
      ruler.handleRulerMouseMove(xMm, yMm, e.evt.shiftKey);
      return;
    }

    // Zero-Render Update für Grundriss-Radiergummi (Rechteck & Pinsel)
    if (isFloorPlanEraseTool && !isSpaceDown && !isPanning) {
      if (zoneBrush.handleFloorPlanEraseMouseMove(xMm, yMm)) {
        return;
      }
    }

    // Zero-Render Update der Zonen-Pinsel-Vorschau direkt auf dem Konva-Node
    if (isZoneTool && !isSpaceDown && !isPanning) {
      zoneBrush.updateZoneCursor(xMm, yMm);
    }

    if (zoneBrush.handleZoneStrokeMouseMove(xMm, yMm)) {
      return;
    }

    drawing.handleDrawingMouseMove(xMm, yMm, e.evt.shiftKey);
  };

  const handleStageMouseUp = () => {
    if (zoneBrush.handleFloorPlanEraseMouseUp()) return;
    if (ruler.handleRulerMouseUp()) return;
    if (drawing.handleShapeOrCropMouseUp()) return;

    zoneBrush.finishZoneStroke();

    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
    }

    drawing.finishMarquee();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const templateId = e.dataTransfer.getData('application/x-layouter-template-id');
    if (!templateId || !containerRef.current) return;
    e.preventDefault();
    const rect = containerRef.current.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;
    let xMm = (clientX - stagePos.x) / scale;
    let yMm = (clientY - stagePos.y) / scale;
    if (snapEnabled && !isAltDown) {
      xMm = Math.round(xMm / gridSizeMm) * gridSizeMm;
      yMm = Math.round(yMm / gridSizeMm) * gridSizeMm;
    }
    useLayoutStore.getState().requestObjectLayerAction(() => {
      placeItem(templateId, xMm, yMm);
    });
  };

  // Geometrie aller sichtbaren Arbeitsplatz-Gruppen berechnen (ebenfalls nach Z-Reihenfolge sortiert)
  const visibleWorkstations = useMemo(() => {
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

  // Basis-Positionen der Arbeitsplatz-Rahmen & -Labels aktuell halten (für Zero-Render Multi-Drag/Rotate)
  wsBoundsMapRef.current.clear();
  for (const entry of visibleWorkstations) {
    wsBoundsMapRef.current.set(entry.ws.id, {
      borderX: entry.bounds.minX - 120,
      borderY: entry.bounds.minY - 120,
      labelX: entry.bounds.centerX + entry.ws.labelOffset.x,
      labelY: entry.bounds.centerY + entry.ws.labelOffset.y,
    });
  }

  // Gemeinsamer Dreh-Griff für Mehrfachauswahl / Arbeitsplatz (>= 2 Objekte/Formen ausgewählt)
  const multiSelectionPivot = useMemo(() => {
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

  pivotBaseRef.current = multiSelectionPivot
    ? { cx: multiSelectionPivot.cx, cy: multiSelectionPivot.cy }
    : null;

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

  const getPointerWorldMm = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return null;
    const pointer = stage.getPointerPosition();
    if (!pointer) return null;
    return {
      x: (pointer.x - stagePos.x) / scale,
      y: (pointer.y - stagePos.y) / scale,
    };
  }, [scale, stagePos.x, stagePos.y]);

  const layersListening =
    !isPanTool &&
    !isRulerTool &&
    !isZoneTool &&
    !isDimensionTool &&
    !isPolygonTool &&
    !isShapeDrawTool &&
    !isExportCropTool;

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : isSpaceDown || isPanTool
      ? 'cursor-grab'
      : activeTool === 'calibrate' ||
          isRulerTool ||
          isFloorPlanEraseTool ||
          isZoneTool ||
          isDimensionTool ||
          isPolygonTool ||
          isShapeDrawTool ||
          isExportCropTool
        ? 'cursor-crosshair'
        : 'cursor-default';

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => {
        if (
          isRulerTool ||
          isZoneTool ||
          isDimensionTool ||
          isPolygonTool ||
          isShapeDrawTool ||
          isExportCropTool
        ) {
          e.preventDefault();
          if (isRulerTool) ruler.clearRulerMeasureOnCancel();
          drawing.cancelDraftsOnContextMenu(isExportCropTool);
        }
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('application/x-layouter-template-id')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={handleDrop}
      className={`flex-1 relative bg-slate-50 rounded-lg border-2 border-slate-400/80 shadow-inner overflow-hidden ${cursorClass}`}
    >
      <CanvasTopBanners
        activeTool={activeTool}
        isRulerTool={isRulerTool}
        isExportCropTool={isExportCropTool}
        isShapeDrawTool={isShapeDrawTool}
        isPolygonTool={isPolygonTool}
        isDimensionTool={isDimensionTool}
        isZoneTool={isZoneTool}
        fpVisible={fpVisible}
        hasFloorPlanImg={Boolean(floorPlanImg)}
        hasFloorPlanPxPerMm={Boolean(fp.pxPerMm)}
        rulerFloorPlanMode={ruler.rulerFloorPlanMode}
        onChangeRulerFloorPlanMode={ruler.changeRulerFloorPlanMode}
        polyDraftCount={drawing.polyDraftPoints.length}
        hasDimDraftStart={Boolean(drawing.dimDraftStart)}
        activeZoneDef={activeZoneDef}
        calibrationPointCount={calibrationPoints.length}
        editingGroup={editingGroup}
        onExitGroupEdit={exitGroupEdit}
        isAltDown={isAltDown}
        snapEnabled={snapEnabled}
      />

      <Stage
        ref={stageRef}
        width={stageSize.width}
        height={stageSize.height}
        x={stagePos.x}
        y={stagePos.y}
        scaleX={scale}
        scaleY={scale}
        onWheel={handleWheel}
        onMouseDown={handleStageMouseDown}
        onMouseMove={handleStageMouseMove}
        onMouseUp={handleStageMouseUp}
        onMouseLeave={() => {
          zoneBrush.hideBrushCursorsOnLeave();
          ruler.clearRulerAutoOnLeave();
          handleStageMouseUp();
        }}
      >
        <BackgroundLayer
          fp={fp}
          fpVisible={fpVisible}
          fpLocked={fpLocked}
          fpWidthMm={fpWidthMm}
          fpHeightMm={fpHeightMm}
          processedFloorPlanImg={processedFloorPlanImg}
          isTimeMachinePreview={isTimeMachinePreview}
          activeTool={activeTool}
          isSpaceDown={isSpaceDown}
          isPanning={isPanning}
          updateFloorPlanSettings={updateFloorPlanSettings}
          showGrid={showGrid}
          gridOpacity={gridOpacity}
          gridLineStepMm={gridLineStepMm}
          scale={scale}
          stagePos={stagePos}
          stageSize={stageSize}
          visibleZonesData={visibleZonesData}
          zonesOpacity={zonesOpacity}
        />

        <UnderlayShapesLayer
          nodeRefs={nodeRefs}
          listening={layersListening}
          scale={scale}
          activeTool={activeTool}
          isSpaceDown={isSpaceDown}
          layers={project.layers}
          floorplanPolygons={floorplanPolygons}
          visibleWorkstations={visibleWorkstations}
          selectedPolygonSet={selectedPolygonSet}
          selectedPolygonIds={selectedPolygonIds}
          selectedItemIds={selectedItemIds}
          selectPolygon={selectPolygon}
          togglePolygonSelection={togglePolygonSelection}
          startMultiDragSession={multiDrag.startMultiDragSession}
          applyMultiDragDelta={multiDrag.applyMultiDragDelta}
          finishMultiDragSession={multiDrag.finishMultiDragSession}
          updatePolygon={updatePolygon}
          pushHistorySnapshot={pushHistorySnapshot}
          snapPointForDimension={snap.snapPointForDimension}
          updatePolygonVertex={updatePolygonVertex}
          insertPolygonVertex={insertPolygonVertex}
          removePolygonVertex={removePolygonVertex}
          getPointerWorldMm={getPointerWorldMm}
        />

        <ItemsLayer
          nodeRefs={nodeRefs}
          dragSessionRef={multiDrag.dragSessionRef}
          listening={layersListening}
          scale={scale}
          activeTool={activeTool}
          isSpaceDown={isSpaceDown}
          isTimeMachinePreview={isTimeMachinePreview}
          showClearance={showClearance}
          editingGroupId={editingGroupId}
          layers={project.layers}
          visibleItems={visibleItems}
          selectedSet={selectedSet}
          selectedItemIds={selectedItemIds}
          resolveTemplate={resolveTemplate}
          selectItems={selectItems}
          selectItemWithGroupExpansion={selectItemWithGroupExpansion}
          enterGroupEdit={enterGroupEdit}
          updateItem={updateItem}
          pushHistorySnapshot={pushHistorySnapshot}
          computeSnappedPosition={snap.computeSnappedPosition}
          startMultiDragSession={multiDrag.startMultiDragSession}
          applyMultiDragDelta={multiDrag.applyMultiDragDelta}
          finishMultiDragSession={multiDrag.finishMultiDragSession}
          onSingleRotateStart={rotation.handleSingleRotateStart}
          onSingleRotateMove={rotation.handleSingleRotateMove}
          onSingleRotateEnd={rotation.handleSingleRotateEnd}
        />

        <ForegroundLayer
          nodeRefs={nodeRefs}
          listening={layersListening}
          scale={scale}
          activeTool={activeTool}
          isSpaceDown={isSpaceDown}
          isTimeMachinePreview={isTimeMachinePreview}
          layers={project.layers}
          photoAssets={project.photoAssets}
          foregroundPolygons={foregroundPolygons}
          visibleZonesData={visibleZonesData}
          visibleWorkstations={visibleWorkstations}
          visibleDimensions={visibleDimensions}
          visibleAnnotations={visibleAnnotations}
          visiblePhotos={visiblePhotos}
          selectedPolygonSet={selectedPolygonSet}
          selectedPolygonIds={selectedPolygonIds}
          selectedItemIds={selectedItemIds}
          selectedDimensionId={selectedDimensionId}
          selectedAnnotationId={selectedAnnotationId}
          selectedPhotoId={selectedPhotoId}
          multiSelectionPivot={multiSelectionPivot}
          selectPolygon={selectPolygon}
          togglePolygonSelection={togglePolygonSelection}
          selectWorkstation={selectWorkstation}
          enterGroupEdit={enterGroupEdit}
          selectDimension={selectDimension}
          selectAnnotation={selectAnnotation}
          selectPhoto={selectPhoto}
          updatePolygon={updatePolygon}
          updatePolygonVertex={updatePolygonVertex}
          insertPolygonVertex={insertPolygonVertex}
          removePolygonVertex={removePolygonVertex}
          updateZoneDef={updateZoneDef}
          updateWorkstation={updateWorkstation}
          updateDimension={updateDimension}
          updateAnnotation={updateAnnotation}
          updatePhoto={updatePhoto}
          pushHistorySnapshot={pushHistorySnapshot}
          snapPointForDimension={snap.snapPointForDimension}
          startMultiDragSession={multiDrag.startMultiDragSession}
          applyMultiDragDelta={multiDrag.applyMultiDragDelta}
          finishMultiDragSession={multiDrag.finishMultiDragSession}
          getPointerWorldMm={getPointerWorldMm}
          onMultiRotateStart={rotation.handleMultiRotateStart}
          onMultiRotateMove={rotation.handleMultiRotateMove}
          onMultiRotateEnd={rotation.handleMultiRotateEnd}
        />

        <OverlayLayer
          nodeRefs={nodeRefs}
          scale={scale}
          stagePos={stagePos}
          stageSize={stageSize}
          activeTool={activeTool}
          isSpaceDown={isSpaceDown}
          isPanning={isPanning}
          isRulerTool={isRulerTool}
          showLiveDragDistances={showLiveDragDistances}
          isFloorPlanEraseTool={isFloorPlanEraseTool}
          isZoneTool={isZoneTool}
          isDimensionTool={isDimensionTool}
          isPolygonTool={isPolygonTool}
          dimensionColor={dimensionColor}
          floorPlanEraserSizeMm={floorPlanEraserSizeMm}
          zoneBrushRadiusCells={zoneBrushRadiusCells}
          zoneCellSizeMm={project.zones.cellSizeMm}
          activeZoneDef={activeZoneDef}
          snapGuides={snap.snapGuides}
          marquee={drawing.marquee}
          calibrationPoints={calibrationPoints}
          cropDraft={drawing.cropDraft}
          shapeDraft={drawing.shapeDraft}
          polyDraftPoints={drawing.polyDraftPoints}
          polyHoverPt={drawing.polyHoverPt}
          dimDraftStart={drawing.dimDraftStart}
          dimHoverSnap={drawing.dimHoverSnap}
        />
      </Stage>

      <CanvasHudFooter
        isTimeMachinePreview={isTimeMachinePreview}
        scaleBar={scaleBar}
        coordContainerRef={coordContainerRef}
        coordTextRef={coordTextRef}
      />
    </div>
  );
});

CanvasStage.displayName = 'CanvasStage';
