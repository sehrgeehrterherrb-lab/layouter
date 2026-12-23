import React from 'react';
import { Layer as KonvaLayer, Rect } from 'react-konva';
import type { ActiveTool, FreePolygon, Layer } from '../../types/layout';
import { getLayerEffectiveOpacity, isLayerEffectivelyLocked } from '../../utils/layerTree';
import { FreePolygonShape } from '../FreePolygonShape';
import type { CanvasNodeRefs, VisibleWorkstationEntry } from './types';

interface UnderlayShapesLayerProps {
  nodeRefs: CanvasNodeRefs;
  listening: boolean;
  scale: number;
  activeTool: ActiveTool;
  isSpaceDown: boolean;
  layers: Layer[];
  floorplanPolygons: FreePolygon[];
  visibleWorkstations: VisibleWorkstationEntry[];
  selectedPolygonSet: Set<string>;
  selectedPolygonIds: string[];
  selectedItemIds: string[];
  selectPolygon: (polyId: string | null) => void;
  togglePolygonSelection: (polyId: string) => void;
  startMultiDragSession: (anchorType: 'item' | 'poly', anchorId: string) => void;
  applyMultiDragDelta: (dx: number, dy: number) => void;
  finishMultiDragSession: (anchorType: 'item' | 'poly', anchorId: string, dx: number, dy: number) => void;
  updatePolygon: (polyId: string, patch: Partial<FreePolygon>, recordHistory?: boolean) => void;
  pushHistorySnapshot: () => void;
  snapPointForDimension: (
    rawX: number,
    rawY: number,
    anchorPt: { x: number; y: number } | null,
    shiftKey: boolean,
  ) => { x: number; y: number; snappedToObj: boolean };
  updatePolygonVertex: (
    polyId: string,
    vertexIndex: number,
    xMm: number,
    yMm: number,
    recordHistory?: boolean,
  ) => void;
  insertPolygonVertex: (polyId: string, afterIndex: number, xMm: number, yMm: number) => void;
  removePolygonVertex: (polyId: string, vertexIndex: number) => void;
  getPointerWorldMm: () => { x: number; y: number } | null;
}

/**
 * Ebene 2: Grundriss-Formen & Arbeitsplatz-Umrandungen (hinter den Objekten).
 */
export const UnderlayShapesLayer: React.FC<UnderlayShapesLayerProps> = ({
  nodeRefs,
  listening,
  scale,
  activeTool,
  isSpaceDown,
  layers,
  floorplanPolygons,
  visibleWorkstations,
  selectedPolygonSet,
  selectedPolygonIds,
  selectedItemIds,
  selectPolygon,
  togglePolygonSelection,
  startMultiDragSession,
  applyMultiDragDelta,
  finishMultiDragSession,
  updatePolygon,
  pushHistorySnapshot,
  snapPointForDimension,
  updatePolygonVertex,
  insertPolygonVertex,
  removePolygonVertex,
  getPointerWorldMm,
}) => {
  return (
    <KonvaLayer ref={nodeRefs.bgLayerRef} listening={listening}>
      {floorplanPolygons.map((poly) => {
        const locked = isLayerEffectivelyLocked(poly.layerId, layers);
        const layerOpacity = getLayerEffectiveOpacity(poly.layerId, layers);
        const isSel = selectedPolygonSet.has(poly.id);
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
            nodeRef={(node) => {
              if (node) nodeRefs.polyNodeRefs.current.set(poly.id, node);
              else nodeRefs.polyNodeRefs.current.delete(poly.id);
            }}
            onSelect={(additive) => {
              if (locked || activeTool !== 'select') return;
              if (additive) togglePolygonSelection(poly.id);
              else selectPolygon(poly.id);
            }}
            onDragBegin={() => startMultiDragSession('poly', poly.id)}
            onDragDeltaMove={(dx, dy) => applyMultiDragDelta(dx, dy)}
            onMoveEnd={(dx, dy) => finishMultiDragSession('poly', poly.id, dx, dy)}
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
            ref={(node) => {
              if (node) nodeRefs.wsBorderNodeRefs.current.set(ws.id, node);
              else nodeRefs.wsBorderNodeRefs.current.delete(ws.id);
            }}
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
            perfectDrawEnabled={false}
            shadowForStrokeEnabled={false}
          />
        );
      })}
    </KonvaLayer>
  );
};
