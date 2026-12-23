import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EquipmentTemplate, FloorPlanData, FreePolygon, Layer, PlacedItem } from '../../types/layout';
import { ROOT_FLOORPLAN_LAYER_ID, isLayerEffectivelyVisible } from '../../utils/layerTree';
import {
  buildFloorPlanEdgeMap,
  buildRulerScene,
  computeAutoRuler,
  type RulerFloorPlanMode,
} from '../../utils/rulerGeometry';
import type { CanvasNodeRefs } from './types';

interface UseRulerInteractionParams {
  nodeRefs: CanvasNodeRefs;
  isRulerTool: boolean;
  showLiveDragDistances: boolean;
  showClearance: boolean;
  scale: number;
  floorPlan: FloorPlanData;
  processedFloorPlanImg: HTMLCanvasElement | HTMLImageElement | null;
  layers: Layer[];
  visibleItems: PlacedItem[];
  visiblePolygons: FreePolygon[];
  resolveTemplate: (templateId: string) => EquipmentTemplate | undefined;
  snapPointForDimension: (
    rawX: number,
    rawY: number,
    anchorPt: { x: number; y: number } | null,
    shiftKey: boolean,
  ) => { x: number; y: number; snappedToObj: boolean };
}

export function useRulerInteraction({
  nodeRefs,
  isRulerTool,
  showLiveDragDistances,
  showClearance,
  scale,
  floorPlan,
  processedFloorPlanImg,
  layers,
  visibleItems,
  visiblePolygons,
  resolveTemplate,
  snapPointForDimension,
}: UseRulerInteractionParams) {
  const [rulerFloorPlanMode, setRulerFloorPlanMode] = useState<RulerFloorPlanMode>('normal');

  useEffect(() => {
    if (!isRulerTool) {
      nodeRefs.rulerAutoRef.current = null;
      nodeRefs.rulerMeasureRef.current = null;
    }
  }, [isRulerTool, nodeRefs]);

  // Vektor-Kanten-Index für das PowerToys-Lineal (wird nur im Lineal-Modus berechnet)
  const rulerScene = useMemo(() => {
    if (!isRulerTool) return null;
    return buildRulerScene(visibleItems, visiblePolygons, resolveTemplate, showClearance);
  }, [isRulerTool, resolveTemplate, showClearance, visibleItems, visiblePolygons]);

  // Einmalige Graustufen-Kantenkarte des geladenen Grundrisses (für Lineal & Live-Abstände beim Ziehen)
  const floorPlanEdgeMap = useMemo(() => {
    if ((!isRulerTool && !showLiveDragDistances) || rulerFloorPlanMode === 'off') return null;
    if (!processedFloorPlanImg || !floorPlan.pxPerMm) return null;
    if (!isLayerEffectivelyVisible(ROOT_FLOORPLAN_LAYER_ID, layers)) return null;
    return buildFloorPlanEdgeMap(
      processedFloorPlanImg,
      floorPlan.offsetX,
      floorPlan.offsetY,
      floorPlan.pxPerMm,
    );
  }, [
    processedFloorPlanImg,
    isRulerTool,
    floorPlan.offsetX,
    floorPlan.offsetY,
    floorPlan.pxPerMm,
    layers,
    rulerFloorPlanMode,
    showLiveDragDistances,
  ]);

  const handleRulerMouseDown = useCallback(
    (xMm: number, yMm: number) => {
      const snapped = snapPointForDimension(xMm, yMm, null, false);
      nodeRefs.rulerMeasureRef.current = {
        x1: snapped.x,
        y1: snapped.y,
        x2: snapped.x,
        y2: snapped.y,
        snappedStart: snapped.snappedToObj,
        snappedEnd: snapped.snappedToObj,
        dragging: true,
      };
      nodeRefs.rulerShapeRef.current?.getLayer()?.batchDraw();
    },
    [nodeRefs, snapPointForDimension],
  );

  const handleRulerMouseMove = useCallback(
    (xMm: number, yMm: number, shiftKey: boolean) => {
      if (nodeRefs.rulerMeasureRef.current?.dragging) {
        const m = nodeRefs.rulerMeasureRef.current;
        const snapped = snapPointForDimension(xMm, yMm, { x: m.x1, y: m.y1 }, shiftKey);
        m.x2 = snapped.x;
        m.y2 = snapped.y;
        m.snappedEnd = snapped.snappedToObj;
        nodeRefs.rulerAutoRef.current = null;
      } else if (rulerScene) {
        nodeRefs.rulerAutoRef.current = computeAutoRuler(rulerScene, xMm, yMm, {
          edgeMap: floorPlanEdgeMap,
          mode: rulerFloorPlanMode,
        });
      }
      nodeRefs.rulerShapeRef.current?.getLayer()?.batchDraw();
    },
    [floorPlanEdgeMap, nodeRefs, rulerFloorPlanMode, rulerScene, snapPointForDimension],
  );

  const handleRulerMouseUp = useCallback((): boolean => {
    if (!nodeRefs.rulerMeasureRef.current?.dragging) return false;
    const m = nodeRefs.rulerMeasureRef.current;
    const distPx = Math.hypot(m.x2 - m.x1, m.y2 - m.y1) * scale;
    if (distPx <= 5) {
      // Einfacher Klick ohne Ziehen löscht eine angepinnte Messung sauber
      nodeRefs.rulerMeasureRef.current = null;
    } else {
      m.dragging = false;
    }
    nodeRefs.rulerShapeRef.current?.getLayer()?.batchDraw();
    return true;
  }, [nodeRefs, scale]);

  const clearRulerAutoOnLeave = useCallback(() => {
    if (nodeRefs.rulerAutoRef.current) {
      nodeRefs.rulerAutoRef.current = null;
      nodeRefs.rulerShapeRef.current?.getLayer()?.batchDraw();
    }
  }, [nodeRefs]);

  const clearRulerMeasureOnCancel = useCallback(() => {
    if (nodeRefs.rulerMeasureRef.current) {
      nodeRefs.rulerMeasureRef.current = null;
      nodeRefs.rulerShapeRef.current?.getLayer()?.batchDraw();
    }
  }, [nodeRefs]);

  const changeRulerFloorPlanMode = useCallback(
    (mode: RulerFloorPlanMode) => {
      setRulerFloorPlanMode(mode);
      nodeRefs.rulerAutoRef.current = null;
      nodeRefs.rulerShapeRef.current?.getLayer()?.batchDraw();
    },
    [nodeRefs],
  );

  return {
    rulerFloorPlanMode,
    changeRulerFloorPlanMode,
    floorPlanEdgeMap,
    handleRulerMouseDown,
    handleRulerMouseMove,
    handleRulerMouseUp,
    clearRulerAutoOnLeave,
    clearRulerMeasureOnCancel,
  };
}
