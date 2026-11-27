import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Stage,
  Layer as KonvaLayer,
  Rect,
  Ellipse,
  Line,
  Group,
  Circle,
  Text,
  Shape,
  Image as KonvaImage,
} from 'react-konva';
import type Konva from 'konva';
import { useLayoutStore } from '../store/useLayoutStore';
import {
  getPartsBounds,
  getPolygonTransformedPoints,
  getWorldBoundsForParts,
} from '../utils/geometry';
import { formatLengthMm, normalizeAngleDeg } from '../utils/units';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  getLayerEffectiveOpacity,
  getLayerZOrderMap,
  isLayerEffectivelyLocked,
  isLayerEffectivelyVisible,
} from '../utils/layerTree';
import {
  computeSingleZoneStats,
  getBrushCellsAlongSegment,
  renderRasterZoneToOffscreenCanvas,
} from '../utils/zoneCanvas';
import { DimensionLineShape } from './DimensionLineShape';
import { AnnotationShape } from './AnnotationShape';

export interface CanvasStageHandle {
  resetView: () => void;
  getViewportCenterMm: () => { x: number; y: number };
}

interface SnapGuide {
  orientation: 'v' | 'h';
  pos: number;
}

interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const MIN_SCALE = 0.004;
const MAX_SCALE = 1.5;
const DEFAULT_SCALE = 0.05;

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

  // Rahmen-Auswahl (Marquee)
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);

  // Live-Versatz beim gemeinsamen Ziehen mehrerer Objekte / eines Arbeitsplatzes
  const [multiDrag, setMultiDrag] = useState<{
    anchorId: string;
    dx: number;
    dy: number;
  } | null>(null);

  // Live-Winkel tracking beim Drehen einer Mehrfachauswahl / Gruppe
  const lastGroupRotateAngleRef = useRef<number | null>(null);

  // Zonen-Malen State (Ref für flüssige Segment-Interpolation ohne Re-Render-Lag)
  const zoneStrokeRef = useRef<{
    active: boolean;
    mode: 'paint' | 'erase';
    lastXMm: number;
    lastYMm: number;
  } | null>(null);

  // Maßlinie im Zeichnen (Startpunkt + aktueller Fangpunkt)
  const [dimDraftStart, setDimDraftStart] = useState<{ x: number; y: number } | null>(null);
  const [dimHoverSnap, setDimHoverSnap] = useState<{ x: number; y: number; snappedToObj: boolean } | null>(null);

  // Druckausschnitt aufziehen (export-area Tool)
  const [cropDraft, setCropDraft] = useState<MarqueeRect | null>(null);

  const [cursorMm, setCursorMm] = useState<{ x: number; y: number } | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [floorPlanImg, setFloorPlanImg] = useState<HTMLImageElement | null>(null);

  const project = useLayoutStore((s) => s.project);
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
  const selectedAnnotationId = useLayoutStore((s) => s.selectedAnnotationId);
  const editingGroupId = useLayoutStore((s) => s.editingGroupId);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const activeZoneId = useLayoutStore((s) => s.activeZoneId);
  const zoneBrushRadiusCells = useLayoutStore((s) => s.zoneBrushRadiusCells);
  const calibrationPoints = useLayoutStore((s) => s.calibrationPoints);
  const showClearance = useLayoutStore((s) => s.showClearance);
  const snapEnabled = useLayoutStore((s) => s.snapEnabled);
  const gridSizeMm = useLayoutStore((s) => s.gridSizeMm);
  const showGrid = useLayoutStore((s) => s.showGrid);
  const gridOpacity = useLayoutStore((s) => s.gridOpacity);
  const gridLineStepMm = useLayoutStore((s) => s.gridLineStepMm);

  const selectItems = useLayoutStore((s) => s.selectItems);
  const selectDimension = useLayoutStore((s) => s.selectDimension);
  const selectAnnotation = useLayoutStore((s) => s.selectAnnotation);
  const addDimension = useLayoutStore((s) => s.addDimension);
  const updateDimension = useLayoutStore((s) => s.updateDimension);
  const updateAnnotation = useLayoutStore((s) => s.updateAnnotation);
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

  const isPanTool = activeTool === 'pan';
  const isZoneTool = activeTool === 'zone-paint' || activeTool === 'zone-erase';
  const isDimensionTool = activeTool === 'dimension';
  const isExportCropTool = activeTool === 'export-area';
  const zonesOpacity = project.zones.opacity ?? 0.38;

  // Entwurf zurücksetzen wenn Maßlinien-Werkzeug verlassen wird
  useEffect(() => {
    if (!isDimensionTool) {
      setDimDraftStart(null);
      setDimHoverSnap(null);
    }
  }, [isDimensionTool]);

  const selectedSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);

  // Sichtbare Items (nach Ebenen-Baum gefiltert und nach Z-Reihenfolge sortiert)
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

  // Sichtbare Maßlinien (rein über Ebenen-Logik!)
  const visibleDimensions = useMemo(() => {
    return project.dimensions
      .filter((d) => isLayerEffectivelyVisible(d.layerId, project.layers))
      .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0));
  }, [layerZOrder, project.dimensions, project.layers]);

  // Sichtbare Beschriftungen / Kommentare / Sprechblasen (rein über Ebenen-Logik!)
  const visibleAnnotations = useMemo(() => {
    return (project.annotations ?? [])
      .filter((a) => isLayerEffectivelyVisible(a.layerId, project.layers))
      .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0));
  }, [layerZOrder, project.annotations, project.layers]);

  // Punkt-Snapping für Maßlinien (Ecken & Kantenmittelpunkte aller sichtbaren Objekte + Shift-Ortho + Raster)
  const snapPointForDimension = useCallback(
    (
      rawX: number,
      rawY: number,
      anchorPt: { x: number; y: number } | null,
      shiftKey: boolean,
    ): { x: number; y: number; snappedToObj: boolean } => {
      let x = rawX;
      let y = rawY;

      // Shift sperrt auf 0° / 45° / 90° relativ zum Ankerpunkt
      if (shiftKey && anchorPt) {
        const dx = rawX - anchorPt.x;
        const dy = rawY - anchorPt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.001) {
          const angle = Math.atan2(dy, dx);
          const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
          x = anchorPt.x + Math.cos(snappedAngle) * dist;
          y = anchorPt.y + Math.sin(snappedAngle) * dist;
        }
      }

      if (!snapEnabled || isAltDown) {
        return { x: Math.round(x), y: Math.round(y), snappedToObj: false };
      }

      const thresholdMm = 11 / scale;
      let bestDist = thresholdMm;
      let bestPt: { x: number; y: number } | null = null;

      for (const it of visibleItems) {
        const tpl = resolveTemplate(it.templateId);
        if (!tpl) continue;
        const partsToSnap = showClearance
          ? tpl.parts
          : tpl.parts.filter((p) => p.role === 'body');

        const rad = (it.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        for (const p of partsToSnap) {
          const ptsLocal: [number, number][] = [];
          if (p.kind === 'polygon' && p.points && p.points.length >= 6) {
            const tPts = getPolygonTransformedPoints(p);
            for (let i = 0; i < tPts.length; i += 2) {
              ptsLocal.push([tPts[i], tPts[i + 1]]);
            }
          } else {
            ptsLocal.push(
              [p.x, p.y],
              [p.x + p.width, p.y],
              [p.x + p.width, p.y + p.height],
              [p.x, p.y + p.height],
              [p.x + p.width / 2, p.y],
              [p.x + p.width / 2, p.y + p.height],
              [p.x, p.y + p.height / 2],
              [p.x + p.width, p.y + p.height / 2],
            );
          }
          for (const [lx, ly] of ptsLocal) {
            const wx = it.x + lx * cos - ly * sin;
            const wy = it.y + lx * sin + ly * cos;
            const d = Math.hypot(wx - x, wy - y);
            if (d < bestDist) {
              bestDist = d;
              bestPt = { x: Math.round(wx), y: Math.round(wy) };
            }
          }
        }
      }

      // Auch an Ecken & Wandmitten skizzierter Grundriss-Räume einrasten
      const fpShapes = project.floorPlan.shapes;
      if (
        fpShapes &&
        fpShapes.length > 0 &&
        isLayerEffectivelyVisible(ROOT_FLOORPLAN_LAYER_ID, project.layers)
      ) {
        for (const s of fpShapes) {
          const pts: [number, number][] = [
            [s.x, s.y],
            [s.x + s.width, s.y],
            [s.x + s.width, s.y + s.height],
            [s.x, s.y + s.height],
            [s.x + s.width / 2, s.y],
            [s.x + s.width / 2, s.y + s.height],
            [s.x, s.y + s.height / 2],
            [s.x + s.width, s.y + s.height / 2],
          ];
          for (const [wx, wy] of pts) {
            const d = Math.hypot(wx - x, wy - y);
            if (d < bestDist) {
              bestDist = d;
              bestPt = { x: Math.round(wx), y: Math.round(wy) };
            }
          }
        }
      }

      if (bestPt) {
        return { x: bestPt.x, y: bestPt.y, snappedToObj: true };
      }

      // Falls Shift aktiv: Ortho-Linie beibehalten und nur sanft auf 1 cm runden
      if (shiftKey && anchorPt) {
        return {
          x: Math.round(x / 10) * 10,
          y: Math.round(y / 10) * 10,
          snappedToObj: false,
        };
      }

      // Sonst feines halbes Raster (z. B. 5 cm)
      const step = Math.max(10, Math.round(gridSizeMm / 2));
      return {
        x: Math.round(x / step) * step,
        y: Math.round(y / step) * step,
        snappedToObj: false,
      };
    },
    [
      gridSizeMm,
      isAltDown,
      project.floorPlan.shapes,
      project.layers,
      resolveTemplate,
      scale,
      showClearance,
      snapEnabled,
      visibleItems,
    ],
  );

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
      setMarquee(null);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const resetView = useCallback(() => {
    const fp = useLayoutStore.getState().project.floorPlan;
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
    } else if (fp.shapes && fp.shapes.length > 0) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const s of fp.shapes) {
        minX = Math.min(minX, s.x);
        minY = Math.min(minY, s.y);
        maxX = Math.max(maxX, s.x + s.width);
        maxY = Math.max(maxY, s.y + s.height);
      }
      const wMm = Math.max(1000, maxX - minX);
      const hMm = Math.max(1000, maxY - minY);
      const fitScale = Math.min(
        (stageSize.width - 100) / wMm,
        (stageSize.height - 100) / hMm,
      );
      const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, fitScale));
      setScale(clamped);
      setStagePos({
        x: (stageSize.width - wMm * clamped) / 2 - minX * clamped,
        y: (stageSize.height - hMm * clamped) / 2 - minY * clamped,
      });
    } else {
      setScale(DEFAULT_SCALE);
      setStagePos({
        x: stageSize.width / 2 - 5000 * DEFAULT_SCALE,
        y: stageSize.height / 2 - 3000 * DEFAULT_SCALE,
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

    // Zonen-Pinsel / Radiergummi (Rechtsklick radiert auch im Pinsel-Modus!)
    if (isZoneTool && (e.evt.button === 0 || e.evt.button === 2)) {
      const mode: 'paint' | 'erase' =
        activeTool === 'zone-erase' || e.evt.button === 2 ? 'erase' : 'paint';
      if (mode === 'paint' && !activeZoneId) return;

      pushHistorySnapshot();
      zoneStrokeRef.current = { active: true, mode, lastXMm: xMm, lastYMm: yMm };
      const keys = getBrushCellsAlongSegment(
        xMm,
        yMm,
        xMm,
        yMm,
        project.zones.cellSizeMm,
        zoneBrushRadiusCells,
      );
      paintZoneCells(keys, mode === 'paint' ? activeZoneId : null);
      return;
    }

    // Druckausschnitt aufziehen
    if (isExportCropTool && e.evt.button === 0) {
      setCropDraft({ x1: xMm, y1: yMm, x2: xMm, y2: yMm });
      return;
    }

    // Maßlinien-Werkzeug (2 Punkte anklicken)
    if (isDimensionTool && e.evt.button === 0) {
      const snapped = snapPointForDimension(xMm, yMm, dimDraftStart, e.evt.shiftKey);
      if (!dimDraftStart) {
        setDimDraftStart({ x: snapped.x, y: snapped.y });
      } else {
        addDimension(dimDraftStart.x, dimDraftStart.y, snapped.x, snapped.y);
        setDimDraftStart(null);
      }
      return;
    }

    if (activeTool === 'calibrate' && e.evt.button === 0) {
      const fp = project.floorPlan;
      if (!fp.pxPerMm) return;
      const xPx = (xMm - fp.offsetX) * fp.pxPerMm;
      const yPx = (yMm - fp.offsetY) * fp.pxPerMm;
      addCalibrationPoint({ xMm, yMm, xPx, yPx });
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
      }
      setMarquee({ x1: xMm, y1: yMm, x2: xMm, y2: yMm });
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

    if (stage) {
      const pointer = stage.getPointerPosition();
      if (pointer) {
        const xMm = (pointer.x - stagePos.x) / scale;
        const yMm = (pointer.y - stagePos.y) / scale;
        setCursorMm({ x: Math.round(xMm), y: Math.round(yMm) });

        if (zoneStrokeRef.current?.active) {
          const stroke = zoneStrokeRef.current;
          const keys = getBrushCellsAlongSegment(
            stroke.lastXMm,
            stroke.lastYMm,
            xMm,
            yMm,
            project.zones.cellSizeMm,
            zoneBrushRadiusCells,
          );
          stroke.lastXMm = xMm;
          stroke.lastYMm = yMm;
          paintZoneCells(keys, stroke.mode === 'paint' ? activeZoneId : null);
          return;
        }

        if (cropDraft) {
          setCropDraft((prev) => (prev ? { ...prev, x2: xMm, y2: yMm } : null));
          return;
        }

        if (isDimensionTool) {
          const snapped = snapPointForDimension(xMm, yMm, dimDraftStart, e.evt.shiftKey);
          setDimHoverSnap(snapped);
          return;
        }

        if (marquee) {
          setMarquee((prev) => (prev ? { ...prev, x2: xMm, y2: yMm } : null));
        }
      }
    }
  };

  const handleStageMouseUp = () => {
    if (cropDraft) {
      const minX = Math.min(cropDraft.x1, cropDraft.x2);
      const maxX = Math.max(cropDraft.x1, cropDraft.x2);
      const minY = Math.min(cropDraft.y1, cropDraft.y2);
      const maxY = Math.max(cropDraft.y1, cropDraft.y2);
      setCropDraft(null);
      if (maxX - minX >= 300 && maxY - minY >= 300) {
        setExportCropRect({
          x: Math.round(minX),
          y: Math.round(minY),
          width: Math.round(maxX - minX),
          height: Math.round(maxY - minY),
        });
        openExportModal();
      }
      return;
    }

    if (zoneStrokeRef.current?.active) {
      zoneStrokeRef.current = null;
    }

    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
    }

    if (marquee) {
      const minX = Math.min(marquee.x1, marquee.x2);
      const maxX = Math.max(marquee.x1, marquee.x2);
      const minY = Math.min(marquee.y1, marquee.y2);
      const maxY = Math.max(marquee.y1, marquee.y2);

      // Nur als Rahmen-Auswahl werten, wenn wirklich gezogen wurde (> 5 px)
      if ((maxX - minX) * scale > 5 || (maxY - minY) * scale > 5) {
        const hitIds = new Set<string>();
        for (const it of visibleItems) {
          if (isLayerEffectivelyLocked(it.layerId, project.layers)) continue;
          const tpl = resolveTemplate(it.templateId);
          if (!tpl) continue;
          const body = tpl.parts.filter((p) => p.role === 'body');
          const b = getWorldBoundsForParts(body.length > 0 ? body : tpl.parts, it.x, it.y, it.rotation);
          const intersects =
            b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY;
          if (intersects) {
            if (it.groupId && editingGroupId !== it.groupId) {
              const grp = project.workstations.find((w) => w.id === it.groupId);
              if (grp) grp.itemIds.forEach((gid) => hitIds.add(gid));
              else hitIds.add(it.id);
            } else {
              hitIds.add(it.id);
            }
          }
        }
        selectItems(Array.from(hitIds));
      }
      setMarquee(null);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const templateId = e.dataTransfer.getData('application/x-layouter-template-id');
    if (!templateId || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;
    let xMm = (clientX - stagePos.x) / scale;
    let yMm = (clientY - stagePos.y) / scale;
    if (snapEnabled && !isAltDown) {
      xMm = Math.round(xMm / gridSizeMm) * gridSizeMm;
      yMm = Math.round(yMm / gridSizeMm) * gridSizeMm;
    }
    placeItem(templateId, xMm, yMm);
  };

  // Dynamisches Raster (über dem Grundriss, komplett abschaltbar, mit wählbarem Abstand & Deckkraft)
  const gridLines = useMemo(() => {
    if (!showGrid || gridOpacity <= 0.001) return [];

    const worldLeft = -stagePos.x / scale;
    const worldTop = -stagePos.y / scale;
    const worldRight = (stageSize.width - stagePos.x) / scale;
    const worldBottom = (stageSize.height - stagePos.y) / scale;

    // Nutzer-Abstand respektieren; nur vergröbern, falls extrem weit herausgezoomt (< 10 px Linienabstand)
    let step = gridLineStepMm;
    while (step * scale < 10) {
      step *= 2;
    }

    const majorStep = step < 1000 ? 1000 : step * 5;
    const startX = Math.floor(worldLeft / step) * step;
    const endX = Math.ceil(worldRight / step) * step;
    const startY = Math.floor(worldTop / step) * step;
    const endY = Math.ceil(worldBottom / step) * step;

    const lines: { points: number[]; major: boolean }[] = [];
    for (let x = startX; x <= endX; x += step) {
      lines.push({
        points: [x, worldTop, x, worldBottom],
        major: Math.abs(x % majorStep) < 0.01,
      });
    }
    for (let y = startY; y <= endY; y += step) {
      lines.push({
        points: [worldLeft, y, worldRight, y],
        major: Math.abs(y % majorStep) < 0.01,
      });
    }
    return lines;
  }, [
    gridLineStepMm,
    gridOpacity,
    scale,
    showGrid,
    stagePos.x,
    stagePos.y,
    stageSize.height,
    stageSize.width,
  ]);

  // Snapping (Entscheidung 2a.1: moderat an Body- & Clearance-Kanten anderer nicht-mitbewegter Objekte + Raster)
  const computeSnappedPosition = useCallback(
    (itemId: string, rawX: number, rawY: number, itemRotation: number, movingIds: Set<string>) => {
      if (!snapEnabled || isAltDown) {
        setSnapGuides([]);
        return { x: Math.round(rawX), y: Math.round(rawY) };
      }

      const item = project.items.find((i) => i.id === itemId);
      const tpl = item ? resolveTemplate(item.templateId) : undefined;
      if (!item || !tpl) {
        return { x: Math.round(rawX), y: Math.round(rawY) };
      }

      const thresholdMm = 7 / scale;
      const activeParts = showClearance
        ? tpl.parts
        : tpl.parts.filter((p) => p.role === 'body');
      const myBounds = getWorldBoundsForParts(
        activeParts.length > 0 ? activeParts : tpl.parts,
        rawX,
        rawY,
        itemRotation,
      );

      const targetXs: number[] = [];
      const targetYs: number[] = [];

      for (const other of visibleItems) {
        if (movingIds.has(other.id)) continue;
        const otherTpl = resolveTemplate(other.templateId);
        if (!otherTpl) continue;

        const otherBody = otherTpl.parts.filter((p) => p.role === 'body');
        if (otherBody.length > 0) {
          const b = getWorldBoundsForParts(otherBody, other.x, other.y, other.rotation);
          targetXs.push(b.minX, b.maxX);
          targetYs.push(b.minY, b.maxY);
        }
        if (showClearance) {
          const otherClear = otherTpl.parts.filter((p) => p.role === 'clearance');
          if (otherClear.length > 0) {
            const c = getWorldBoundsForParts(otherClear, other.x, other.y, other.rotation);
            targetXs.push(c.minX, c.maxX);
            targetYs.push(c.minY, c.maxY);
          }
        }
      }

      // Auch an Wänden skizzierter Grundriss-Räume ausrichten
      if (
        project.floorPlan.shapes &&
        project.floorPlan.shapes.length > 0 &&
        isLayerEffectivelyVisible(ROOT_FLOORPLAN_LAYER_ID, project.layers)
      ) {
        for (const s of project.floorPlan.shapes) {
          targetXs.push(s.x, s.x + s.width);
          targetYs.push(s.y, s.y + s.height);
        }
      }

      let bestDx: number | null = null;
      let guideX: number | null = null;
      for (const mx of [myBounds.minX, myBounds.maxX]) {
        for (const tx of targetXs) {
          const d = tx - mx;
          if (Math.abs(d) <= thresholdMm && (bestDx === null || Math.abs(d) < Math.abs(bestDx))) {
            bestDx = d;
            guideX = tx;
          }
        }
      }

      let bestDy: number | null = null;
      let guideY: number | null = null;
      for (const my of [myBounds.minY, myBounds.maxY]) {
        for (const ty of targetYs) {
          const d = ty - my;
          if (Math.abs(d) <= thresholdMm && (bestDy === null || Math.abs(d) < Math.abs(bestDy))) {
            bestDy = d;
            guideY = ty;
          }
        }
      }

      const guides: SnapGuide[] = [];
      let finalX = rawX;
      let finalY = rawY;

      if (bestDx !== null && guideX !== null) {
        finalX = rawX + bestDx;
        guides.push({ orientation: 'v', pos: guideX });
      } else {
        finalX = Math.round(rawX / gridSizeMm) * gridSizeMm;
      }

      if (bestDy !== null && guideY !== null) {
        finalY = rawY + bestDy;
        guides.push({ orientation: 'h', pos: guideY });
      } else {
        finalY = Math.round(rawY / gridSizeMm) * gridSizeMm;
      }

      setSnapGuides(guides);
      return { x: Math.round(finalX), y: Math.round(finalY) };
    },
    [
      gridSizeMm,
      isAltDown,
      project.floorPlan.shapes,
      project.items,
      project.layers,
      resolveTemplate,
      scale,
      showClearance,
      snapEnabled,
      visibleItems,
    ],
  );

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
          const body = tpl.parts.filter((p) => p.role === 'body');
          const dx = multiDrag && selectedSet.has(it.id) && it.id !== multiDrag.anchorId ? multiDrag.dx : multiDrag && it.id === multiDrag.anchorId ? multiDrag.dx : 0;
          const dy = multiDrag && selectedSet.has(it.id) && it.id !== multiDrag.anchorId ? multiDrag.dy : multiDrag && it.id === multiDrag.anchorId ? multiDrag.dy : 0;
          const b = getWorldBoundsForParts(
            body.length > 0 ? body : tpl.parts,
            it.x + dx,
            it.y + dy,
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
    multiDrag,
    project.layers,
    project.workstations,
    resolveTemplate,
    selectedSet,
    visibleItems,
  ]);

  // Gemeinsamer Dreh-Griff für Mehrfachauswahl / Arbeitsplatz (>1 Objekt ausgewählt)
  const multiSelectionPivot = useMemo(() => {
    if (selectedItemIds.length < 2) return null;
    const selItems = visibleItems.filter(
      (it) => selectedSet.has(it.id) && !isLayerEffectivelyLocked(it.layerId, project.layers),
    );
    if (selItems.length < 2) return null;

    let minY = Infinity;
    let sumX = 0;
    let sumY = 0;
    for (const it of selItems) {
      const dx = multiDrag ? multiDrag.dx : 0;
      const dy = multiDrag ? multiDrag.dy : 0;
      sumX += it.x + dx;
      sumY += it.y + dy;
      const tpl = resolveTemplate(it.templateId);
      if (tpl) {
        const body = tpl.parts.filter((p) => p.role === 'body');
        const b = getWorldBoundsForParts(
          body.length > 0 ? body : tpl.parts,
          it.x + dx,
          it.y + dy,
          it.rotation,
        );
        minY = Math.min(minY, b.minY);
      }
    }
    const cx = sumX / selItems.length;
    const cy = sumY / selItems.length;
    return {
      cx,
      cy,
      handleY: minY - 30 / scale,
    };
  }, [multiDrag, project.layers, resolveTemplate, scale, selectedItemIds.length, selectedSet, visibleItems]);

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
    ? project.workstations.find((w) => w.id === editingGroupId)
    : null;

  const activeZoneDef = activeZoneId
    ? project.zones.definitions.find((z) => z.id === activeZoneId)
    : null;

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : isSpaceDown || isPanTool
      ? 'cursor-grab'
      : activeTool === 'calibrate' || isZoneTool || isDimensionTool || isExportCropTool
        ? 'cursor-crosshair'
        : 'cursor-default';

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => {
        if (isZoneTool || isDimensionTool || isExportCropTool) {
          e.preventDefault();
          if (isDimensionTool && dimDraftStart) setDimDraftStart(null);
          if (isExportCropTool) setCropDraft(null);
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={handleDrop}
      className={`flex-1 relative bg-slate-50 rounded-lg border-2 border-slate-400/80 shadow-inner overflow-hidden ${cursorClass}`}
    >
      {/* Export-Ausschnitt Banner */}
      {isExportCropTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-emerald-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          Druckausschnitt auf dem Plan aufziehen (z. B. gewünschte Halle) · Loslassen öffnet Export · Esc = Abbruch
        </div>
      )}

      {/* Maßlinien-Werkzeug Banner */}
      {isDimensionTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-sky-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          {!dimDraftStart
            ? 'Maßlinie: STARTPUNKT anklicken (rastet an Kanten/Ecken ein) · Esc = Beenden'
            : 'Maßlinie: ENDPUNKT anklicken · Shift = waagerecht/senkrecht · Rechtsklick = Abbruch'}
        </div>
      )}

      {/* Zonen-Werkzeug Banner */}
      {isZoneTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-rose-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none flex items-center gap-2">
          {activeTool === 'zone-paint' ? (
            <>
              {activeZoneDef && (
                <span
                  className="w-3 h-3 rounded-full border border-white/80 shrink-0"
                  style={{ backgroundColor: activeZoneDef.color }}
                />
              )}
              <span>
                Zonen-Pinsel: <strong>{activeZoneDef?.name ?? 'Keine Zone'}</strong> · Ziehen zum
                Malen · Rechtsklick = Radieren · Shift+Mausrad = Größe · Esc = Fertig
              </span>
            </>
          ) : (
            <span>
              Zonen-Radiergummi · Ziehen zum Entfernen · Shift+Mausrad = Größe · Esc = Fertig
            </span>
          )}
        </div>
      )}

      {/* Kalibrierungs-Banner */}
      {activeTool === 'calibrate' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-amber-600 text-white px-4 py-2 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          {calibrationPoints.length === 0
            ? 'Kalibrierung: STARTPUNKT einer bekannten Wand im Grundriss anklicken'
            : 'Kalibrierung: ENDPUNKT der Wand anklicken'}
        </div>
      )}

      {/* Gruppen-Bearbeitungsmodus Banner */}
      {editingGroup && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-emerald-700 text-white pl-4 pr-2 py-1.5 rounded-full shadow-lg text-xs font-medium flex items-center gap-3">
          <span>
            Arbeitsplatz <strong>„{editingGroup.name}“</strong> geöffnet – Einzelteile nachjustieren
          </span>
          <button
            type="button"
            onClick={exitGroupEdit}
            className="px-2.5 py-0.5 rounded-full bg-white text-emerald-800 font-semibold hover:bg-emerald-50"
          >
            Fertig (Esc)
          </button>
        </div>
      )}

      {isAltDown && snapEnabled && (
        <div className="absolute top-3 right-3 z-20 bg-slate-800/90 text-white px-2.5 py-1 rounded-md text-[11px] pointer-events-none">
          Snapping pausiert (Alt)
        </div>
      )}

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
        onMouseLeave={handleStageMouseUp}
      >
        {/* Ebene 1: Grundriss (Bild & skizzierte Räume) -> darüber Raster -> darüber Zonen-Overlay */}
        <KonvaLayer>
          {fpVisible && floorPlanImg && fpWidthMm > 0 && fpHeightMm > 0 && (
            <KonvaImage
              name="floorplan-image"
              image={floorPlanImg}
              x={fp.offsetX}
              y={fp.offsetY}
              width={fpWidthMm}
              height={fpHeightMm}
              opacity={fp.opacity}
              draggable={!fpLocked && activeTool === 'select' && !isSpaceDown}
              onDragEnd={(e) => {
                updateFloorPlanSettings({
                  offsetX: Math.round(e.target.x()),
                  offsetY: Math.round(e.target.y()),
                });
              }}
            />
          )}

          {/* Skizzierte Grundriss-Räume (Rechtecke / Kreise aus dem Grundriss-Skizzierer) */}
          {fpVisible && fp.shapes && fp.shapes.length > 0 && (
            <Group opacity={fp.opacity} listening={false}>
              {fp.shapes.map((s) => {
                const wallStroke = Math.max(s.wallThicknessMm, 2 / scale);
                const fontSizeMm = Math.min(480, Math.max(200, Math.min(s.width, s.height) * 0.065));
                return (
                  <Group key={s.id}>
                    {s.kind === 'circle' ? (
                      <Ellipse
                        x={s.x + s.width / 2}
                        y={s.y + s.height / 2}
                        radiusX={s.width / 2}
                        radiusY={s.height / 2}
                        fill={s.fill}
                        stroke={s.stroke}
                        strokeWidth={wallStroke}
                      />
                    ) : (
                      <Rect
                        x={s.x}
                        y={s.y}
                        width={s.width}
                        height={s.height}
                        fill={s.fill}
                        stroke={s.stroke}
                        strokeWidth={wallStroke}
                      />
                    )}
                    {s.label && (
                      <Text
                        x={s.x + Math.max(250, s.wallThicknessMm)}
                        y={s.y + Math.max(200, s.wallThicknessMm)}
                        width={Math.max(200, s.width - Math.max(500, s.wallThicknessMm * 2))}
                        text={s.label}
                        fontSize={fontSizeMm}
                        fontStyle="bold"
                        fill="#64748b"
                        opacity={0.7}
                      />
                    )}
                  </Group>
                );
              })}
            </Group>
          )}

          {/* Raster liegt ÜBER dem Grundriss mit frei einstellbarer Deckkraft (0–100 %) */}
          {showGrid && gridOpacity > 0.001 && (
            <Group opacity={gridOpacity} listening={false}>
              {gridLines.map((line, idx) => (
                <Line
                  key={idx}
                  points={line.points}
                  stroke={line.major ? '#64748b' : '#94a3b8'}
                  strokeWidth={(line.major ? 1.25 : 0.75) / scale}
                />
              ))}
            </Group>
          )}

          {/* Ebenen-gebundene Zonen: ungeglättet als Offscreen-Canvas, geglättet als scharfe Vektor-Polygone */}
          {visibleZonesData.map(({ zone, isSmoothed, raster, layerOpacity }) => {
            if (isSmoothed && zone.smoothedPolygons && zone.smoothedPolygons.length > 0) {
              const polys = zone.smoothedPolygons;
              return (
                <Group key={`zone-vec-${zone.id}`} listening={false}>
                  <Shape
                    opacity={zonesOpacity * layerOpacity}
                    sceneFunc={(ctx) => {
                      ctx.beginPath();
                      for (const flat of polys) {
                        if (flat.length < 6) continue;
                        ctx.moveTo(flat[0], flat[1]);
                        for (let i = 2; i < flat.length; i += 2) {
                          ctx.lineTo(flat[i], flat[i + 1]);
                        }
                        ctx.closePath();
                      }
                      ctx.fillStyle = zone.color;
                      ctx.fill('evenodd');
                    }}
                  />
                  <Shape
                    opacity={Math.min(1, (zonesOpacity + 0.45) * layerOpacity)}
                    sceneFunc={(ctx) => {
                      ctx.beginPath();
                      for (const flat of polys) {
                        if (flat.length < 6) continue;
                        ctx.moveTo(flat[0], flat[1]);
                        for (let i = 2; i < flat.length; i += 2) {
                          ctx.lineTo(flat[i], flat[i + 1]);
                        }
                        ctx.closePath();
                      }
                      ctx.strokeStyle = zone.color;
                      ctx.lineWidth = 2.2 / scale;
                      ctx.lineJoin = 'round';
                      ctx.stroke();
                    }}
                  />
                </Group>
              );
            }
            if (!raster) return null;
            return (
              <KonvaImage
                key={`zone-ras-${zone.id}`}
                name="zones-overlay"
                image={raster.canvas}
                x={raster.originXMm}
                y={raster.originYMm}
                width={raster.widthMm}
                height={raster.heightMm}
                opacity={zonesOpacity * layerOpacity}
                imageSmoothingEnabled={false}
                listening={false}
              />
            );
          })}
        </KonvaLayer>

        {/* Ebene 2: Arbeitsplatz-Umrandungen (hinter den Objekten) */}
        <KonvaLayer>
          {visibleWorkstations.map(({ ws, bounds, isFullySelected, isEditing }) => {
            if (!ws.showBorder && !isFullySelected && !isEditing) return null;
            const pad = 120;
            return (
              <Rect
                key={`border-${ws.id}`}
                x={bounds.minX - pad}
                y={bounds.minY - pad}
                width={bounds.width + pad * 2}
                height={bounds.height + pad * 2}
                cornerRadius={60}
                fill={
                  isEditing
                    ? 'rgba(16, 185, 129, 0.08)'
                    : isFullySelected
                      ? 'rgba(79, 70, 229, 0.07)'
                      : 'rgba(100, 116, 139, 0.04)'
                }
                stroke={isEditing ? '#059669' : isFullySelected ? '#4f46e5' : '#64748b'}
                strokeWidth={(isEditing || isFullySelected ? 2 : 1.2) / scale}
                dash={[8 / scale, 5 / scale]}
                listening={false}
              />
            );
          })}
        </KonvaLayer>

        {/* Ebene 3: Platzierte Betriebsmittel (im Hand-/Zonen-/Maßlinien-/Ausschnitt-Modus nicht klickbar) */}
        <KonvaLayer listening={!isPanTool && !isZoneTool && !isDimensionTool && !isExportCropTool}>
          {visibleItems.map((item) => {
            const tpl = resolveTemplate(item.templateId);
            if (!tpl) return null;

            const isSelected = selectedSet.has(item.id);
            const itemLocked = isLayerEffectivelyLocked(item.layerId, project.layers);
            const layerOpacity = getLayerEffectiveOpacity(item.layerId, project.layers);
            const dimmedByGroupEdit =
              Boolean(editingGroupId) && item.groupId !== editingGroupId;

            const isMovingFollower =
              multiDrag !== null &&
              selectedSet.has(item.id) &&
              item.id !== multiDrag.anchorId;

            const renderX = item.x + (isMovingFollower ? multiDrag.dx : 0);
            const renderY = item.y + (isMovingFollower ? multiDrag.dy : 0);

            const sortedParts = [...tpl.parts].sort((a, b) =>
              a.role === 'clearance' && b.role === 'body' ? -1 : 1,
            );
            const bodyParts = tpl.parts.filter((p) => p.role === 'body');
            const bodyBounds = getPartsBounds(bodyParts.length > 0 ? bodyParts : tpl.parts);
            const handleDistMm = Math.abs(bodyBounds.minY) + 28 / scale;

            const showSingleRotateHandle =
              isSelected && selectedItemIds.length === 1 && !itemLocked;

            return (
              <Group
                key={item.id}
                x={renderX}
                y={renderY}
                rotation={item.rotation}
                opacity={dimmedByGroupEdit ? layerOpacity * 0.35 : layerOpacity}
                draggable={!itemLocked && activeTool === 'select' && !isSpaceDown}
                onClick={(e) => {
                  if (activeTool !== 'select') return;
                  e.cancelBubble = true;
                  selectItemWithGroupExpansion(item.id, e.evt.shiftKey);
                }}
                onTap={(e) => {
                  if (activeTool !== 'select') return;
                  e.cancelBubble = true;
                  selectItemWithGroupExpansion(item.id, false);
                }}
                onDblClick={(e) => {
                  if (activeTool !== 'select' || !item.groupId || itemLocked) return;
                  e.cancelBubble = true;
                  enterGroupEdit(item.groupId);
                  selectItems([item.id]);
                }}
                onDragStart={(e) => {
                  e.cancelBubble = true;
                  if (!selectedSet.has(item.id)) {
                    selectItemWithGroupExpansion(item.id, false);
                  }
                }}
                onDragMove={(e) => {
                  const currentSel = useLayoutStore.getState().selectedItemIds;
                  const movingSet = new Set(
                    currentSel.includes(item.id) ? currentSel : [item.id],
                  );
                  const snapped = computeSnappedPosition(
                    item.id,
                    e.target.x(),
                    e.target.y(),
                    item.rotation,
                    movingSet,
                  );
                  e.target.position(snapped);
                  const dx = snapped.x - item.x;
                  const dy = snapped.y - item.y;
                  if (movingSet.size > 1) {
                    setMultiDrag({ anchorId: item.id, dx, dy });
                  }
                }}
                onDragEnd={(e) => {
                  setSnapGuides([]);
                  const currentSel = useLayoutStore.getState().selectedItemIds;
                  const movingIds = currentSel.includes(item.id) ? currentSel : [item.id];
                  const dx = Math.round(e.target.x() - item.x);
                  const dy = Math.round(e.target.y() - item.y);
                  setMultiDrag(null);
                  if (dx !== 0 || dy !== 0) {
                    moveItemsBy(movingIds, dx, dy, true);
                  }
                }}
              >
                {sortedParts.map((part) => {
                  const isClearance = part.role === 'clearance';
                  if (isClearance && !showClearance) return null;

                  if (part.kind === 'polygon' && part.points && part.points.length >= 6) {
                    const polyPts = getPolygonTransformedPoints(part);
                    return (
                      <Line
                        key={part.id}
                        points={polyPts}
                        closed
                        fill={part.fill}
                        opacity={isClearance ? 0.22 : 0.94}
                        stroke={isSelected && !isClearance ? '#2563eb' : part.stroke}
                        strokeWidth={(isSelected && !isClearance ? 2.2 : 1.3) / scale}
                        dash={isClearance ? [6 / scale, 4 / scale] : undefined}
                      />
                    );
                  }

                  const cx = part.x + part.width / 2;
                  const cy = part.y + part.height / 2;

                  return (
                    <Group key={part.id} x={cx} y={cy} rotation={part.rotation}>
                      {part.kind === 'circle' ? (
                        <Ellipse
                          x={0}
                          y={0}
                          radiusX={part.width / 2}
                          radiusY={part.height / 2}
                          fill={part.fill}
                          opacity={isClearance ? 0.22 : 0.94}
                          stroke={isSelected && !isClearance ? '#2563eb' : part.stroke}
                          strokeWidth={(isSelected && !isClearance ? 2.2 : 1.3) / scale}
                          dash={isClearance ? [6 / scale, 4 / scale] : undefined}
                        />
                      ) : (
                        <Rect
                          x={-part.width / 2}
                          y={-part.height / 2}
                          width={part.width}
                          height={part.height}
                          fill={part.fill}
                          opacity={isClearance ? 0.22 : 0.94}
                          stroke={isSelected && !isClearance ? '#2563eb' : part.stroke}
                          strokeWidth={(isSelected && !isClearance ? 2.2 : 1.3) / scale}
                          dash={isClearance ? [6 / scale, 4 / scale] : undefined}
                        />
                      )}
                    </Group>
                  );
                })}

                {/* Optionale Einzel-Beschriftung: verschwindet automatisch sobald das Item gruppiert ist! */}
                {!item.groupId && item.label && item.label.trim() && (
                  <Group x={0} y={0} rotation={-item.rotation} listening={false}>
                    <Text
                      x={-Math.max(item.label.length * 8.5, 90) / (2 * scale)}
                      y={-(11.5 / scale) / 2}
                      width={Math.max(item.label.length * 8.5, 90) / scale}
                      align="center"
                      text={item.label}
                      fontSize={11.5 / scale}
                      fontStyle="bold"
                      fontFamily="system-ui, sans-serif"
                      fill="#0f172a"
                      stroke="#ffffff"
                      strokeWidth={3 / scale}
                      fillAfterStrokeEnabled={true}
                    />
                  </Group>
                )}

                {/* Einzelobjekt Dreh-Griff */}
                {showSingleRotateHandle && (
                  <>
                    <Circle
                      x={0}
                      y={0}
                      radius={3.5 / scale}
                      fill="#2563eb"
                      stroke="#ffffff"
                      strokeWidth={1.2 / scale}
                      listening={false}
                    />
                    <Line
                      points={[0, bodyBounds.minY, 0, -handleDistMm]}
                      stroke="#2563eb"
                      strokeWidth={1.5 / scale}
                      listening={false}
                    />
                    <Circle
                      x={0}
                      y={-handleDistMm}
                      radius={7 / scale}
                      fill="#ffffff"
                      stroke="#2563eb"
                      strokeWidth={2 / scale}
                      draggable
                      onMouseDown={(e) => {
                        e.cancelBubble = true;
                      }}
                      onDragStart={(e) => {
                        e.cancelBubble = true;
                        pushHistorySnapshot();
                      }}
                      onDragMove={(e) => {
                        e.cancelBubble = true;
                        const stage = stageRef.current;
                        if (!stage) return;
                        const pointer = stage.getPointerPosition();
                        if (!pointer) return;
                        const wx = (pointer.x - stagePos.x) / scale;
                        const wy = (pointer.y - stagePos.y) / scale;
                        let angle = (Math.atan2(wy - item.y, wx - item.x) * 180) / Math.PI + 90;
                        angle = e.evt.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
                        updateItem(item.id, { rotation: normalizeAngleDeg(angle) }, false);
                        e.target.position({ x: 0, y: -handleDistMm });
                      }}
                      onDragEnd={(e) => {
                        e.cancelBubble = true;
                        e.target.position({ x: 0, y: -handleDistMm });
                      }}
                    />
                  </>
                )}
              </Group>
            );
          })}
        </KonvaLayer>

        {/* Ebene 4: Zonen-Labels, Arbeitsplatz-Beschriftungen, Maßlinien, Beschriftungen & Gruppen-Dreh-Griff */}
        <KonvaLayer listening={!isPanTool && !isZoneTool && !isDimensionTool && !isExportCropTool}>
          {/* Zonen-Schwerpunkt-Beschriftungen (reiner Text mit feinem weißem Halo + m², ebenengebunden) */}
          {visibleZonesData.map(({ zone: z, stats, locked }) => {
            if (stats.cellCount === 0 && stats.areaSqm <= 0) return null;

            const offset = z.labelOffset ?? { x: 0, y: 0 };
            const lx = stats.centroidXMm + offset.x;
            const ly = stats.centroidYMm + offset.y;
            const titleSize = 15 / scale;
            const subSize = 11.5 / scale;
            const boxW = Math.max(z.name.length * 10, 120) / scale;
            const sqmText = `${stats.areaSqm.toFixed(1).replace('.', ',')} m²`;

            return (
              <Group
                key={`zone-label-${z.id}`}
                x={lx}
                y={ly}
                draggable={!locked && activeTool === 'select' && !isSpaceDown}
                onDragStart={(e) => {
                  e.cancelBubble = true;
                }}
                onDragEnd={(e) => {
                  e.cancelBubble = true;
                  updateZoneDef(z.id, {
                    labelOffset: {
                      x: Math.round(e.target.x() - stats.centroidXMm),
                      y: Math.round(e.target.y() - stats.centroidYMm),
                    },
                  });
                }}
              >
                <Text
                  x={-boxW / 2}
                  y={-titleSize}
                  width={boxW}
                  align="center"
                  text={z.name}
                  fontSize={titleSize}
                  fontStyle="bold"
                  fontFamily="system-ui, sans-serif"
                  fill="#1e293b"
                  stroke="#ffffff"
                  strokeWidth={4 / scale}
                  fillAfterStrokeEnabled={true}
                />
                <Text
                  x={-boxW / 2}
                  y={2 / scale}
                  width={boxW}
                  align="center"
                  text={sqmText}
                  fontSize={subSize}
                  fontStyle="bold"
                  fontFamily="ui-monospace, monospace"
                  fill="#334155"
                  stroke="#ffffff"
                  strokeWidth={3 / scale}
                  fillAfterStrokeEnabled={true}
                />
              </Group>
            );
          })}

          {/* Arbeitsplatz-Beschriftungen: reiner Text ohne Kästchen, damit Möbel sichtbar bleiben */}
          {visibleWorkstations.map(({ ws, bounds, isFullySelected, isEditing, locked }) => {
            const labelX = bounds.centerX + ws.labelOffset.x;
            const labelY = bounds.centerY + ws.labelOffset.y;
            const fontSize = 13 / scale;
            const approxTextW = Math.max(ws.name.length * 9, 80) / scale;

            return (
              <Group
                key={`label-${ws.id}`}
                x={labelX}
                y={labelY}
                draggable={!locked && activeTool === 'select' && !isSpaceDown}
                onClick={(e) => {
                  if (activeTool !== 'select') return;
                  e.cancelBubble = true;
                  selectWorkstation(ws.id);
                }}
                onDblClick={(e) => {
                  if (activeTool !== 'select' || locked) return;
                  e.cancelBubble = true;
                  enterGroupEdit(ws.id);
                }}
                onDragStart={(e) => {
                  e.cancelBubble = true;
                }}
                onDragEnd={(e) => {
                  e.cancelBubble = true;
                  updateWorkstation(ws.id, {
                    labelOffset: {
                      x: Math.round(e.target.x() - bounds.centerX),
                      y: Math.round(e.target.y() - bounds.centerY),
                    },
                  });
                }}
              >
                <Text
                  x={-approxTextW / 2}
                  y={-fontSize / 2}
                  width={approxTextW}
                  align="center"
                  text={ws.name}
                  fontSize={fontSize}
                  fontStyle="bold"
                  fontFamily="system-ui, sans-serif"
                  fill={isEditing ? '#047857' : isFullySelected ? '#4338ca' : '#0f172a'}
                  stroke="#ffffff"
                  strokeWidth={3.5 / scale}
                  fillAfterStrokeEnabled={true}
                />
              </Group>
            );
          })}

          {/* Maßlinien für Handwerker */}
          {visibleDimensions.map((dim) => {
            const locked = isLayerEffectivelyLocked(dim.layerId, project.layers);
            return (
              <DimensionLineShape
                key={dim.id}
                x1={dim.x1}
                y1={dim.y1}
                x2={dim.x2}
                y2={dim.y2}
                label={dim.label}
                scale={scale}
                selected={dim.id === selectedDimensionId}
                locked={locked}
                onSelect={() => {
                  if (activeTool === 'select') selectDimension(dim.id);
                }}
                onEndpointDragStart={() => pushHistorySnapshot()}
                onEndpointDragMove={(which, rawX, rawY, shiftKey) => {
                  const anchor =
                    which === 'start'
                      ? { x: dim.x2, y: dim.y2 }
                      : { x: dim.x1, y: dim.y1 };
                  const snapped = snapPointForDimension(rawX, rawY, anchor, shiftKey);
                  updateDimension(
                    dim.id,
                    which === 'start'
                      ? { x1: snapped.x, y1: snapped.y }
                      : { x2: snapped.x, y2: snapped.y },
                    false,
                  );
                  return { x: snapped.x, y: snapped.y };
                }}
                onEndpointDragEnd={(which, x, y) => {
                  updateDimension(
                    dim.id,
                    which === 'start' ? { x1: x, y1: y } : { x2: x, y2: y },
                    false,
                  );
                }}
              />
            );
          })}

          {/* Freie Beschriftungen, Kommentare & Sprechblasen (rein ebenengesteuert!) */}
          {visibleAnnotations.map((ann) => {
            const locked = isLayerEffectivelyLocked(ann.layerId, project.layers);
            const layerOpacity = getLayerEffectiveOpacity(ann.layerId, project.layers);
            return (
              <AnnotationShape
                key={ann.id}
                annotation={ann}
                scale={scale}
                layerOpacity={layerOpacity}
                selected={ann.id === selectedAnnotationId}
                locked={locked}
                draggable={activeTool === 'select' && !isSpaceDown}
                onSelect={() => {
                  if (activeTool === 'select') selectAnnotation(ann.id);
                }}
                onDragEnd={(x, y) => updateAnnotation(ann.id, { x, y }, true)}
                onPointerDragStart={() => pushHistorySnapshot()}
                onPointerDragMove={(px, py) =>
                  updateAnnotation(ann.id, { pointerX: px, pointerY: py }, false)
                }
                onPointerDragEnd={(px, py) =>
                  updateAnnotation(ann.id, { pointerX: px, pointerY: py }, false)
                }
              />
            );
          })}

          {/* Gemeinsamer Dreh-Griff für Mehrfachauswahl / Arbeitsplatz */}
          {multiSelectionPivot && activeTool === 'select' && (
            <Group>
              <Circle
                x={multiSelectionPivot.cx}
                y={multiSelectionPivot.cy}
                radius={4 / scale}
                fill="#4f46e5"
                stroke="#ffffff"
                strokeWidth={1.5 / scale}
                listening={false}
              />
              <Line
                points={[
                  multiSelectionPivot.cx,
                  multiSelectionPivot.cy,
                  multiSelectionPivot.cx,
                  multiSelectionPivot.handleY,
                ]}
                stroke="#4f46e5"
                strokeWidth={1.5 / scale}
                dash={[4 / scale, 3 / scale]}
                listening={false}
              />
              <Circle
                x={multiSelectionPivot.cx}
                y={multiSelectionPivot.handleY}
                radius={7.5 / scale}
                fill="#ffffff"
                stroke="#4f46e5"
                strokeWidth={2 / scale}
                draggable
                onMouseDown={(e) => {
                  e.cancelBubble = true;
                }}
                onDragStart={(e) => {
                  e.cancelBubble = true;
                  pushHistorySnapshot();
                  lastGroupRotateAngleRef.current = 0;
                }}
                onDragMove={(e) => {
                  e.cancelBubble = true;
                  const stage = stageRef.current;
                  if (!stage) return;
                  const pointer = stage.getPointerPosition();
                  if (!pointer) return;
                  const wx = (pointer.x - stagePos.x) / scale;
                  const wy = (pointer.y - stagePos.y) / scale;
                  let rawAngle =
                    (Math.atan2(wy - multiSelectionPivot.cy, wx - multiSelectionPivot.cx) * 180) /
                      Math.PI +
                    90;
                  if (e.evt.shiftKey) {
                    rawAngle = Math.round(rawAngle / 15) * 15;
                  } else {
                    rawAngle = Math.round(rawAngle);
                  }
                  const prev = lastGroupRotateAngleRef.current ?? rawAngle;
                  const delta = rawAngle - prev;
                  if (delta !== 0) {
                    rotateSelectionBy(delta, false);
                    lastGroupRotateAngleRef.current = rawAngle;
                  }
                  e.target.position({
                    x: multiSelectionPivot.cx,
                    y: multiSelectionPivot.handleY,
                  });
                }}
                onDragEnd={(e) => {
                  e.cancelBubble = true;
                  lastGroupRotateAngleRef.current = null;
                  e.target.position({
                    x: multiSelectionPivot.cx,
                    y: multiSelectionPivot.handleY,
                  });
                }}
              />
            </Group>
          )}
        </KonvaLayer>

        {/* Ebene 5: Snap-Linien, Rahmenauswahl & Kalibrierung */}
        <KonvaLayer listening={false}>
          {snapGuides.map((g, idx) =>
            g.orientation === 'v' ? (
              <Line
                key={idx}
                points={[
                  g.pos,
                  -stagePos.y / scale,
                  g.pos,
                  (stageSize.height - stagePos.y) / scale,
                ]}
                stroke="#3b82f6"
                strokeWidth={1 / scale}
                dash={[5 / scale, 4 / scale]}
              />
            ) : (
              <Line
                key={idx}
                points={[
                  -stagePos.x / scale,
                  g.pos,
                  (stageSize.width - stagePos.x) / scale,
                  g.pos,
                ]}
                stroke="#3b82f6"
                strokeWidth={1 / scale}
                dash={[5 / scale, 4 / scale]}
              />
            ),
          )}

          {marquee && (
            <Rect
              x={Math.min(marquee.x1, marquee.x2)}
              y={Math.min(marquee.y1, marquee.y2)}
              width={Math.abs(marquee.x2 - marquee.x1)}
              height={Math.abs(marquee.y2 - marquee.y1)}
              fill="rgba(37, 99, 235, 0.12)"
              stroke="#2563eb"
              strokeWidth={1.4 / scale}
              dash={[5 / scale, 3 / scale]}
            />
          )}

          {calibrationPoints.length === 2 && (
            <Line
              points={[
                calibrationPoints[0].xMm,
                calibrationPoints[0].yMm,
                calibrationPoints[1].xMm,
                calibrationPoints[1].yMm,
              ]}
              stroke="#f59e0b"
              strokeWidth={2.5 / scale}
              dash={[8 / scale, 4 / scale]}
            />
          )}

          {calibrationPoints.map((pt, idx) => (
            <Circle
              key={idx}
              x={pt.xMm}
              y={pt.yMm}
              radius={6 / scale}
              fill="#f59e0b"
              stroke="#ffffff"
              strokeWidth={2 / scale}
            />
          ))}

          {/* Druckausschnitt-Rahmen beim Aufziehen */}
          {cropDraft && (() => {
            const rx = Math.min(cropDraft.x1, cropDraft.x2);
            const ry = Math.min(cropDraft.y1, cropDraft.y2);
            const rw = Math.abs(cropDraft.x2 - cropDraft.x1);
            const rh = Math.abs(cropDraft.y2 - cropDraft.y1);
            const label = `${formatLengthMm(rw, 'm')} × ${formatLengthMm(rh, 'm')}`;
            return (
              <Group>
                <Rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill="rgba(5, 150, 105, 0.14)"
                  stroke="#059669"
                  strokeWidth={2.2 / scale}
                  dash={[8 / scale, 5 / scale]}
                />
                {rw > 200 && rh > 200 && (
                  <Text
                    x={rx}
                    y={ry + rh / 2 - 8 / scale}
                    width={rw}
                    align="center"
                    text={label}
                    fontSize={14 / scale}
                    fontStyle="bold"
                    fontFamily="ui-monospace, monospace"
                    fill="#065f46"
                    stroke="#ffffff"
                    strokeWidth={3.5 / scale}
                    fillAfterStrokeEnabled={true}
                  />
                )}
              </Group>
            );
          })()}

          {/* Live-Vorschau beim Zeichnen einer Maßlinie */}
          {isDimensionTool && dimHoverSnap && (
            <>
              {dimDraftStart && (
                <DimensionLineShape
                  x1={dimDraftStart.x}
                  y1={dimDraftStart.y}
                  x2={dimHoverSnap.x}
                  y2={dimHoverSnap.y}
                  scale={scale}
                  isPreview={true}
                />
              )}
              <Circle
                x={dimHoverSnap.x}
                y={dimHoverSnap.y}
                radius={(dimHoverSnap.snappedToObj ? 6 : 4) / scale}
                fill={dimHoverSnap.snappedToObj ? '#10b981' : '#0284c7'}
                stroke="#ffffff"
                strokeWidth={1.8 / scale}
              />
            </>
          )}

          {/* Live-Pinselvorschau für Zonen-Pinsel & Radiergummi */}
          {isZoneTool && cursorMm && !isSpaceDown && !isPanning && (
            <Circle
              x={cursorMm.x}
              y={cursorMm.y}
              radius={
                zoneBrushRadiusCells <= 1
                  ? project.zones.cellSizeMm * 0.6
                  : zoneBrushRadiusCells * project.zones.cellSizeMm
              }
              fill={
                activeTool === 'zone-paint' && activeZoneDef
                  ? activeZoneDef.color
                  : '#64748b'
              }
              opacity={0.22}
              stroke={
                activeTool === 'zone-paint' && activeZoneDef
                  ? activeZoneDef.color
                  : '#334155'
              }
              strokeWidth={2 / scale}
              dash={activeTool === 'zone-erase' ? [6 / scale, 4 / scale] : undefined}
            />
          )}
        </KonvaLayer>
      </Stage>

      {/* Unten links: Maßstabsbalken & Koordinaten */}
      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-3 bg-white/95 border border-slate-300 rounded-lg px-3 py-1.5 shadow-sm text-[11px] text-slate-600 pointer-events-none">
        <div className="flex flex-col items-center">
          <span className="font-mono font-semibold text-slate-800">{scaleBar.label}</span>
          <div
            className="h-1.5 border-x-2 border-b-2 border-slate-700"
            style={{ width: `${scaleBar.widthPx}px` }}
          />
        </div>
        {cursorMm && (
          <div className="border-l border-slate-300 pl-3 font-mono text-slate-600">
            X: {formatLengthMm(cursorMm.x, 'm')} · Y: {formatLengthMm(cursorMm.y, 'm')}
          </div>
        )}
      </div>
    </div>
  );
});

CanvasStage.displayName = 'CanvasStage';
