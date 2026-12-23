import { useCallback, useRef } from 'react';
import type { ActiveTool, FloorPlanData, FloorPlanEraseOp } from '../../types/layout';
import { getBrushCellsAlongSegment } from '../../utils/zoneCanvas';
import type { CanvasNodeRefs, FloorPlanEraseDraft, ZoneStrokeState } from './types';

interface UseZoneBrushInteractionParams {
  nodeRefs: CanvasNodeRefs;
  activeTool: ActiveTool;
  activeZoneId: string | null;
  zoneCellSizeMm: number;
  zoneBrushRadiusCells: number;
  floorPlan: FloorPlanData;
  floorPlanEraserSizeMm: number;
  pushHistorySnapshot: () => void;
  paintZoneCells: (cellKeys: string[], zoneId: string | null) => void;
  addFloorPlanEraseOp: (op: FloorPlanEraseOp) => void;
}

export function useZoneBrushInteraction({
  nodeRefs,
  activeTool,
  activeZoneId,
  zoneCellSizeMm,
  zoneBrushRadiusCells,
  floorPlan,
  floorPlanEraserSizeMm,
  pushHistorySnapshot,
  paintZoneCells,
  addFloorPlanEraseOp,
}: UseZoneBrushInteractionParams) {
  // Zonen-Malen State (Ref für flüssige Segment-Interpolation ohne Re-Render-Lag)
  const zoneStrokeRef = useRef<ZoneStrokeState | null>(null);
  // Grundriss-Radiergummi Entwurf (Zero-Render über Konva-Refs)
  const fpEraseDraftRef = useRef<FloorPlanEraseDraft | null>(null);

  const handleZoneMouseDown = useCallback(
    (xMm: number, yMm: number, button: number) => {
      const mode: 'paint' | 'erase' =
        activeTool === 'zone-erase' || button === 2 ? 'erase' : 'paint';
      if (mode === 'paint' && !activeZoneId) return;

      pushHistorySnapshot();
      zoneStrokeRef.current = { active: true, mode, lastXMm: xMm, lastYMm: yMm };
      const keys = getBrushCellsAlongSegment(
        xMm,
        yMm,
        xMm,
        yMm,
        zoneCellSizeMm,
        zoneBrushRadiusCells,
      );
      paintZoneCells(keys, mode === 'paint' ? activeZoneId : null);
    },
    [activeTool, activeZoneId, paintZoneCells, pushHistorySnapshot, zoneBrushRadiusCells, zoneCellSizeMm],
  );

  const handleFloorPlanEraseMouseDown = useCallback(
    (xMm: number, yMm: number) => {
      if (!floorPlan.imageDataUrl || !floorPlan.pxPerMm) return;
      if (activeTool === 'floorplan-erase-rect') {
        fpEraseDraftRef.current = { kind: 'rect', x1: xMm, y1: yMm, x2: xMm, y2: yMm };
        if (nodeRefs.fpEraseRectRef.current) {
          nodeRefs.fpEraseRectRef.current.setAttrs({
            x: xMm,
            y: yMm,
            width: 0,
            height: 0,
            visible: true,
          });
          nodeRefs.fpEraseRectRef.current.getLayer()?.batchDraw();
        }
      } else {
        fpEraseDraftRef.current = { kind: 'brush', pointsMm: [xMm, yMm] };
        if (nodeRefs.fpEraseBrushLineRef.current) {
          nodeRefs.fpEraseBrushLineRef.current.setAttrs({
            points: [xMm, yMm, xMm + 0.1, yMm],
            visible: true,
          });
          nodeRefs.fpEraseBrushLineRef.current.getLayer()?.batchDraw();
        }
      }
    },
    [activeTool, floorPlan.imageDataUrl, floorPlan.pxPerMm, nodeRefs],
  );

  // Gibt true zurück, wenn ein aktiver Grundriss-Radier-Zug das Event konsumiert hat
  const handleFloorPlanEraseMouseMove = useCallback(
    (xMm: number, yMm: number): boolean => {
      if (activeTool === 'floorplan-erase-brush' && nodeRefs.fpEraseCursorRef.current) {
        nodeRefs.fpEraseCursorRef.current.position({ x: xMm, y: yMm });
        if (!nodeRefs.fpEraseCursorRef.current.visible()) {
          nodeRefs.fpEraseCursorRef.current.visible(true);
        }
        nodeRefs.fpEraseCursorRef.current.getLayer()?.batchDraw();
      }

      const draft = fpEraseDraftRef.current;
      if (draft?.kind === 'rect') {
        draft.x2 = xMm;
        draft.y2 = yMm;
        if (nodeRefs.fpEraseRectRef.current) {
          nodeRefs.fpEraseRectRef.current.setAttrs({
            x: Math.min(draft.x1, draft.x2),
            y: Math.min(draft.y1, draft.y2),
            width: Math.abs(draft.x2 - draft.x1),
            height: Math.abs(draft.y2 - draft.y1),
            visible: true,
          });
          nodeRefs.fpEraseRectRef.current.getLayer()?.batchDraw();
        }
        return true;
      }
      if (draft?.kind === 'brush') {
        const pts = draft.pointsMm;
        const lastX = pts[pts.length - 2];
        const lastY = pts[pts.length - 1];
        const minStep = Math.max(12, floorPlanEraserSizeMm * 0.12);
        if (Math.hypot(xMm - lastX, yMm - lastY) >= minStep) {
          pts.push(xMm, yMm);
          if (nodeRefs.fpEraseBrushLineRef.current) {
            nodeRefs.fpEraseBrushLineRef.current.points(pts);
            nodeRefs.fpEraseBrushLineRef.current.getLayer()?.batchDraw();
          }
        }
        return true;
      }
      return false;
    },
    [activeTool, floorPlanEraserSizeMm, nodeRefs],
  );

  const updateZoneCursor = useCallback(
    (xMm: number, yMm: number) => {
      if (!nodeRefs.zoneCursorRef.current) return;
      nodeRefs.zoneCursorRef.current.position({ x: xMm, y: yMm });
      if (!nodeRefs.zoneCursorRef.current.visible()) {
        nodeRefs.zoneCursorRef.current.visible(true);
      }
      nodeRefs.zoneCursorRef.current.getLayer()?.batchDraw();
    },
    [nodeRefs],
  );

  // Gibt true zurück, wenn ein aktiver Zonen-Malzug das Event konsumiert hat
  const handleZoneStrokeMouseMove = useCallback(
    (xMm: number, yMm: number): boolean => {
      if (!zoneStrokeRef.current?.active) return false;
      const stroke = zoneStrokeRef.current;
      const keys = getBrushCellsAlongSegment(
        stroke.lastXMm,
        stroke.lastYMm,
        xMm,
        yMm,
        zoneCellSizeMm,
        zoneBrushRadiusCells,
      );
      stroke.lastXMm = xMm;
      stroke.lastYMm = yMm;
      paintZoneCells(keys, stroke.mode === 'paint' ? activeZoneId : null);
      return true;
    },
    [activeZoneId, paintZoneCells, zoneBrushRadiusCells, zoneCellSizeMm],
  );

  // Gibt true zurück, wenn ein aktiver Grundriss-Radier-Entwurf beendet wurde
  const handleFloorPlanEraseMouseUp = useCallback((): boolean => {
    if (!fpEraseDraftRef.current) return false;
    const draft = fpEraseDraftRef.current;
    fpEraseDraftRef.current = null;
    if (nodeRefs.fpEraseRectRef.current?.visible()) {
      nodeRefs.fpEraseRectRef.current.visible(false);
      nodeRefs.fpEraseRectRef.current.getLayer()?.batchDraw();
    }
    if (nodeRefs.fpEraseBrushLineRef.current?.visible()) {
      nodeRefs.fpEraseBrushLineRef.current.visible(false);
      nodeRefs.fpEraseBrushLineRef.current.points([]);
      nodeRefs.fpEraseBrushLineRef.current.getLayer()?.batchDraw();
    }

    if (floorPlan.pxPerMm && floorPlan.pxPerMm > 0) {
      const pxPerMm = floorPlan.pxPerMm;
      const id = `fpe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      if (draft.kind === 'rect') {
        const rxMm = Math.min(draft.x1, draft.x2);
        const ryMm = Math.min(draft.y1, draft.y2);
        const rwMm = Math.abs(draft.x2 - draft.x1);
        const rhMm = Math.abs(draft.y2 - draft.y1);
        if (rwMm * pxPerMm >= 2 && rhMm * pxPerMm >= 2) {
          addFloorPlanEraseOp({
            id,
            kind: 'rect',
            x: (rxMm - floorPlan.offsetX) * pxPerMm,
            y: (ryMm - floorPlan.offsetY) * pxPerMm,
            width: rwMm * pxPerMm,
            height: rhMm * pxPerMm,
          });
        }
      } else if (draft.kind === 'brush' && draft.pointsMm.length >= 2) {
        const pointsPx: number[] = [];
        for (let i = 0; i < draft.pointsMm.length; i += 2) {
          pointsPx.push(
            (draft.pointsMm[i] - floorPlan.offsetX) * pxPerMm,
            (draft.pointsMm[i + 1] - floorPlan.offsetY) * pxPerMm,
          );
        }
        addFloorPlanEraseOp({
          id,
          kind: 'brush',
          sizePx: Math.max(2, floorPlanEraserSizeMm * pxPerMm),
          points: pointsPx,
        });
      }
    }
    return true;
  }, [addFloorPlanEraseOp, floorPlan.offsetX, floorPlan.offsetY, floorPlan.pxPerMm, floorPlanEraserSizeMm, nodeRefs]);

  const finishZoneStroke = useCallback(() => {
    if (zoneStrokeRef.current?.active) {
      zoneStrokeRef.current = null;
    }
  }, []);

  const hideBrushCursorsOnLeave = useCallback(() => {
    if (nodeRefs.zoneCursorRef.current?.visible()) {
      nodeRefs.zoneCursorRef.current.visible(false);
      nodeRefs.zoneCursorRef.current.getLayer()?.batchDraw();
    }
    if (nodeRefs.fpEraseCursorRef.current?.visible()) {
      nodeRefs.fpEraseCursorRef.current.visible(false);
      nodeRefs.fpEraseCursorRef.current.getLayer()?.batchDraw();
    }
  }, [nodeRefs]);

  return {
    handleZoneMouseDown,
    handleFloorPlanEraseMouseDown,
    handleFloorPlanEraseMouseMove,
    updateZoneCursor,
    handleZoneStrokeMouseMove,
    handleFloorPlanEraseMouseUp,
    finishZoneStroke,
    hideBrushCursorsOnLeave,
  };
}
