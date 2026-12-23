import React, { useImperativeHandle, useMemo, useRef } from 'react';
import { Stage } from 'react-konva';
import Konva from 'konva';

// Verhindert, dass Konva bei Mittel- oder Rechtsklick Shapes/Grundriss zieht (nur Linksklick)
Konva.dragButtons = [0];

import { useLayoutStore } from '../store/useLayoutStore';
import { formatLengthMm } from '../utils/units';
import type { RulerAutoResult } from '../utils/rulerGeometry';
import type {
  CanvasNodeRefs,
  CanvasStageHandle,
  DragRulerState,
  RulerMeasureState,
  WsBoundsEntry,
} from './canvas/types';
import { useCanvasViewport } from './canvas/useCanvasViewport';
import { useCanvasSceneData } from './canvas/useCanvasSceneData';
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
  const clearMarqueeRef = useRef<() => void>(() => {});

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

  const viewport = useCanvasViewport({
    containerRef,
    stageRef,
    floorPlanImageDataUrl: project.floorPlan.imageDataUrl,
    isZoneTool,
    zoneBrushRadiusCells,
    setZoneBrushRadiusCells,
    onWindowBlurExtra: () => clearMarqueeRef.current(),
  });

  useImperativeHandle(
    ref,
    () => ({
      resetView: viewport.resetView,
      getViewportCenterMm: viewport.getViewportCenterMm,
    }),
    [viewport.resetView, viewport.getViewportCenterMm],
  );

  const scene = useCanvasSceneData({
    project,
    floorPlanImg: viewport.floorPlanImg,
    selectedItemIds,
    selectedPolygonIds,
    editingGroupId,
    activeZoneId,
    showClearance,
    scale: viewport.scale,
    resolveTemplate,
  });

  // Basis-Positionen der Arbeitsplatz-Rahmen, -Labels & Dreh-Pivot aktuell halten (Zero-Render Multi-Drag/Rotate)
  wsBoundsMapRef.current.clear();
  for (const entry of scene.visibleWorkstations) {
    wsBoundsMapRef.current.set(entry.ws.id, {
      borderX: entry.bounds.minX - 120,
      borderY: entry.bounds.minY - 120,
      labelX: entry.bounds.centerX + entry.ws.labelOffset.x,
      labelY: entry.bounds.centerY + entry.ws.labelOffset.y,
    });
  }
  pivotBaseRef.current = scene.multiSelectionPivot
    ? { cx: scene.multiSelectionPivot.cx, cy: scene.multiSelectionPivot.cy }
    : null;

  // Modulare Interaktions-Hooks (alle hochfrequenten Pfade 100 % Zero-Render)
  const snap = useSnapGuides({
    scale: viewport.scale,
    snapEnabled,
    isAltDown: viewport.isAltDown,
    polygonAngleSnap,
    showClearance,
    gridSizeMm,
    projectItems: project.items,
    visibleItems: scene.visibleItems,
    visiblePolygons: scene.visiblePolygons,
    resolveTemplate,
  });

  const ruler = useRulerInteraction({
    nodeRefs,
    isRulerTool,
    showLiveDragDistances,
    showClearance,
    scale: viewport.scale,
    floorPlan: project.floorPlan,
    processedFloorPlanImg: scene.processedFloorPlanImg,
    layers: project.layers,
    visibleItems: scene.visibleItems,
    visiblePolygons: scene.visiblePolygons,
    resolveTemplate,
    snapPointForDimension: snap.snapPointForDimension,
  });

  const multiDrag = useMultiDragSession({
    nodeRefs,
    visibleItems: scene.visibleItems,
    visiblePolygons: scene.visiblePolygons,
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
    scale: viewport.scale,
    stagePos: viewport.stagePos,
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
    scale: viewport.scale,
    floorPlan: project.floorPlan,
    layers: project.layers,
    workstations: project.workstations,
    visibleItems: scene.visibleItems,
    visiblePolygons: scene.visiblePolygons,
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

  clearMarqueeRef.current = drawing.clearMarquee;

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const isMiddle = e.evt.button === 1;
    const isPanLeft = (viewport.isSpaceDown || isPanTool) && e.evt.button === 0;
    if (isMiddle || isPanLeft) {
      e.evt.preventDefault();
      viewport.startPan(e.evt.clientX, e.evt.clientY);
      return;
    }

    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const xMm = (pointer.x - viewport.stagePos.x) / viewport.scale;
    const yMm = (pointer.y - viewport.stagePos.y) / viewport.scale;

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
      if (editingGroupId) exitGroupEdit();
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
    if (viewport.movePan(e.evt.clientX, e.evt.clientY)) return;

    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const xMm = (pointer.x - viewport.stagePos.x) / viewport.scale;
    const yMm = (pointer.y - viewport.stagePos.y) / viewport.scale;

    // Zero-Render Update der Koordinatenanzeige im DOM
    if (coordTextRef.current) {
      coordTextRef.current.textContent = `X: ${formatLengthMm(Math.round(xMm), 'm')} · Y: ${formatLengthMm(Math.round(yMm), 'm')}`;
    }
    if (coordContainerRef.current && coordContainerRef.current.style.display === 'none') {
      coordContainerRef.current.style.display = '';
    }

    if (isRulerTool && !viewport.isSpaceDown && !viewport.isPanning) {
      ruler.handleRulerMouseMove(xMm, yMm, e.evt.shiftKey);
      return;
    }

    if (isFloorPlanEraseTool && !viewport.isSpaceDown && !viewport.isPanning) {
      if (zoneBrush.handleFloorPlanEraseMouseMove(xMm, yMm)) return;
    }

    if (isZoneTool && !viewport.isSpaceDown && !viewport.isPanning) {
      zoneBrush.updateZoneCursor(xMm, yMm);
    }

    if (zoneBrush.handleZoneStrokeMouseMove(xMm, yMm)) return;

    drawing.handleDrawingMouseMove(xMm, yMm, e.evt.shiftKey);
  };

  const handleStageMouseUp = () => {
    if (zoneBrush.handleFloorPlanEraseMouseUp()) return;
    if (ruler.handleRulerMouseUp()) return;
    if (drawing.handleShapeOrCropMouseUp()) return;

    zoneBrush.finishZoneStroke();
    viewport.stopPan();
    drawing.finishMarquee();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const templateId = e.dataTransfer.getData('application/x-layouter-template-id');
    if (!templateId || !containerRef.current) return;
    e.preventDefault();
    const rect = containerRef.current.getBoundingClientRect();
    let xMm = (e.clientX - rect.left - viewport.stagePos.x) / viewport.scale;
    let yMm = (e.clientY - rect.top - viewport.stagePos.y) / viewport.scale;
    if (snapEnabled && !viewport.isAltDown) {
      xMm = Math.round(xMm / gridSizeMm) * gridSizeMm;
      yMm = Math.round(yMm / gridSizeMm) * gridSizeMm;
    }
    useLayoutStore.getState().requestObjectLayerAction(() => {
      placeItem(templateId, xMm, yMm);
    });
  };

  const layersListening =
    !isPanTool &&
    !isRulerTool &&
    !isZoneTool &&
    !isDimensionTool &&
    !isPolygonTool &&
    !isShapeDrawTool &&
    !isExportCropTool;

  const cursorClass = viewport.isPanning
    ? 'cursor-grabbing'
    : viewport.isSpaceDown || isPanTool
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
        fpVisible={scene.fpVisible}
        hasFloorPlanImg={Boolean(viewport.floorPlanImg)}
        hasFloorPlanPxPerMm={Boolean(scene.fp.pxPerMm)}
        rulerFloorPlanMode={ruler.rulerFloorPlanMode}
        onChangeRulerFloorPlanMode={ruler.changeRulerFloorPlanMode}
        polyDraftCount={drawing.polyDraftPoints.length}
        hasDimDraftStart={Boolean(drawing.dimDraftStart)}
        activeZoneDef={scene.activeZoneDef}
        calibrationPointCount={calibrationPoints.length}
        editingGroup={scene.editingGroup}
        onExitGroupEdit={exitGroupEdit}
        isAltDown={viewport.isAltDown}
        snapEnabled={snapEnabled}
      />

      <Stage
        ref={stageRef}
        width={viewport.stageSize.width}
        height={viewport.stageSize.height}
        x={viewport.stagePos.x}
        y={viewport.stagePos.y}
        scaleX={viewport.scale}
        scaleY={viewport.scale}
        onWheel={viewport.handleWheel}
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
          fp={scene.fp}
          fpVisible={scene.fpVisible}
          fpLocked={scene.fpLocked}
          fpWidthMm={scene.fpWidthMm}
          fpHeightMm={scene.fpHeightMm}
          processedFloorPlanImg={scene.processedFloorPlanImg}
          isTimeMachinePreview={isTimeMachinePreview}
          activeTool={activeTool}
          isSpaceDown={viewport.isSpaceDown}
          isPanning={viewport.isPanning}
          updateFloorPlanSettings={updateFloorPlanSettings}
          showGrid={showGrid}
          gridOpacity={gridOpacity}
          gridLineStepMm={gridLineStepMm}
          scale={viewport.scale}
          stagePos={viewport.stagePos}
          stageSize={viewport.stageSize}
          visibleZonesData={scene.visibleZonesData}
          zonesOpacity={zonesOpacity}
        />

        <UnderlayShapesLayer
          nodeRefs={nodeRefs}
          listening={layersListening}
          scale={viewport.scale}
          activeTool={activeTool}
          isSpaceDown={viewport.isSpaceDown}
          layers={project.layers}
          floorplanPolygons={scene.floorplanPolygons}
          visibleWorkstations={scene.visibleWorkstations}
          selectedPolygonSet={scene.selectedPolygonSet}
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
          getPointerWorldMm={viewport.getPointerWorldMm}
        />

        <ItemsLayer
          nodeRefs={nodeRefs}
          dragSessionRef={multiDrag.dragSessionRef}
          listening={layersListening}
          scale={viewport.scale}
          activeTool={activeTool}
          isSpaceDown={viewport.isSpaceDown}
          isTimeMachinePreview={isTimeMachinePreview}
          showClearance={showClearance}
          editingGroupId={editingGroupId}
          layers={project.layers}
          visibleItems={scene.visibleItems}
          selectedSet={scene.selectedSet}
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
          scale={viewport.scale}
          activeTool={activeTool}
          isSpaceDown={viewport.isSpaceDown}
          isTimeMachinePreview={isTimeMachinePreview}
          layers={project.layers}
          photoAssets={project.photoAssets}
          foregroundPolygons={scene.foregroundPolygons}
          visibleZonesData={scene.visibleZonesData}
          visibleWorkstations={scene.visibleWorkstations}
          visibleDimensions={scene.visibleDimensions}
          visibleAnnotations={scene.visibleAnnotations}
          visiblePhotos={scene.visiblePhotos}
          selectedPolygonSet={scene.selectedPolygonSet}
          selectedPolygonIds={selectedPolygonIds}
          selectedItemIds={selectedItemIds}
          selectedDimensionId={selectedDimensionId}
          selectedAnnotationId={selectedAnnotationId}
          selectedPhotoId={selectedPhotoId}
          multiSelectionPivot={scene.multiSelectionPivot}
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
          getPointerWorldMm={viewport.getPointerWorldMm}
          onMultiRotateStart={rotation.handleMultiRotateStart}
          onMultiRotateMove={rotation.handleMultiRotateMove}
          onMultiRotateEnd={rotation.handleMultiRotateEnd}
        />

        <OverlayLayer
          nodeRefs={nodeRefs}
          scale={viewport.scale}
          stagePos={viewport.stagePos}
          stageSize={viewport.stageSize}
          activeTool={activeTool}
          isSpaceDown={viewport.isSpaceDown}
          isPanning={viewport.isPanning}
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
          activeZoneDef={scene.activeZoneDef}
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
        scaleBar={scene.scaleBar}
        coordContainerRef={coordContainerRef}
        coordTextRef={coordTextRef}
      />
    </div>
  );
});

CanvasStage.displayName = 'CanvasStage';
