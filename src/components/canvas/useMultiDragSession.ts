import { useCallback, useRef } from 'react';
import type React from 'react';
import type { EquipmentTemplate, FreePolygon, PlacedItem } from '../../types/layout';
import { useLayoutStore } from '../../store/useLayoutStore';
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getWorldBoundsForParts,
} from '../../utils/geometry';
import {
  buildRulerScene,
  computeBoxAutoRuler,
  type FloorPlanEdgeMap,
  type RulerFloorPlanMode,
} from '../../utils/rulerGeometry';
import type { CanvasNodeRefs, DragSession, SnapGuide, SnapTargetsCache } from './types';

interface UseMultiDragSessionParams {
  nodeRefs: CanvasNodeRefs;
  visibleItems: PlacedItem[];
  visiblePolygons: FreePolygon[];
  resolveTemplate: (templateId: string) => EquipmentTemplate | undefined;
  showClearance: boolean;
  floorPlanEdgeMap: FloorPlanEdgeMap | null;
  rulerFloorPlanMode: RulerFloorPlanMode;
  snapTargetsCacheRef: React.RefObject<SnapTargetsCache | null>;
  buildSnapTargetsCache: (
    anchorId: string,
    movingItemSet: Set<string>,
    movingPolySet: Set<string>,
  ) => void;
  updateSnapGuidesDeduped: (guides: SnapGuide[]) => void;
  moveItemsBy: (itemIds: string[], dxMm: number, dyMm: number, recordHistory?: boolean) => void;
  movePolygonsBy: (polyIds: string[], dxMm: number, dyMm: number, recordHistory?: boolean) => void;
}

export function useMultiDragSession({
  nodeRefs,
  visibleItems,
  visiblePolygons,
  resolveTemplate,
  showClearance,
  floorPlanEdgeMap,
  rulerFloorPlanMode,
  snapTargetsCacheRef,
  buildSnapTargetsCache,
  updateSnapGuidesDeduped,
  moveItemsBy,
  movePolygonsBy,
}: UseMultiDragSessionParams) {
  // Aktive Multi-Drag-Session (rein über Konva-Refs, 0 React-Re-Renders pro Frame)
  const dragSessionRef = useRef<DragSession | null>(null);

  // Startet eine Zero-Render Multi-Drag-Session (erfasst alle mitbewegten Items, Formen & Arbeitsplätze)
  const startMultiDragSession = useCallback(
    (anchorType: 'item' | 'poly', anchorId: string) => {
      const st = useLayoutStore.getState();
      const selItems = st.selectedItemIds;
      const selPolys = st.selectedPolygonIds;

      let movingItemIds: string[];
      let movingPolyIds: string[];

      if (anchorType === 'item') {
        const anchorInSel = selItems.includes(anchorId);
        movingItemIds = anchorInSel ? selItems : [anchorId];
        movingPolyIds = anchorInSel ? selPolys : [];
      } else {
        const anchorInSel = selPolys.includes(anchorId);
        movingPolyIds = anchorInSel ? selPolys : [anchorId];
        movingItemIds = anchorInSel ? selItems : [];
      }

      const movingItemSet = new Set(movingItemIds);
      const movingPolySet = new Set(movingPolyIds);

      const movingItems = st.project.items
        .filter((it) => movingItemSet.has(it.id))
        .map((it) => ({ id: it.id, x: it.x, y: it.y }));

      const movingPolys = (st.project.polygons ?? [])
        .filter((p) => movingPolySet.has(p.id))
        .map((p) => ({
          id: p.id,
          kind: (p.kind ?? 'polygon') as 'polygon' | 'rect' | 'circle',
          x: p.x ?? 0,
          y: p.y ?? 0,
        }));

      const movingWsIds = st.project.workstations
        .filter((ws) => ws.itemIds.length > 0 && ws.itemIds.every((id) => movingItemSet.has(id)))
        .map((ws) => ws.id);

      dragSessionRef.current = {
        anchorType,
        anchorId,
        movingItems,
        movingPolys,
        movingWsIds,
      };

      if (anchorType === 'item') {
        buildSnapTargetsCache(anchorId, movingItemSet, movingPolySet);
      }

      // Live-Abstände beim Verschieben vorbereiten (einmalig bei DragStart, 0 Re-Renders)
      if (st.showLiveDragDistances) {
        const staticItems = visibleItems.filter((it) => !movingItemSet.has(it.id));
        const staticPolys = visiblePolygons.filter((p) => !movingPolySet.has(p.id));
        const scene = buildRulerScene(staticItems, staticPolys, resolveTemplate, showClearance);

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        for (const it of visibleItems) {
          if (!movingItemSet.has(it.id)) continue;
          const tpl = resolveTemplate(it.templateId);
          if (!tpl) continue;
          const effParts = getItemEffectiveParts(tpl, it);
          const activeParts = showClearance
            ? effParts
            : effParts.filter((p) => p.role === 'body');
          const b = getWorldBoundsForParts(
            activeParts.length > 0 ? activeParts : effParts,
            it.x,
            it.y,
            it.rotation,
          );
          if (b.minX < minX) minX = b.minX;
          if (b.minY < minY) minY = b.minY;
          if (b.maxX > maxX) maxX = b.maxX;
          if (b.maxY > maxY) maxY = b.maxY;
        }
        for (const p of visiblePolygons) {
          if (!movingPolySet.has(p.id)) continue;
          const m = getFreeShapeMetrics(p);
          if (m.minX < minX) minX = m.minX;
          if (m.minY < minY) minY = m.minY;
          if (m.maxX > maxX) maxX = m.maxX;
          if (m.maxY > maxY) maxY = m.maxY;
        }

        nodeRefs.dragRulerRef.current = Number.isFinite(minX)
          ? { scene, baseBox: { minX, minY, maxX, maxY } }
          : null;
      } else {
        nodeRefs.dragRulerRef.current = null;
      }
    },
    [buildSnapTargetsCache, nodeRefs, resolveTemplate, showClearance, visibleItems, visiblePolygons],
  );

  // Verschiebt alle Follower-Nodes synchron im selben Konva-Frame (0 React-Re-Renders)
  const applyMultiDragDelta = useCallback(
    (dx: number, dy: number) => {
      const session = dragSessionRef.current;
      if (!session) return;

      let touchedBg = false;
      let touchedItems = false;
      let touchedFg = false;

      for (const it of session.movingItems) {
        if (session.anchorType === 'item' && it.id === session.anchorId) continue;
        const node = nodeRefs.itemNodeRefs.current.get(it.id);
        if (node) {
          node.position({ x: it.x + dx, y: it.y + dy });
          touchedItems = true;
        }
      }

      for (const poly of session.movingPolys) {
        if (session.anchorType === 'poly' && poly.id === session.anchorId) continue;
        const node = nodeRefs.polyNodeRefs.current.get(poly.id);
        if (node) {
          if (poly.kind === 'polygon') {
            node.position({ x: dx, y: dy });
          } else {
            node.position({ x: poly.x + dx, y: poly.y + dy });
          }
          if (node.getLayer() === nodeRefs.bgLayerRef.current) touchedBg = true;
          else touchedFg = true;
        }
      }

      for (const wsId of session.movingWsIds) {
        const base = nodeRefs.wsBoundsMapRef.current.get(wsId);
        if (!base) continue;
        const borderNode = nodeRefs.wsBorderNodeRefs.current.get(wsId);
        if (borderNode) {
          borderNode.position({ x: base.borderX + dx, y: base.borderY + dy });
          touchedBg = true;
        }
        const labelNode = nodeRefs.wsLabelNodeRefs.current.get(wsId);
        if (labelNode) {
          labelNode.position({ x: base.labelX + dx, y: base.labelY + dy });
          touchedFg = true;
        }
      }

      if (nodeRefs.pivotGroupRef.current && nodeRefs.pivotBaseRef.current) {
        nodeRefs.pivotGroupRef.current.position({
          x: nodeRefs.pivotBaseRef.current.cx + dx,
          y: nodeRefs.pivotBaseRef.current.cy + dy,
        });
        touchedFg = true;
      }

      if (touchedBg) nodeRefs.bgLayerRef.current?.batchDraw();
      if (touchedItems) nodeRefs.itemsLayerRef.current?.batchDraw();
      if (touchedFg) nodeRefs.fgLayerRef.current?.batchDraw();

      // Live-Abstände beim Verschieben direkt ins Zero-Render-Lineal-Overlay zeichnen
      if (nodeRefs.dragRulerRef.current) {
        const { scene, baseBox } = nodeRefs.dragRulerRef.current;
        nodeRefs.rulerAutoRef.current = computeBoxAutoRuler(
          scene,
          {
            minX: baseBox.minX + dx,
            minY: baseBox.minY + dy,
            maxX: baseBox.maxX + dx,
            maxY: baseBox.maxY + dy,
          },
          { edgeMap: floorPlanEdgeMap, mode: rulerFloorPlanMode },
        );
        nodeRefs.rulerShapeRef.current?.getLayer()?.batchDraw();
      }
    },
    [floorPlanEdgeMap, nodeRefs, rulerFloorPlanMode],
  );

  // Beendet eine Multi-Drag-Session und committet einmalig sauber in den Store
  const finishMultiDragSession = useCallback(
    (anchorType: 'item' | 'poly', anchorId: string, dx: number, dy: number) => {
      snapTargetsCacheRef.current = null;
      updateSnapGuidesDeduped([]);
      if (nodeRefs.dragRulerRef.current || nodeRefs.rulerAutoRef.current) {
        nodeRefs.dragRulerRef.current = null;
        nodeRefs.rulerAutoRef.current = null;
        nodeRefs.rulerShapeRef.current?.getLayer()?.batchDraw();
      }

      const session = dragSessionRef.current;
      dragSessionRef.current = null;

      if (dx === 0 && dy === 0) {
        // Alle Nodes sauber auf ihre Basisposition zurücksetzen (z. B. nach Sub-mm-Drag)
        if (session) {
          for (const it of session.movingItems) {
            nodeRefs.itemNodeRefs.current.get(it.id)?.position({ x: it.x, y: it.y });
          }
          for (const poly of session.movingPolys) {
            const node = nodeRefs.polyNodeRefs.current.get(poly.id);
            if (node) {
              node.position(poly.kind === 'polygon' ? { x: 0, y: 0 } : { x: poly.x, y: poly.y });
            }
          }
          for (const wsId of session.movingWsIds) {
            const base = nodeRefs.wsBoundsMapRef.current.get(wsId);
            if (!base) continue;
            nodeRefs.wsBorderNodeRefs.current.get(wsId)?.position({ x: base.borderX, y: base.borderY });
            nodeRefs.wsLabelNodeRefs.current.get(wsId)?.position({ x: base.labelX, y: base.labelY });
          }
          if (nodeRefs.pivotGroupRef.current && nodeRefs.pivotBaseRef.current) {
            nodeRefs.pivotGroupRef.current.position({
              x: nodeRefs.pivotBaseRef.current.cx,
              y: nodeRefs.pivotBaseRef.current.cy,
            });
          }
          nodeRefs.bgLayerRef.current?.batchDraw();
          nodeRefs.itemsLayerRef.current?.batchDraw();
          nodeRefs.fgLayerRef.current?.batchDraw();
        }
        return;
      }

      // Bei freien Polygonen das temporäre Gruppen-Offset zurücksetzen, da movePolygonsBy die Punkte verschiebt
      if (session) {
        for (const poly of session.movingPolys) {
          if (poly.kind === 'polygon') {
            nodeRefs.polyNodeRefs.current.get(poly.id)?.position({ x: 0, y: 0 });
          }
        }
      }

      const movingItemIds = session
        ? session.movingItems.map((i) => i.id)
        : anchorType === 'item'
          ? [anchorId]
          : [];
      const movingPolyIds = session
        ? session.movingPolys.map((p) => p.id)
        : anchorType === 'poly'
          ? [anchorId]
          : [];

      if (anchorType === 'item') {
        if (movingItemIds.length > 0) {
          moveItemsBy(movingItemIds, dx, dy, true);
        }
        if (movingPolyIds.length > 0) {
          movePolygonsBy(movingPolyIds, dx, dy, movingItemIds.length === 0);
        }
      } else {
        if (movingPolyIds.length > 0) {
          movePolygonsBy(movingPolyIds, dx, dy, true);
        }
        if (movingItemIds.length > 0) {
          moveItemsBy(movingItemIds, dx, dy, movingPolyIds.length === 0);
        }
      }
    },
    [moveItemsBy, movePolygonsBy, nodeRefs, snapTargetsCacheRef, updateSnapGuidesDeduped],
  );

  return {
    dragSessionRef,
    startMultiDragSession,
    applyMultiDragDelta,
    finishMultiDragSession,
  };
}
