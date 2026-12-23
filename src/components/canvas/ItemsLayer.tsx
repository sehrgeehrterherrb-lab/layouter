import React from 'react';
import {
  Circle,
  Ellipse,
  Group,
  Layer as KonvaLayer,
  Line,
  Rect,
  Text,
} from 'react-konva';
import type Konva from 'konva';
import type { ActiveTool, EquipmentTemplate, Layer, PlacedItem } from '../../types/layout';
import {
  getItemEffectiveParts,
  getPartsBounds,
  getPolygonTransformedPoints,
  isTemplateResizable,
} from '../../utils/geometry';
import { getLayerEffectiveOpacity, isLayerEffectivelyLocked } from '../../utils/layerTree';
import type { CanvasNodeRefs, DragSession } from './types';

interface ItemsLayerProps {
  nodeRefs: CanvasNodeRefs;
  dragSessionRef: React.RefObject<DragSession | null>;
  listening: boolean;
  scale: number;
  activeTool: ActiveTool;
  isSpaceDown: boolean;
  isTimeMachinePreview: boolean;
  showClearance: boolean;
  editingGroupId: string | null;
  layers: Layer[];
  visibleItems: PlacedItem[];
  selectedSet: Set<string>;
  selectedItemIds: string[];
  resolveTemplate: (templateId: string) => EquipmentTemplate | undefined;
  selectItems: (itemIds: string[]) => void;
  selectItemWithGroupExpansion: (itemId: string, additive?: boolean) => void;
  enterGroupEdit: (groupId: string) => void;
  updateItem: (itemId: string, patch: Partial<PlacedItem>, recordHistory?: boolean) => void;
  pushHistorySnapshot: () => void;
  computeSnappedPosition: (
    itemId: string,
    rawX: number,
    rawY: number,
    itemRotation: number,
    movingIds: Set<string>,
  ) => { x: number; y: number };
  startMultiDragSession: (anchorType: 'item' | 'poly', anchorId: string) => void;
  applyMultiDragDelta: (dx: number, dy: number) => void;
  finishMultiDragSession: (anchorType: 'item' | 'poly', anchorId: string, dx: number, dy: number) => void;
  onSingleRotateStart: (item: PlacedItem, e: Konva.KonvaEventObject<DragEvent>) => void;
  onSingleRotateMove: (
    item: PlacedItem,
    handleDistMm: number,
    e: Konva.KonvaEventObject<DragEvent>,
  ) => void;
  onSingleRotateEnd: (
    item: PlacedItem,
    handleDistMm: number,
    e: Konva.KonvaEventObject<DragEvent>,
  ) => void;
}

/**
 * Ebene 3: Platzierte Betriebsmittel & skalierbare Bauelemente (inkl. Zero-Render Drag & Einzel-Drehgriff).
 */
export const ItemsLayer: React.FC<ItemsLayerProps> = ({
  nodeRefs,
  dragSessionRef,
  listening,
  scale,
  activeTool,
  isSpaceDown,
  isTimeMachinePreview,
  showClearance,
  editingGroupId,
  layers,
  visibleItems,
  selectedSet,
  selectedItemIds,
  resolveTemplate,
  selectItems,
  selectItemWithGroupExpansion,
  enterGroupEdit,
  updateItem,
  pushHistorySnapshot,
  computeSnappedPosition,
  startMultiDragSession,
  applyMultiDragDelta,
  finishMultiDragSession,
  onSingleRotateStart,
  onSingleRotateMove,
  onSingleRotateEnd,
}) => {
  return (
    <KonvaLayer ref={nodeRefs.itemsLayerRef} listening={listening}>
      {visibleItems.map((item) => {
        const tpl = resolveTemplate(item.templateId);
        if (!tpl) return null;

        const isSelected = selectedSet.has(item.id);
        const itemLocked =
          isTimeMachinePreview || isLayerEffectivelyLocked(item.layerId, layers);
        const canClickItem = isTimeMachinePreview || !itemLocked;
        const layerOpacity = getLayerEffectiveOpacity(item.layerId, layers);
        const dimmedByGroupEdit =
          Boolean(editingGroupId) && item.groupId !== editingGroupId;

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
            ref={(node) => {
              if (node) nodeRefs.itemNodeRefs.current.set(item.id, node);
              else nodeRefs.itemNodeRefs.current.delete(item.id);
            }}
            x={item.x}
            y={item.y}
            rotation={item.rotation}
            opacity={dimmedByGroupEdit ? layerOpacity * 0.35 : layerOpacity}
            listening={canClickItem}
            draggable={!itemLocked && activeTool === 'select' && !isSpaceDown}
            onClick={(e) => {
              if (!canClickItem || activeTool !== 'select') return;
              e.cancelBubble = true;
              selectItemWithGroupExpansion(item.id, e.evt.shiftKey);
            }}
            onTap={(e) => {
              if (!canClickItem || activeTool !== 'select') return;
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
              startMultiDragSession('item', item.id);
            }}
            onDragMove={(e) => {
              const session = dragSessionRef.current;
              const movingSet = session
                ? new Set(session.movingItems.map((m) => m.id))
                : new Set([item.id]);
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
              applyMultiDragDelta(dx, dy);
            }}
            onDragEnd={(e) => {
              const dx = Math.round(e.target.x() - item.x);
              const dy = Math.round(e.target.y() - item.y);
              finishMultiDragSession('item', item.id, dx, dy);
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
                    perfectDrawEnabled={false}
                    shadowForStrokeEnabled={false}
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
                      perfectDrawEnabled={false}
                      shadowForStrokeEnabled={false}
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
                      perfectDrawEnabled={false}
                      shadowForStrokeEnabled={false}
                    />
                  )}
                </Group>
              );
            })}

            {/* Optionale Einzel-Beschriftung: verschwindet automatisch sobald das Item gruppiert ist! */}
            {!item.groupId && item.label && item.label.trim() && (
              <Group
                ref={(node) => {
                  if (node) nodeRefs.itemLabelNodeRefs.current.set(item.id, node);
                  else nodeRefs.itemLabelNodeRefs.current.delete(item.id);
                }}
                x={0}
                y={0}
                rotation={-item.rotation}
                listening={false}
              >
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

            {/* Einzelobjekt Dreh-Griff (Zero-Render Live-Drehung über Konva-Ref) */}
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
                  onDragStart={(e) => onSingleRotateStart(item, e)}
                  onDragMove={(e) => onSingleRotateMove(item, handleDistMm, e)}
                  onDragEnd={(e) => onSingleRotateEnd(item, handleDistMm, e)}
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
  );
};
