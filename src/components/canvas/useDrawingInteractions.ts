import { useCallback, useEffect, useState } from 'react';
import type {
  ActiveTool,
  CalibrationPoint,
  CropRectMm,
  DimensionLine,
  EquipmentTemplate,
  FloorPlanData,
  FreePolygon,
  Layer,
  PlacedItem,
  WorkstationGroup,
} from '../../types/layout';
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getWorldBoundsForParts,
} from '../../utils/geometry';
import { isLayerEffectivelyLocked } from '../../utils/layerTree';
import type { DimHoverSnap, MarqueeRect, PolyHoverPt, ShapeDraft } from './types';

interface UseDrawingInteractionsParams {
  activeTool: ActiveTool;
  isDimensionTool: boolean;
  isPolygonTool: boolean;
  isShapeDrawTool: boolean;
  scale: number;
  floorPlan: FloorPlanData;
  layers: Layer[];
  workstations: WorkstationGroup[];
  visibleItems: PlacedItem[];
  visiblePolygons: FreePolygon[];
  editingGroupId: string | null;
  resolveTemplate: (templateId: string) => EquipmentTemplate | undefined;
  snapPointForDimension: (
    rawX: number,
    rawY: number,
    anchorPt: { x: number; y: number } | null,
    shiftKey: boolean,
  ) => { x: number; y: number; snappedToObj: boolean };
  snapPointForPolygon: (
    rawX: number,
    rawY: number,
    draftPts: number[],
    shiftKey: boolean,
  ) => { x: number; y: number; snappedToObj: boolean; angleSnapped: boolean };
  addDimension: (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    label?: string,
  ) => DimensionLine | null;
  addPolygon: (points: number[], closed: boolean) => FreePolygon | null;
  addFreeRectOrCircle: (
    kind: 'rect' | 'circle',
    cxMm: number,
    cyMm: number,
    widthMm: number,
    heightMm: number,
  ) => FreePolygon | null;
  addCalibrationPoint: (point: CalibrationPoint) => void;
  setExportCropRect: (rect: CropRectMm | null) => void;
  openExportModal: () => void;
  selectItemsAndPolygons: (itemIds: string[], polyIds: string[]) => void;
}

export function useDrawingInteractions({
  activeTool,
  isDimensionTool,
  isPolygonTool,
  isShapeDrawTool,
  scale,
  floorPlan,
  layers,
  workstations,
  visibleItems,
  visiblePolygons,
  editingGroupId,
  resolveTemplate,
  snapPointForDimension,
  snapPointForPolygon,
  addDimension,
  addPolygon,
  addFreeRectOrCircle,
  addCalibrationPoint,
  setExportCropRect,
  openExportModal,
  selectItemsAndPolygons,
}: UseDrawingInteractionsParams) {
  // Rahmen-Auswahl (Marquee)
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);

  // Maßlinie im Zeichnen (Startpunkt + aktueller Fangpunkt)
  const [dimDraftStart, setDimDraftStart] = useState<{ x: number; y: number } | null>(null);
  const [dimHoverSnap, setDimHoverSnap] = useState<DimHoverSnap | null>(null);

  // Direktes Polygon im Zeichnen (Welt-mm Koordinaten [x0, y0, x1, y1, ...])
  const [polyDraftPoints, setPolyDraftPoints] = useState<number[]>([]);
  const [polyHoverPt, setPolyHoverPt] = useState<PolyHoverPt | null>(null);

  // Direktes Rechteck / Kreis / Linie im Aufziehen
  const [shapeDraft, setShapeDraft] = useState<ShapeDraft | null>(null);

  // Druckausschnitt aufziehen (export-area Tool)
  const [cropDraft, setCropDraft] = useState<MarqueeRect | null>(null);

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

  const startExportCrop = useCallback((xMm: number, yMm: number) => {
    setCropDraft({ x1: xMm, y1: yMm, x2: xMm, y2: yMm });
  }, []);

  const handleDimensionClick = useCallback(
    (xMm: number, yMm: number, shiftKey: boolean) => {
      const snapped = snapPointForDimension(xMm, yMm, dimDraftStart, shiftKey);
      if (!dimDraftStart) {
        setDimDraftStart({ x: snapped.x, y: snapped.y });
      } else {
        addDimension(dimDraftStart.x, dimDraftStart.y, snapped.x, snapped.y);
        setDimDraftStart(null);
      }
    },
    [addDimension, dimDraftStart, snapPointForDimension],
  );

  const startShapeDraw = useCallback(
    (xMm: number, yMm: number) => {
      const snapped = snapPointForDimension(xMm, yMm, null, false);
      setShapeDraft({
        kind:
          activeTool === 'shape-circle'
            ? 'circle'
            : activeTool === 'shape-line'
              ? 'line'
              : 'rect',
        x1: snapped.x,
        y1: snapped.y,
        x2: snapped.x,
        y2: snapped.y,
      });
    },
    [activeTool, snapPointForDimension],
  );

  const handlePolygonClick = useCallback(
    (xMm: number, yMm: number, detail: number, shiftKey: boolean) => {
      const nPts = polyDraftPoints.length;
      const lastPt =
        nPts >= 2 ? { x: polyDraftPoints[nPts - 2], y: polyDraftPoints[nPts - 1] } : null;
      const snapped = snapPointForPolygon(xMm, yMm, polyDraftPoints, shiftKey);

      // Doppelklick schließt ab
      if (detail >= 2 && nPts >= 4) {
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
    },
    [addPolygon, polyDraftPoints, scale, snapPointForPolygon],
  );

  const handleCalibrationClick = useCallback(
    (xMm: number, yMm: number) => {
      if (!floorPlan.pxPerMm) return;
      const xPx = (xMm - floorPlan.offsetX) * floorPlan.pxPerMm;
      const yPx = (yMm - floorPlan.offsetY) * floorPlan.pxPerMm;
      addCalibrationPoint({ xMm, yMm, xPx, yPx });
    },
    [addCalibrationPoint, floorPlan.offsetX, floorPlan.offsetY, floorPlan.pxPerMm],
  );

  const startMarquee = useCallback((xMm: number, yMm: number) => {
    setMarquee({ x1: xMm, y1: yMm, x2: xMm, y2: yMm });
  }, []);

  const handleDrawingMouseMove = useCallback(
    (xMm: number, yMm: number, shiftKey: boolean) => {
      if (cropDraft) {
        setCropDraft((prev) => (prev ? { ...prev, x2: xMm, y2: yMm } : null));
        return;
      }

      if (shapeDraft) {
        if (shapeDraft.kind === 'line') {
          const snapped = snapPointForDimension(
            xMm,
            yMm,
            { x: shapeDraft.x1, y: shapeDraft.y1 },
            shiftKey,
          );
          setShapeDraft((prev) => (prev ? { ...prev, x2: snapped.x, y2: snapped.y } : null));
          return;
        }
        const snapped = snapPointForDimension(xMm, yMm, null, false);
        let nx = snapped.x;
        let ny = snapped.y;
        if (shiftKey) {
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
        const snapped = snapPointForDimension(xMm, yMm, dimDraftStart, shiftKey);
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
          const snapped = snapPointForPolygon(xMm, yMm, polyDraftPoints, shiftKey);
          setPolyHoverPt({ ...snapped, closeToStart: false });
        }
        return;
      }

      if (marquee) {
        setMarquee((prev) => (prev ? { ...prev, x2: xMm, y2: yMm } : null));
      }
    },
    [
      cropDraft,
      dimDraftStart,
      isDimensionTool,
      isPolygonTool,
      marquee,
      polyDraftPoints,
      scale,
      shapeDraft,
      snapPointForDimension,
      snapPointForPolygon,
    ],
  );

  // Gibt true zurück, wenn shapeDraft oder cropDraft das MouseUp-Event früh beendet hat
  const handleShapeOrCropMouseUp = useCallback((): boolean => {
    if (shapeDraft) {
      const kind = shapeDraft.kind;
      const { x1, y1, x2, y2 } = shapeDraft;
      setShapeDraft(null);
      if (kind === 'line') {
        if (Math.hypot(x2 - x1, y2 - y1) >= 20) {
          addPolygon([Math.round(x1), Math.round(y1), Math.round(x2), Math.round(y2)], false);
        } else {
          // Einzelklick erzeugt eine 2 m lange horizontale Linie
          addPolygon([Math.round(x1), Math.round(y1), Math.round(x1 + 2000), Math.round(y1)], false);
        }
        return true;
      }
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      const minY = Math.min(y1, y2);
      const maxY = Math.max(y1, y2);
      const w = maxX - minX;
      const h = maxY - minY;
      if (w >= 50 && h >= 50) {
        addFreeRectOrCircle(kind, minX + w / 2, minY + h / 2, w, h);
      } else {
        // Ein einzelner Klick ohne Ziehen legt eine handliche 2 m × 1 m bzw. 1,5 m Standardform an
        addFreeRectOrCircle(
          kind,
          x1,
          y1,
          kind === 'circle' ? 1500 : 2000,
          kind === 'circle' ? 1500 : 1000,
        );
      }
      return true;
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
      return true;
    }

    return false;
  }, [addFreeRectOrCircle, addPolygon, cropDraft, openExportModal, setExportCropRect, shapeDraft]);

  const finishMarquee = useCallback(() => {
    if (!marquee) return;
    const minX = Math.min(marquee.x1, marquee.x2);
    const maxX = Math.max(marquee.x1, marquee.x2);
    const minY = Math.min(marquee.y1, marquee.y2);
    const maxY = Math.max(marquee.y1, marquee.y2);

    // Nur als Rahmen-Auswahl werten, wenn wirklich gezogen wurde (> 5 px)
    if ((maxX - minX) * scale > 5 || (maxY - minY) * scale > 5) {
      const hitItemIds = new Set<string>();
      for (const it of visibleItems) {
        if (isLayerEffectivelyLocked(it.layerId, layers)) continue;
        const tpl = resolveTemplate(it.templateId);
        if (!tpl) continue;
        const effParts = getItemEffectiveParts(tpl, it);
        const body = effParts.filter((p) => p.role === 'body');
        const b = getWorldBoundsForParts(body.length > 0 ? body : effParts, it.x, it.y, it.rotation);
        const intersects =
          b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY;
        if (intersects) {
          if (it.groupId && editingGroupId !== it.groupId) {
            const grp = workstations.find((w) => w.id === it.groupId);
            if (grp) grp.itemIds.forEach((gid) => hitItemIds.add(gid));
            else hitItemIds.add(it.id);
          } else {
            hitItemIds.add(it.id);
          }
        }
      }

      const hitPolyIds: string[] = [];
      for (const poly of visiblePolygons) {
        if (isLayerEffectivelyLocked(poly.layerId, layers)) continue;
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
  }, [
    editingGroupId,
    layers,
    marquee,
    resolveTemplate,
    scale,
    selectItemsAndPolygons,
    visibleItems,
    visiblePolygons,
    workstations,
  ]);

  const cancelDraftsOnContextMenu = useCallback(
    (isExportCropTool: boolean) => {
      if (isDimensionTool && dimDraftStart) setDimDraftStart(null);
      if (isPolygonTool && polyDraftPoints.length >= 2) {
        setPolyDraftPoints((prev) => prev.slice(0, -2));
      }
      if (isShapeDrawTool) setShapeDraft(null);
      if (isExportCropTool) setCropDraft(null);
    },
    [dimDraftStart, isDimensionTool, isPolygonTool, isShapeDrawTool, polyDraftPoints.length],
  );

  const clearMarquee = useCallback(() => {
    setMarquee(null);
  }, []);

  return {
    marquee,
    dimDraftStart,
    dimHoverSnap,
    polyDraftPoints,
    polyHoverPt,
    shapeDraft,
    cropDraft,
    startExportCrop,
    handleDimensionClick,
    startShapeDraw,
    handlePolygonClick,
    handleCalibrationClick,
    startMarquee,
    handleDrawingMouseMove,
    handleShapeOrCropMouseUp,
    finishMarquee,
    cancelDraftsOnContextMenu,
    clearMarquee,
  };
}
