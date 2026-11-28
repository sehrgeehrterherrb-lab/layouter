import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Stage,
  Layer as KonvaLayer,
  Rect,
  Ellipse,
  Line,
  Group,
  Circle,
  Arc,
  Text,
  Shape,
  Image as KonvaImage,
} from 'react-konva';
import type Konva from 'konva';
import { useLayoutStore } from '../store/useLayoutStore';
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getPartsBounds,
  getPolygonTransformedPoints,
  getWorldBoundsForParts,
  isTemplateResizable,
} from '../utils/geometry';
import { formatLengthMm, formatSmartMm, normalizeAngleDeg } from '../utils/units';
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
import { FreePolygonShape } from './FreePolygonShape';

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

  // Live-Versatz beim gemeinsamen Ziehen mehrerer freier Formen (auch gemischt mit Items)
  const [multiPolyDrag, setMultiPolyDrag] = useState<{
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

  // Direktes Polygon im Zeichnen (Welt-mm Koordinaten [x0, y0, x1, y1, ...])
  const [polyDraftPoints, setPolyDraftPoints] = useState<number[]>([]);
  const [polyHoverPt, setPolyHoverPt] = useState<{
    x: number;
    y: number;
    closeToStart: boolean;
    snappedToObj: boolean;
    angleSnapped?: boolean;
  } | null>(null);

  // Direktes Rechteck / Kreis im Aufziehen
  const [shapeDraft, setShapeDraft] = useState<{
    kind: 'rect' | 'circle';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // Druckausschnitt aufziehen (export-area Tool)
  const [cropDraft, setCropDraft] = useState<MarqueeRect | null>(null);

  const [cursorMm, setCursorMm] = useState<{ x: number; y: number } | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [floorPlanImg, setFloorPlanImg] = useState<HTMLImageElement | null>(null);

  const project = useLayoutStore((s) => s.project);
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
  const selectedAnnotationId = useLayoutStore((s) => s.selectedAnnotationId);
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
  const gridSizeMm = useLayoutStore((s) => s.gridSizeMm);
  const showGrid = useLayoutStore((s) => s.showGrid);
  const gridOpacity = useLayoutStore((s) => s.gridOpacity);
  const gridLineStepMm = useLayoutStore((s) => s.gridLineStepMm);

  const selectItems = useLayoutStore((s) => s.selectItems);
  const selectDimension = useLayoutStore((s) => s.selectDimension);
  const selectAnnotation = useLayoutStore((s) => s.selectAnnotation);
  const selectPolygon = useLayoutStore((s) => s.selectPolygon);
  const selectPolygons = useLayoutStore((s) => s.selectPolygons);
  const togglePolygonSelection = useLayoutStore((s) => s.togglePolygonSelection);
  const selectItemsAndPolygons = useLayoutStore((s) => s.selectItemsAndPolygons);
  const addDimension = useLayoutStore((s) => s.addDimension);
  const updateDimension = useLayoutStore((s) => s.updateDimension);
  const updateAnnotation = useLayoutStore((s) => s.updateAnnotation);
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

  const isPanTool = activeTool === 'pan';
  const isZoneTool = activeTool === 'zone-paint' || activeTool === 'zone-erase';
  const isDimensionTool = activeTool === 'dimension';
  const isPolygonTool = activeTool === 'polygon';
  const isShapeDrawTool = activeTool === 'shape-rect' || activeTool === 'shape-circle';
  const isExportCropTool = activeTool === 'export-area';
  const zonesOpacity = project.zones.opacity ?? 0.38;

  // Entwurf zurücksetzen wenn Maßlinien- oder Formen-Werkzeug verlassen wird
  useEffect(() => {
    if (!isDimensionTool) {
      setDimDraftStart(null);
      setDimHoverSnap(null);
    }
    if (!isPolygonTool) {
      setPolyDraftPoints([]);
      setPolyHoverPt(null);
    }
    if (!isShapeDrawTool) {
      setShapeDraft(null);
    }
  }, [isDimensionTool, isPolygonTool, isShapeDrawTool]);

  // Tastatursteuerung während des Polygon-Zeichnens (Enter = Abschließen, Backspace = Punkt zurück)
  useEffect(() => {
    if (!isPolygonTool) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT'
      ) {
        return;
      }
      if (e.key === 'Enter' && polyDraftPoints.length >= 4) {
        e.preventDefault();
        addPolygon(polyDraftPoints, polyDraftPoints.length >= 6);
        setPolyDraftPoints([]);
        setPolyHoverPt(null);
      } else if (e.key === 'Backspace' && polyDraftPoints.length >= 2) {
        e.preventDefault();
        setPolyDraftPoints((prev) => prev.slice(0, -2));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addPolygon, isPolygonTool, polyDraftPoints]);

  const selectedSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const selectedPolygonSet = useMemo(() => new Set(selectedPolygonIds), [selectedPolygonIds]);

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

  // Sichtbare freie Formen & Polygone (in allen Ebenen verfügbar; Arbeitsbereiche über showClearance schaltbar!)
  const visiblePolygons = useMemo(() => {
    return (project.polygons ?? [])
      .filter(
        (p) =>
          isLayerEffectivelyVisible(p.layerId, project.layers) &&
          (p.role !== 'clearance' || showClearance),
      )
      .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0));
  }, [layerZOrder, project.layers, project.polygons, showClearance]);

  const floorplanPolygons = useMemo(
    () => visiblePolygons.filter((p) => p.layerId === ROOT_FLOORPLAN_LAYER_ID),
    [visiblePolygons],
  );
  const foregroundPolygons = useMemo(
    () => visiblePolygons.filter((p) => p.layerId !== ROOT_FLOORPLAN_LAYER_ID),
    [visiblePolygons],
  );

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
        const effParts = getItemEffectiveParts(tpl, it);
        const partsToSnap = showClearance
          ? effParts
          : effParts.filter((p) => p.role === 'body');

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

      // Auch an Eckpunkten sichtbarer freier Formen (Rechtecke, Kreise, Polygone) einrasten
      for (const poly of visiblePolygons) {
        const m = getFreeShapeMetrics(poly);
        for (const [wx, wy] of m.snapPoints) {
          const d = Math.hypot(wx - x, wy - y);
          if (d < bestDist) {
            bestDist = d;
            bestPt = { x: Math.round(wx), y: Math.round(wy) };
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
      resolveTemplate,
      scale,
      showClearance,
      snapEnabled,
      visibleItems,
      visiblePolygons,
    ],
  );

  // Spezial-Snap für das freie Polygon-Zeichnen: Objekt-Ecken + magnetischer Winkel-Snap (±4,5° auf 45°/90°)
  const snapPointForPolygon = useCallback(
    (
      rawX: number,
      rawY: number,
      draftPts: number[],
      shiftKey: boolean,
    ): { x: number; y: number; snappedToObj: boolean; angleSnapped: boolean } => {
      const n = draftPts.length;
      const lastPt = n >= 2 ? { x: draftPts[n - 2], y: draftPts[n - 1] } : null;
      const prevPt = n >= 4 ? { x: draftPts[n - 4], y: draftPts[n - 3] } : null;

      // Wenn Shift gehalten oder noch kein Startpunkt existiert: regulärer Snap
      if (!lastPt) {
        const base = snapPointForDimension(rawX, rawY, null, shiftKey);
        return { ...base, angleSnapped: false };
      }

      // 1. Direkter Fang auf bestehende Objekt-/Polygon-Ecken hat Vorrang (solange kein Shift-Lock)
      if (!shiftKey && snapEnabled && !isAltDown) {
        const objTry = snapPointForDimension(rawX, rawY, lastPt, false);
        if (objTry.snappedToObj) {
          return { ...objTry, angleSnapped: false };
        }
      }

      const dx = rawX - lastPt.x;
      const dy = rawY - lastPt.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) {
        return { x: Math.round(rawX), y: Math.round(rawY), snappedToObj: false, angleSnapped: false };
      }

      const rawAngle = Math.atan2(dy, dx);
      let snappedAngle: number | null = null;

      if (shiftKey) {
        // Harter 45°/90°-Lock mit Shift
        snappedAngle = Math.round(rawAngle / (Math.PI / 4)) * (Math.PI / 4);
      } else if (polygonAngleSnap && !isAltDown) {
        // Magnetischer Winkel-Snap innerhalb ±4,5° (sowohl relativ zur letzten Kante als auch absolut!)
        const tolRad = (4.5 * Math.PI) / 180;
        let bestDiff = tolRad;

        // a) Relative Eckwinkel zur vorherigen Kante (45°, 90°, 135°, 180°)
        if (prevPt) {
          const refAngle = Math.atan2(prevPt.y - lastPt.y, prevPt.x - lastPt.x);
          const relSteps = [45, 90, 135, 180, -45, -90, -135];
          for (const deg of relSteps) {
            const cand = refAngle + (deg * Math.PI) / 180;
            const diff = Math.abs(Math.atan2(Math.sin(rawAngle - cand), Math.cos(rawAngle - cand)));
            if (diff < bestDiff) {
              bestDiff = diff;
              snappedAngle = cand;
            }
          }
        }

        // b) Absolute Weltwinkel (0°, 45°, 90°, 135°, 180°, ...)
        const absCand = Math.round(rawAngle / (Math.PI / 4)) * (Math.PI / 4);
        const absDiff = Math.abs(
          Math.atan2(Math.sin(rawAngle - absCand), Math.cos(rawAngle - absCand)),
        );
        if (absDiff < bestDiff) {
          bestDiff = absDiff;
          snappedAngle = absCand;
        }
      }

      if (snappedAngle !== null) {
        const lenStep = snapEnabled && !isAltDown ? Math.max(10, Math.round(gridSizeMm / 2)) : 10;
        const snappedDist = Math.max(10, Math.round(dist / lenStep) * lenStep);
        return {
          x: Math.round(lastPt.x + Math.cos(snappedAngle) * snappedDist),
          y: Math.round(lastPt.y + Math.sin(snappedAngle) * snappedDist),
          snappedToObj: false,
          angleSnapped: true,
        };
      }

      const base = snapPointForDimension(rawX, rawY, lastPt, false);
      return { ...base, angleSnapped: false };
    },
    [gridSizeMm, isAltDown, polygonAngleSnap, snapEnabled, snapPointForDimension],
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

    // Direktes Rechteck / Kreis aufziehen
    if (isShapeDrawTool && e.evt.button === 0) {
      const snapped = snapPointForDimension(xMm, yMm, null, false);
      setShapeDraft({
        kind: activeTool === 'shape-circle' ? 'circle' : 'rect',
        x1: snapped.x,
        y1: snapped.y,
        x2: snapped.x,
        y2: snapped.y,
      });
      return;
    }

    // Direktes Polygon-Zeichenwerkzeug (Punkte direkt auf dem Plan klicken)
    if (isPolygonTool && e.evt.button === 0) {
      const nPts = polyDraftPoints.length;
      const lastPt =
        nPts >= 2 ? { x: polyDraftPoints[nPts - 2], y: polyDraftPoints[nPts - 1] } : null;
      const snapped = snapPointForPolygon(xMm, yMm, polyDraftPoints, e.evt.shiftKey);

      // Doppelklick schließt ab
      if (e.evt.detail >= 2 && nPts >= 4) {
        // Letzten Punkt entfernen, falls er identisch zum Doppelklick ist
        const pts =
          lastPt && Math.hypot(lastPt.x - snapped.x, lastPt.y - snapped.y) < 10 / scale
            ? polyDraftPoints
            : [...polyDraftPoints, snapped.x, snapped.y];
        if (pts.length >= 4) {
          addPolygon(pts, pts.length >= 6);
          setPolyDraftPoints([]);
          setPolyHoverPt(null);
        }
        return;
      }

      // Klick auf Startpunkt schließt das Polygon sauber
      if (nPts >= 6) {
        const distToStart = Math.hypot(xMm - polyDraftPoints[0], yMm - polyDraftPoints[1]);
        if (distToStart <= 14 / scale) {
          addPolygon(polyDraftPoints, true);
          setPolyDraftPoints([]);
          setPolyHoverPt(null);
          return;
        }
      }

      // Doppelte Punkte vermeiden
      if (lastPt && Math.hypot(snapped.x - lastPt.x, snapped.y - lastPt.y) < 15) {
        return;
      }

      setPolyDraftPoints((prev) => [...prev, snapped.x, snapped.y]);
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
        selectPolygons([]);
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

        if (shapeDraft) {
          const snapped = snapPointForDimension(xMm, yMm, null, false);
          let nx = snapped.x;
          let ny = snapped.y;
          if (e.evt.shiftKey) {
            const dx = nx - shapeDraft.x1;
            const dy = ny - shapeDraft.y1;
            const side = Math.max(Math.abs(dx), Math.abs(dy));
            nx = shapeDraft.x1 + (dx >= 0 ? side : -side);
            ny = shapeDraft.y1 + (dy >= 0 ? side : -side);
          }
          setShapeDraft((prev) => (prev ? { ...prev, x2: nx, y2: ny } : null));
          return;
        }

        if (isDimensionTool) {
          const snapped = snapPointForDimension(xMm, yMm, dimDraftStart, e.evt.shiftKey);
          setDimHoverSnap(snapped);
          return;
        }

        if (isPolygonTool) {
          const nPts = polyDraftPoints.length;
          const closeToStart =
            nPts >= 6 &&
            Math.hypot(xMm - polyDraftPoints[0], yMm - polyDraftPoints[1]) <= 14 / scale;
          if (closeToStart) {
            setPolyHoverPt({
              x: polyDraftPoints[0],
              y: polyDraftPoints[1],
              closeToStart: true,
              snappedToObj: true,
              angleSnapped: false,
            });
          } else {
            const snapped = snapPointForPolygon(xMm, yMm, polyDraftPoints, e.evt.shiftKey);
            setPolyHoverPt({ ...snapped, closeToStart: false });
          }
          return;
        }

        if (marquee) {
          setMarquee((prev) => (prev ? { ...prev, x2: xMm, y2: yMm } : null));
        }
      }
    }
  };

  const handleStageMouseUp = () => {
    if (shapeDraft) {
      const minX = Math.min(shapeDraft.x1, shapeDraft.x2);
      const maxX = Math.max(shapeDraft.x1, shapeDraft.x2);
      const minY = Math.min(shapeDraft.y1, shapeDraft.y2);
      const maxY = Math.max(shapeDraft.y1, shapeDraft.y2);
      const w = maxX - minX;
      const h = maxY - minY;
      const kind = shapeDraft.kind;
      setShapeDraft(null);
      if (w >= 50 && h >= 50) {
        addFreeRectOrCircle(kind, minX + w / 2, minY + h / 2, w, h);
      } else {
        // Ein einzelner Klick ohne Ziehen legt eine handliche 2 m × 1 m bzw. 1,5 m Standardform an
        addFreeRectOrCircle(
          kind,
          shapeDraft.x1,
          shapeDraft.y1,
          kind === 'circle' ? 1500 : 2000,
          kind === 'circle' ? 1500 : 1000,
        );
      }
      return;
    }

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
        const hitItemIds = new Set<string>();
        for (const it of visibleItems) {
          if (isLayerEffectivelyLocked(it.layerId, project.layers)) continue;
          const tpl = resolveTemplate(it.templateId);
          if (!tpl) continue;
          const effParts = getItemEffectiveParts(tpl, it);
          const body = effParts.filter((p) => p.role === 'body');
          const b = getWorldBoundsForParts(body.length > 0 ? body : effParts, it.x, it.y, it.rotation);
          const intersects =
            b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY;
          if (intersects) {
            if (it.groupId && editingGroupId !== it.groupId) {
              const grp = project.workstations.find((w) => w.id === it.groupId);
              if (grp) grp.itemIds.forEach((gid) => hitItemIds.add(gid));
              else hitItemIds.add(it.id);
            } else {
              hitItemIds.add(it.id);
            }
          }
        }

        const hitPolyIds: string[] = [];
        for (const poly of visiblePolygons) {
          if (isLayerEffectivelyLocked(poly.layerId, project.layers)) continue;
          const m = getFreeShapeMetrics(poly);
          const intersects =
            m.maxX >= minX && m.minX <= maxX && m.maxY >= minY && m.minY <= maxY;
          if (intersects) {
            hitPolyIds.push(poly.id);
          }
        }

        selectItemsAndPolygons(Array.from(hitItemIds), hitPolyIds);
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
      const myEffParts = getItemEffectiveParts(tpl, item);
      const activeParts = showClearance
        ? myEffParts
        : myEffParts.filter((p) => p.role === 'body');
      const myBounds = getWorldBoundsForParts(
        activeParts.length > 0 ? activeParts : myEffParts,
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
        const otherEffParts = getItemEffectiveParts(otherTpl, other);

        const otherBody = otherEffParts.filter((p) => p.role === 'body');
        if (otherBody.length > 0) {
          const b = getWorldBoundsForParts(otherBody, other.x, other.y, other.rotation);
          targetXs.push(b.minX, b.maxX);
          targetYs.push(b.minY, b.maxY);
        }
        if (showClearance) {
          const otherClear = otherEffParts.filter((p) => p.role === 'clearance');
          if (otherClear.length > 0) {
            const c = getWorldBoundsForParts(otherClear, other.x, other.y, other.rotation);
            targetXs.push(c.minX, c.maxX);
            targetYs.push(c.minY, c.maxY);
          }
        }
      }

      // Auch an Kanten von sichtbaren freien Formen (Rechtecke, Kreise, Polygone) ausrichten
      for (const poly of visiblePolygons) {
        const m = getFreeShapeMetrics(poly);
        for (const [wx, wy] of m.snapPoints) {
          targetXs.push(wx);
          targetYs.push(wy);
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
      project.items,
      resolveTemplate,
      scale,
      showClearance,
      snapEnabled,
      visibleItems,
      visiblePolygons,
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
          const effParts = getItemEffectiveParts(tpl, it);
          const body = effParts.filter((p) => p.role === 'body');
          const dx = multiDrag && selectedSet.has(it.id) && it.id !== multiDrag.anchorId ? multiDrag.dx : multiDrag && it.id === multiDrag.anchorId ? multiDrag.dx : 0;
          const dy = multiDrag && selectedSet.has(it.id) && it.id !== multiDrag.anchorId ? multiDrag.dy : multiDrag && it.id === multiDrag.anchorId ? multiDrag.dy : 0;
          const b = getWorldBoundsForParts(
            body.length > 0 ? body : effParts,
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
        const effParts = getItemEffectiveParts(tpl, it);
        const body = effParts.filter((p) => p.role === 'body');
        const b = getWorldBoundsForParts(
          body.length > 0 ? body : effParts,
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

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : isSpaceDown || isPanTool
      ? 'cursor-grab'
      : activeTool === 'calibrate' ||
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
        if (isZoneTool || isDimensionTool || isPolygonTool || isShapeDrawTool || isExportCropTool) {
          e.preventDefault();
          if (isDimensionTool && dimDraftStart) setDimDraftStart(null);
          if (isPolygonTool && polyDraftPoints.length >= 2) {
            setPolyDraftPoints((prev) => prev.slice(0, -2));
          }
          if (isShapeDrawTool) setShapeDraft(null);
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

      {/* Rechteck-/Kreis-Zeichenwerkzeug Banner */}
      {isShapeDrawTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-emerald-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          {activeTool === 'shape-circle'
            ? 'Kreis / Ellipse zeichnen: Auf dem Plan aufziehen (Shift = perfekter Kreis) · Esc = Beenden'
            : 'Rechteck zeichnen: Auf dem Plan aufziehen (Shift = Quadrat) · Maße danach exakt im Inspektor änderbar · Esc = Beenden'}
        </div>
      )}

      {/* Polygon-Zeichenwerkzeug Banner */}
      {isPolygonTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-emerald-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          {polyDraftPoints.length === 0
            ? 'Polygon zeichnen: Ersten Punkt anklicken (rastet an Ecken & Raster ein) · Esc = Beenden'
            : polyDraftPoints.length < 6
              ? 'Nächsten Punkt anklicken · Shift = 90°/45° · Enter = Linie beenden · Rechtsklick = zurück'
              : 'Startpunkt / Doppelklick / Enter = Polygon schließen · Shift = 90°/45° · Rechtsklick = zurück'}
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
        {/* Ebene 1: Grundriss-Bild -> darüber Raster -> darüber Zonen-Overlay */}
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

        {/* Ebene 2: Grundriss-Formen & Arbeitsplatz-Umrandungen (hinter den Objekten) */}
        <KonvaLayer
          listening={
            !isPanTool &&
            !isZoneTool &&
            !isDimensionTool &&
            !isPolygonTool &&
            !isShapeDrawTool &&
            !isExportCropTool
          }
        >
          {floorplanPolygons.map((poly) => {
            const locked = isLayerEffectivelyLocked(poly.layerId, project.layers);
            const layerOpacity = getLayerEffectiveOpacity(poly.layerId, project.layers);
            const isSel = selectedPolygonSet.has(poly.id);
            const isPolyFollower =
              multiPolyDrag !== null && isSel && poly.id !== multiPolyDrag.anchorId;
            return (
              <FreePolygonShape
                key={poly.id}
                polygon={poly}
                scale={scale}
                layerOpacity={layerOpacity}
                selected={isSel}
                showHandles={isSel && selectedPolygonIds.length === 1 && selectedItemIds.length === 0}
                locked={locked}
                draggable={activeTool === 'select' && !isSpaceDown}
                dragOffset={
                  isPolyFollower
                    ? { dx: multiPolyDrag.dx, dy: multiPolyDrag.dy }
                    : multiDrag && isSel
                      ? { dx: multiDrag.dx, dy: multiDrag.dy }
                      : undefined
                }
                onSelect={(additive) => {
                  if (activeTool !== 'select') return;
                  if (additive) togglePolygonSelection(poly.id);
                  else selectPolygon(poly.id);
                }}
                onDragDeltaMove={(dx, dy) => {
                  const st = useLayoutStore.getState();
                  if (st.selectedPolygonIds.length > 1 || st.selectedItemIds.length > 0) {
                    setMultiPolyDrag({ anchorId: poly.id, dx, dy });
                  }
                }}
                onMoveEnd={(dx, dy) => {
                  setMultiPolyDrag(null);
                  const st = useLayoutStore.getState();
                  const movingPolys = st.selectedPolygonIds.includes(poly.id)
                    ? st.selectedPolygonIds
                    : [poly.id];
                  movePolygonsBy(movingPolys, dx, dy, true);
                  if (st.selectedItemIds.length > 0 && st.selectedPolygonIds.includes(poly.id)) {
                    moveItemsBy(st.selectedItemIds, dx, dy, false);
                  }
                }}
                onUpdateRectOrCircle={(patch, rec) => updatePolygon(poly.id, patch, rec)}
                onVertexDragStart={() => pushHistorySnapshot()}
                onVertexDragMove={(vIdx, rawX, rawY, shiftKey) => {
                  const prevIdx =
                    vIdx > 0 ? vIdx - 1 : Math.floor(poly.points.length / 2) - 1;
                  const anchor =
                    prevIdx >= 0 && prevIdx !== vIdx
                      ? { x: poly.points[prevIdx * 2], y: poly.points[prevIdx * 2 + 1] }
                      : null;
                  const snapped = snapPointForDimension(rawX, rawY, anchor, shiftKey);
                  updatePolygonVertex(poly.id, vIdx, snapped.x, snapped.y, false);
                  return { x: snapped.x, y: snapped.y };
                }}
                onVertexDragEnd={(vIdx, x, y) => updatePolygonVertex(poly.id, vIdx, x, y, false)}
                onInsertVertex={(afterIdx, x, y) => insertPolygonVertex(poly.id, afterIdx, x, y)}
                onRemoveVertex={(vIdx) => removePolygonVertex(poly.id, vIdx)}
                getPointerWorldMm={getPointerWorldMm}
              />
            );
          })}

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

        {/* Ebene 3: Platzierte Betriebsmittel & Bauelemente */}
        <KonvaLayer
          listening={
            !isPanTool &&
            !isZoneTool &&
            !isDimensionTool &&
            !isPolygonTool &&
            !isShapeDrawTool &&
            !isExportCropTool
          }
        >
          {visibleItems.map((item) => {
            const tpl = resolveTemplate(item.templateId);
            if (!tpl) return null;

            const isSelected = selectedSet.has(item.id);
            const itemLocked = isLayerEffectivelyLocked(item.layerId, project.layers);
            const layerOpacity = getLayerEffectiveOpacity(item.layerId, project.layers);
            const dimmedByGroupEdit =
              Boolean(editingGroupId) && item.groupId !== editingGroupId;

            const isMovingFollower =
              (multiDrag !== null && selectedSet.has(item.id) && item.id !== multiDrag.anchorId) ||
              (multiPolyDrag !== null && selectedSet.has(item.id));

            const renderX =
              item.x +
              (multiDrag && selectedSet.has(item.id) && item.id !== multiDrag.anchorId
                ? multiDrag.dx
                : multiPolyDrag && selectedSet.has(item.id)
                  ? multiPolyDrag.dx
                  : 0);
            const renderY =
              item.y +
              (multiDrag && selectedSet.has(item.id) && item.id !== multiDrag.anchorId
                ? multiDrag.dy
                : multiPolyDrag && selectedSet.has(item.id)
                  ? multiPolyDrag.dy
                  : 0);
            void isMovingFollower;

            const effectiveParts = getItemEffectiveParts(tpl, item);
            const sortedParts = [...effectiveParts].sort((a, b) =>
              a.role === 'clearance' && b.role === 'body' ? -1 : 1,
            );
            const bodyParts = effectiveParts.filter((p) => p.role === 'body');
            const bodyBounds = getPartsBounds(bodyParts.length > 0 ? bodyParts : effectiveParts);
            const handleDistMm = Math.abs(bodyBounds.minY) + 28 / scale;

            const showSingleRotateHandle =
              isSelected && selectedItemIds.length === 1 && !itemLocked;
            const showResizeHandles = showSingleRotateHandle && isTemplateResizable(tpl);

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
                  const st = useLayoutStore.getState();
                  const currentSel = st.selectedItemIds;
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
                  if (movingSet.size > 1 || st.selectedPolygonIds.length > 0) {
                    setMultiDrag({ anchorId: item.id, dx, dy });
                  }
                }}
                onDragEnd={(e) => {
                  setSnapGuides([]);
                  const st = useLayoutStore.getState();
                  const currentSel = st.selectedItemIds;
                  const movingIds = currentSel.includes(item.id) ? currentSel : [item.id];
                  const dx = Math.round(e.target.x() - item.x);
                  const dy = Math.round(e.target.y() - item.y);
                  setMultiDrag(null);
                  if (dx !== 0 || dy !== 0) {
                    moveItemsBy(movingIds, dx, dy, true);
                    if (st.selectedPolygonIds.length > 0 && currentSel.includes(item.id)) {
                      movePolygonsBy(st.selectedPolygonIds, dx, dy, false);
                    }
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

                {/* Zieh-Griffe für skalierbare Bauelemente (Breite rechts + Tiefe unten, 5-cm-Snap) */}
                {showResizeHandles && (
                  <>
                    {/* Rechter Griff: Breite / Länge */}
                    <Rect
                      x={bodyBounds.maxX - 5 / scale}
                      y={-5 / scale}
                      width={10 / scale}
                      height={10 / scale}
                      cornerRadius={2 / scale}
                      fill="#10b981"
                      stroke="#ffffff"
                      strokeWidth={1.8 / scale}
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
                        const localX = e.target.x() + 5 / scale;
                        const rawWidth = Math.max(50, Math.round((localX * 2) / 50) * 50);
                        updateItem(item.id, { customWidthMm: rawWidth }, false);
                        e.target.position({ x: rawWidth / 2 - 5 / scale, y: -5 / scale });
                      }}
                      onDragEnd={(e) => {
                        e.cancelBubble = true;
                        e.target.position({ x: bodyBounds.maxX - 5 / scale, y: -5 / scale });
                      }}
                    />
                    {/* Unterer Griff: Tiefe / Stärke */}
                    <Rect
                      x={-5 / scale}
                      y={bodyBounds.maxY - 5 / scale}
                      width={10 / scale}
                      height={10 / scale}
                      cornerRadius={2 / scale}
                      fill="#10b981"
                      stroke="#ffffff"
                      strokeWidth={1.8 / scale}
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
                        const localY = e.target.y() + 5 / scale;
                        const rawHeight = Math.max(50, Math.round((localY * 2) / 50) * 50);
                        updateItem(item.id, { customHeightMm: rawHeight }, false);
                        e.target.position({ x: -5 / scale, y: rawHeight / 2 - 5 / scale });
                      }}
                      onDragEnd={(e) => {
                        e.cancelBubble = true;
                        e.target.position({ x: -5 / scale, y: bodyBounds.maxY - 5 / scale });
                      }}
                    />
                  </>
                )}
              </Group>
            );
          })}
        </KonvaLayer>

        {/* Ebene 4: Freie Formen (Fluchtwege/Sonderformen), Zonen-Labels, AP-Beschriftungen, Maßlinien & Texte */}
        <KonvaLayer
          listening={
            !isPanTool &&
            !isZoneTool &&
            !isDimensionTool &&
            !isPolygonTool &&
            !isShapeDrawTool &&
            !isExportCropTool
          }
        >
          {foregroundPolygons.map((poly) => {
            const locked = isLayerEffectivelyLocked(poly.layerId, project.layers);
            const layerOpacity = getLayerEffectiveOpacity(poly.layerId, project.layers);
            const isSel = selectedPolygonSet.has(poly.id);
            const isPolyFollower =
              multiPolyDrag !== null && isSel && poly.id !== multiPolyDrag.anchorId;
            return (
              <FreePolygonShape
                key={poly.id}
                polygon={poly}
                scale={scale}
                layerOpacity={layerOpacity}
                selected={isSel}
                showHandles={isSel && selectedPolygonIds.length === 1 && selectedItemIds.length === 0}
                locked={locked}
                draggable={activeTool === 'select' && !isSpaceDown}
                dragOffset={
                  isPolyFollower
                    ? { dx: multiPolyDrag.dx, dy: multiPolyDrag.dy }
                    : multiDrag && isSel
                      ? { dx: multiDrag.dx, dy: multiDrag.dy }
                      : undefined
                }
                onSelect={(additive) => {
                  if (activeTool !== 'select') return;
                  if (additive) togglePolygonSelection(poly.id);
                  else selectPolygon(poly.id);
                }}
                onDragDeltaMove={(dx, dy) => {
                  const st = useLayoutStore.getState();
                  if (st.selectedPolygonIds.length > 1 || st.selectedItemIds.length > 0) {
                    setMultiPolyDrag({ anchorId: poly.id, dx, dy });
                  }
                }}
                onMoveEnd={(dx, dy) => {
                  setMultiPolyDrag(null);
                  const st = useLayoutStore.getState();
                  const movingPolys = st.selectedPolygonIds.includes(poly.id)
                    ? st.selectedPolygonIds
                    : [poly.id];
                  movePolygonsBy(movingPolys, dx, dy, true);
                  if (st.selectedItemIds.length > 0 && st.selectedPolygonIds.includes(poly.id)) {
                    moveItemsBy(st.selectedItemIds, dx, dy, false);
                  }
                }}
                onUpdateRectOrCircle={(patch, rec) => updatePolygon(poly.id, patch, rec)}
                onVertexDragStart={() => pushHistorySnapshot()}
                onVertexDragMove={(vIdx, rawX, rawY, shiftKey) => {
                  const prevIdx =
                    vIdx > 0 ? vIdx - 1 : Math.floor(poly.points.length / 2) - 1;
                  const anchor =
                    prevIdx >= 0 && prevIdx !== vIdx
                      ? { x: poly.points[prevIdx * 2], y: poly.points[prevIdx * 2 + 1] }
                      : null;
                  const snapped = snapPointForDimension(rawX, rawY, anchor, shiftKey);
                  updatePolygonVertex(poly.id, vIdx, snapped.x, snapped.y, false);
                  return { x: snapped.x, y: snapped.y };
                }}
                onVertexDragEnd={(vIdx, x, y) => updatePolygonVertex(poly.id, vIdx, x, y, false)}
                onInsertVertex={(afterIdx, x, y) => insertPolygonVertex(poly.id, afterIdx, x, y)}
                onRemoveVertex={(vIdx) => removePolygonVertex(poly.id, vIdx)}
                getPointerWorldMm={getPointerWorldMm}
              />
            );
          })}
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
            const layerOpacity = getLayerEffectiveOpacity(dim.layerId, project.layers);
            return (
              <DimensionLineShape
                key={dim.id}
                x1={dim.x1}
                y1={dim.y1}
                x2={dim.x2}
                y2={dim.y2}
                label={dim.label}
                color={dim.color}
                layerOpacity={layerOpacity}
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

          {/* Live-Vorschau beim Aufziehen eines freien Rechtecks oder Kreises */}
          {shapeDraft && (() => {
            const rx = Math.min(shapeDraft.x1, shapeDraft.x2);
            const ry = Math.min(shapeDraft.y1, shapeDraft.y2);
            const rw = Math.abs(shapeDraft.x2 - shapeDraft.x1);
            const rh = Math.abs(shapeDraft.y2 - shapeDraft.y1);
            const label = `${formatSmartMm(rw)} × ${formatSmartMm(rh)}`;
            return (
              <Group>
                {shapeDraft.kind === 'circle' ? (
                  <Ellipse
                    x={rx + rw / 2}
                    y={ry + rh / 2}
                    radiusX={Math.max(10, rw / 2)}
                    radiusY={Math.max(10, rh / 2)}
                    fill="rgba(16, 185, 129, 0.16)"
                    stroke="#059669"
                    strokeWidth={2 / scale}
                    dash={[6 / scale, 4 / scale]}
                  />
                ) : (
                  <Rect
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    fill="rgba(16, 185, 129, 0.16)"
                    stroke="#059669"
                    strokeWidth={2 / scale}
                    dash={[6 / scale, 4 / scale]}
                  />
                )}
                {(rw > 80 || rh > 80) && (
                  <Text
                    x={rx + rw / 2 - 70 / scale}
                    y={ry + rh / 2 - 8 / scale}
                    width={140 / scale}
                    align="center"
                    text={label}
                    fontSize={12.5 / scale}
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

          {/* Live-Vorschau beim Zeichnen eines freien Polygons (inkl. Länge & Winkelanzeige!) */}
          {isPolygonTool && (polyDraftPoints.length > 0 || polyHoverPt) && (() => {
            const n = polyDraftPoints.length;
            const lastX = n >= 2 ? polyDraftPoints[n - 2] : null;
            const lastY = n >= 2 ? polyDraftPoints[n - 1] : null;
            const prevX = n >= 4 ? polyDraftPoints[n - 4] : null;
            const prevY = n >= 4 ? polyDraftPoints[n - 3] : null;
            const previewPts = polyHoverPt
              ? [...polyDraftPoints, polyHoverPt.x, polyHoverPt.y]
              : polyDraftPoints;
            const segLen =
              lastX !== null && lastY !== null && polyHoverPt
                ? Math.hypot(polyHoverPt.x - lastX, polyHoverPt.y - lastY)
                : 0;

            // Winkelberechnung für Live-Winkelbogen & Grad-Anzeige am Scheitelpunkt
            let angleOverlay: {
              deg: number;
              label: string;
              arcStartDeg: number;
              arcSweepDeg: number;
              labelX: number;
              labelY: number;
              isClean: boolean;
              refGuide?: number[];
            } | null = null;

            if (lastX !== null && lastY !== null && polyHoverPt && segLen >= 20) {
              const curAngleRad = Math.atan2(polyHoverPt.y - lastY, polyHoverPt.x - lastX);
              const refAngleRad =
                prevX !== null && prevY !== null
                  ? Math.atan2(prevY - lastY, prevX - lastX)
                  : 0; // Bei der 1. Kante: Referenz = Horizontale (+X)

              const signedDeltaRad = Math.atan2(
                Math.sin(curAngleRad - refAngleRad),
                Math.cos(curAngleRad - refAngleRad),
              );
              const absDeg = Math.abs((signedDeltaRad * 180) / Math.PI);
              const rounded1 = Math.round(absDeg * 10) / 10;
              const isWhole = Math.abs(rounded1 - Math.round(rounded1)) < 0.05;
              const isClean =
                Boolean(polyHoverPt.angleSnapped) ||
                [0, 45, 90, 135, 180].some((c) => Math.abs(absDeg - c) < 0.15);
              const label = isWhole
                ? `${Math.round(rounded1)}°`
                : `${rounded1.toFixed(1).replace('.', ',')}°`;

              const startRad = signedDeltaRad >= 0 ? refAngleRad : curAngleRad;
              const sweepDeg = Math.abs((signedDeltaRad * 180) / Math.PI);
              const bisectorRad = refAngleRad + signedDeltaRad / 2;
              const labelDist = 42 / scale;

              angleOverlay = {
                deg: absDeg,
                label,
                arcStartDeg: (startRad * 180) / Math.PI,
                arcSweepDeg: sweepDeg,
                labelX: lastX + Math.cos(bisectorRad) * labelDist,
                labelY: lastY + Math.sin(bisectorRad) * labelDist,
                isClean,
                refGuide:
                  prevX === null
                    ? [lastX, lastY, lastX + 36 / scale, lastY]
                    : undefined,
              };
            }

            return (
              <Group>
                {previewPts.length >= 6 && (
                  <Line
                    points={previewPts}
                    closed
                    fill="#10b981"
                    opacity={0.14}
                  />
                )}
                {polyDraftPoints.length >= 4 && (
                  <Line
                    points={polyDraftPoints}
                    stroke="#059669"
                    strokeWidth={2.2 / scale}
                    lineJoin="round"
                  />
                )}
                {lastX !== null && lastY !== null && polyHoverPt && (
                  <>
                    <Line
                      points={[lastX, lastY, polyHoverPt.x, polyHoverPt.y]}
                      stroke={polyHoverPt.angleSnapped ? '#10b981' : '#059669'}
                      strokeWidth={(polyHoverPt.angleSnapped ? 2.2 : 1.8) / scale}
                      dash={[6 / scale, 4 / scale]}
                    />

                    {/* Winkelbogen + exakte Gradanzeige am Scheitelpunkt */}
                    {angleOverlay && (
                      <>
                        {angleOverlay.refGuide && (
                          <Line
                            points={angleOverlay.refGuide}
                            stroke="#94a3b8"
                            strokeWidth={1.1 / scale}
                            dash={[3 / scale, 3 / scale]}
                          />
                        )}
                        {angleOverlay.arcSweepDeg > 1 && angleOverlay.arcSweepDeg < 179.5 && (
                          <Arc
                            x={lastX}
                            y={lastY}
                            innerRadius={0}
                            outerRadius={24 / scale}
                            rotation={angleOverlay.arcStartDeg}
                            angle={angleOverlay.arcSweepDeg}
                            fill={angleOverlay.isClean ? 'rgba(16, 185, 129, 0.20)' : 'rgba(51, 65, 85, 0.10)'}
                            stroke={angleOverlay.isClean ? '#059669' : '#64748b'}
                            strokeWidth={1.3 / scale}
                          />
                        )}
                        <Text
                          x={angleOverlay.labelX - 32 / scale}
                          y={angleOverlay.labelY - 7 / scale}
                          width={64 / scale}
                          align="center"
                          text={angleOverlay.label}
                          fontSize={11.5 / scale}
                          fontStyle="bold"
                          fontFamily="ui-monospace, monospace"
                          fill={angleOverlay.isClean ? '#047857' : '#334155'}
                          stroke="#ffffff"
                          strokeWidth={3.2 / scale}
                          fillAfterStrokeEnabled={true}
                        />
                      </>
                    )}

                    {/* Kantenlänge in der Mitte des aktiven Segments */}
                    {segLen >= 20 && (
                      <Text
                        x={(lastX + polyHoverPt.x) / 2 - 45 / scale}
                        y={(lastY + polyHoverPt.y) / 2 - 18 / scale}
                        width={90 / scale}
                        align="center"
                        text={formatSmartMm(segLen)}
                        fontSize={12 / scale}
                        fontStyle="bold"
                        fontFamily="ui-monospace, monospace"
                        fill="#065f46"
                        stroke="#ffffff"
                        strokeWidth={3.5 / scale}
                        fillAfterStrokeEnabled={true}
                      />
                    )}
                  </>
                )}
                {Array.from({ length: Math.floor(n / 2) }, (_, i) => (
                  <Circle
                    key={i}
                    x={polyDraftPoints[i * 2]}
                    y={polyDraftPoints[i * 2 + 1]}
                    radius={(i === 0 && polyHoverPt?.closeToStart ? 9 : 5) / scale}
                    fill={i === 0 && polyHoverPt?.closeToStart ? '#10b981' : '#ffffff'}
                    stroke="#059669"
                    strokeWidth={2 / scale}
                  />
                ))}
                {polyHoverPt && !polyHoverPt.closeToStart && (
                  <Circle
                    x={polyHoverPt.x}
                    y={polyHoverPt.y}
                    radius={(polyHoverPt.snappedToObj ? 6 : 4) / scale}
                    fill={polyHoverPt.snappedToObj ? '#10b981' : '#059669'}
                    stroke="#ffffff"
                    strokeWidth={1.8 / scale}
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
                  color={dimensionColor}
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
