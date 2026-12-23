import { useCallback, useRef } from 'react';
import type Konva from 'konva';
import type { PlacedItem } from '../../types/layout';
import { useLayoutStore } from '../../store/useLayoutStore';
import { isLayerEffectivelyLocked } from '../../utils/layerTree';
import { normalizeAngleDeg } from '../../utils/units';
import type {
  CanvasNodeRefs,
  MultiRotateSession,
  MultiSelectionPivot,
  SingleRotateSession,
} from './types';

interface UseRotationInteractionParams {
  nodeRefs: CanvasNodeRefs;
  scale: number;
  stagePos: { x: number; y: number };
  updateItem: (itemId: string, patch: Partial<PlacedItem>, recordHistory?: boolean) => void;
  rotateSelectionBy: (deltaDeg: number, recordHistory?: boolean) => void;
}

export function useRotationInteraction({
  nodeRefs,
  scale,
  stagePos,
  updateItem,
  rotateSelectionBy,
}: UseRotationInteractionParams) {
  // Aktive Einzel- & Mehrfach-Rotations-Sessions (rein über Konva-Refs)
  const singleRotateRef = useRef<SingleRotateSession | null>(null);
  const multiRotateSessionRef = useRef<MultiRotateSession | null>(null);

  const handleSingleRotateStart = useCallback(
    (item: PlacedItem, e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      singleRotateRef.current = {
        itemId: item.id,
        initialRot: item.rotation,
        currentRot: item.rotation,
      };
    },
    [],
  );

  const handleSingleRotateMove = useCallback(
    (item: PlacedItem, handleDistMm: number, e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      const stage = nodeRefs.stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;
      const wx = (pointer.x - stagePos.x) / scale;
      const wy = (pointer.y - stagePos.y) / scale;
      let angle = (Math.atan2(wy - item.y, wx - item.x) * 180) / Math.PI + 90;
      angle = e.evt.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
      const normAngle = normalizeAngleDeg(angle);
      if (singleRotateRef.current) {
        singleRotateRef.current.currentRot = normAngle;
      }
      const itemNode = nodeRefs.itemNodeRefs.current.get(item.id);
      if (itemNode) {
        itemNode.rotation(normAngle);
        nodeRefs.itemLabelNodeRefs.current.get(item.id)?.rotation(-normAngle);
        itemNode.getLayer()?.batchDraw();
      }
      e.target.position({ x: 0, y: -handleDistMm });
    },
    [nodeRefs, scale, stagePos.x, stagePos.y],
  );

  const handleSingleRotateEnd = useCallback(
    (item: PlacedItem, handleDistMm: number, e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      e.target.position({ x: 0, y: -handleDistMm });
      const session = singleRotateRef.current;
      singleRotateRef.current = null;
      if (session && session.currentRot !== session.initialRot) {
        updateItem(item.id, { rotation: session.currentRot }, true);
      }
    },
    [updateItem],
  );

  const handleMultiRotateStart = useCallback(
    (pivot: MultiSelectionPivot, e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      const st = useLayoutStore.getState();
      const selItemSet = new Set(st.selectedItemIds);
      const selPolySet = new Set(st.selectedPolygonIds);

      const items = st.project.items
        .filter(
          (it) =>
            selItemSet.has(it.id) &&
            !isLayerEffectivelyLocked(it.layerId, st.project.layers),
        )
        .map((it) => ({ id: it.id, x: it.x, y: it.y, rotation: it.rotation }));

      const polys = (st.project.polygons ?? [])
        .filter(
          (p) =>
            selPolySet.has(p.id) &&
            !isLayerEffectivelyLocked(p.layerId, st.project.layers),
        )
        .map((p) => ({
          id: p.id,
          kind: (p.kind ?? 'polygon') as 'polygon' | 'rect' | 'circle',
          x: p.x ?? 0,
          y: p.y ?? 0,
          rotation: p.rotation ?? 0,
        }));

      const rotItemIds = new Set(items.map((i) => i.id));
      const wsIds: string[] = [];
      const wsLabels: { id: string; baseX: number; baseY: number }[] = [];

      for (const ws of st.project.workstations) {
        if (ws.itemIds.length > 0 && ws.itemIds.every((id) => rotItemIds.has(id))) {
          wsIds.push(ws.id);
          nodeRefs.wsBorderNodeRefs.current.get(ws.id)?.visible(false);
          const base = nodeRefs.wsBoundsMapRef.current.get(ws.id);
          if (base) {
            wsLabels.push({ id: ws.id, baseX: base.labelX, baseY: base.labelY });
          }
        }
      }

      multiRotateSessionRef.current = {
        cx: pivot.cx,
        cy: pivot.cy,
        totalDelta: 0,
        items,
        polys,
        wsIds,
        wsLabels,
      };
      if (wsIds.length > 0) nodeRefs.bgLayerRef.current?.batchDraw();
    },
    [nodeRefs],
  );

  const handleMultiRotateMove = useCallback(
    (pivot: MultiSelectionPivot, e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      const session = multiRotateSessionRef.current;
      const stage = nodeRefs.stageRef.current;
      if (!session || !stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const wx = (pointer.x - stagePos.x) / scale;
      const wy = (pointer.y - stagePos.y) / scale;
      let totalDelta =
        (Math.atan2(wy - session.cy, wx - session.cx) * 180) / Math.PI + 90;
      totalDelta = e.evt.shiftKey
        ? Math.round(totalDelta / 15) * 15
        : Math.round(totalDelta);

      session.totalDelta = totalDelta;
      const rad = (totalDelta * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      for (const it of session.items) {
        const node = nodeRefs.itemNodeRefs.current.get(it.id);
        if (!node) continue;
        const dx = it.x - session.cx;
        const dy = it.y - session.cy;
        const rot = normalizeAngleDeg(it.rotation + totalDelta);
        node.position({
          x: session.cx + dx * cos - dy * sin,
          y: session.cy + dx * sin + dy * cos,
        });
        node.rotation(rot);
        nodeRefs.itemLabelNodeRefs.current.get(it.id)?.rotation(-rot);
      }

      let touchedBg = false;
      for (const p of session.polys) {
        const node = nodeRefs.polyNodeRefs.current.get(p.id);
        if (!node) continue;
        if (p.kind === 'rect' || p.kind === 'circle') {
          const dx = p.x - session.cx;
          const dy = p.y - session.cy;
          node.position({
            x: session.cx + dx * cos - dy * sin,
            y: session.cy + dx * sin + dy * cos,
          });
          node.rotation(normalizeAngleDeg(p.rotation + totalDelta));
        } else {
          node.position({
            x: session.cx - session.cx * cos + session.cy * sin,
            y: session.cy - session.cx * sin - session.cy * cos,
          });
          node.rotation(totalDelta);
        }
        if (node.getLayer() === nodeRefs.bgLayerRef.current) touchedBg = true;
      }

      for (const lbl of session.wsLabels) {
        const node = nodeRefs.wsLabelNodeRefs.current.get(lbl.id);
        if (!node) continue;
        const dx = lbl.baseX - session.cx;
        const dy = lbl.baseY - session.cy;
        node.position({
          x: session.cx + dx * cos - dy * sin,
          y: session.cy + dx * sin + dy * cos,
        });
      }

      // Griff & Verbindungslinie direkt mit dem Winkel mitführen (ohne Parent-Rotation)
      const hx = -pivot.handleOffsetY * sin;
      const hy = pivot.handleOffsetY * cos;
      nodeRefs.pivotStemRef.current?.points([0, 0, hx, hy]);
      e.target.position({ x: hx, y: hy });

      if (touchedBg) nodeRefs.bgLayerRef.current?.batchDraw();
      nodeRefs.itemsLayerRef.current?.batchDraw();
      nodeRefs.fgLayerRef.current?.batchDraw();
    },
    [nodeRefs, scale, stagePos.x, stagePos.y],
  );

  const handleMultiRotateEnd = useCallback(
    (pivot: MultiSelectionPivot, e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      const session = multiRotateSessionRef.current;
      multiRotateSessionRef.current = null;

      nodeRefs.pivotStemRef.current?.points([0, 0, 0, pivot.handleOffsetY]);
      e.target.position({ x: 0, y: pivot.handleOffsetY });

      if (!session) return;

      // Temporär versteckte Arbeitsplatz-Rahmen wieder einblenden
      for (const wsId of session.wsIds) {
        nodeRefs.wsBorderNodeRefs.current.get(wsId)?.visible(true);
      }

      // Freie Polygone wieder auf Gruppen-Nullpunkt zurücksetzen (rotateSelectionBy dreht ihre Punkte)
      for (const p of session.polys) {
        if (p.kind === 'polygon') {
          const node = nodeRefs.polyNodeRefs.current.get(p.id);
          if (node) {
            node.position({ x: 0, y: 0 });
            node.rotation(0);
          }
        }
      }

      const effectiveDelta = ((session.totalDelta % 360) + 360) % 360;
      if (effectiveDelta !== 0) {
        rotateSelectionBy(session.totalDelta, true);
      } else {
        // Falls wieder genau auf Ausgangswinkel: Nodes exakt zurücksetzen
        for (const it of session.items) {
          const node = nodeRefs.itemNodeRefs.current.get(it.id);
          if (node) {
            node.position({ x: it.x, y: it.y });
            node.rotation(it.rotation);
            nodeRefs.itemLabelNodeRefs.current.get(it.id)?.rotation(-it.rotation);
          }
        }
        for (const p of session.polys) {
          if (p.kind === 'rect' || p.kind === 'circle') {
            const node = nodeRefs.polyNodeRefs.current.get(p.id);
            if (node) {
              node.position({ x: p.x, y: p.y });
              node.rotation(p.rotation);
            }
          }
        }
        for (const lbl of session.wsLabels) {
          nodeRefs.wsLabelNodeRefs.current
            .get(lbl.id)
            ?.position({ x: lbl.baseX, y: lbl.baseY });
        }
      }

      nodeRefs.bgLayerRef.current?.batchDraw();
      nodeRefs.itemsLayerRef.current?.batchDraw();
      nodeRefs.fgLayerRef.current?.batchDraw();
    },
    [nodeRefs, rotateSelectionBy],
  );

  return {
    handleSingleRotateStart,
    handleSingleRotateMove,
    handleSingleRotateEnd,
    handleMultiRotateStart,
    handleMultiRotateMove,
    handleMultiRotateEnd,
  };
}
