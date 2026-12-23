import React from 'react';
import {
  Circle,
  Group,
  Layer as KonvaLayer,
  Line,
  Text,
} from 'react-konva';
import type Konva from 'konva';
import type {
  ActiveTool,
  Annotation,
  DimensionLine,
  FreePolygon,
  Layer,
  PlanPhoto,
  WorkstationGroup,
  ZoneDef,
} from '../../types/layout';
import { getLayerEffectiveOpacity, isLayerEffectivelyLocked } from '../../utils/layerTree';
import { AnnotationShape } from '../AnnotationShape';
import { DimensionLineShape } from '../DimensionLineShape';
import { FreePolygonShape } from '../FreePolygonShape';
import { PhotoShape } from '../PhotoShape';
import type {
  CanvasNodeRefs,
  MultiSelectionPivot,
  VisibleWorkstationEntry,
  VisibleZoneEntry,
} from './types';

interface ForegroundLayerProps {
  nodeRefs: CanvasNodeRefs;
  listening: boolean;
  scale: number;
  activeTool: ActiveTool;
  isSpaceDown: boolean;
  isTimeMachinePreview: boolean;
  layers: Layer[];
  photoAssets: Record<string, string> | undefined;
  foregroundPolygons: FreePolygon[];
  visibleZonesData: VisibleZoneEntry[];
  visibleWorkstations: VisibleWorkstationEntry[];
  visibleDimensions: DimensionLine[];
  visibleAnnotations: Annotation[];
  visiblePhotos: PlanPhoto[];
  selectedPolygonSet: Set<string>;
  selectedPolygonIds: string[];
  selectedItemIds: string[];
  selectedDimensionId: string | null;
  selectedAnnotationId: string | null;
  selectedPhotoId: string | null;
  multiSelectionPivot: MultiSelectionPivot | null;
  selectPolygon: (polyId: string | null) => void;
  togglePolygonSelection: (polyId: string) => void;
  selectWorkstation: (groupId: string) => void;
  enterGroupEdit: (groupId: string) => void;
  selectDimension: (dimId: string | null) => void;
  selectAnnotation: (annId: string | null) => void;
  selectPhoto: (photoId: string | null) => void;
  updatePolygon: (polyId: string, patch: Partial<FreePolygon>, recordHistory?: boolean) => void;
  updatePolygonVertex: (
    polyId: string,
    vertexIndex: number,
    xMm: number,
    yMm: number,
    recordHistory?: boolean,
  ) => void;
  insertPolygonVertex: (polyId: string, afterIndex: number, xMm: number, yMm: number) => void;
  removePolygonVertex: (polyId: string, vertexIndex: number) => void;
  updateZoneDef: (zoneId: string, patch: Partial<ZoneDef>) => void;
  updateWorkstation: (groupId: string, patch: Partial<WorkstationGroup>) => void;
  updateDimension: (dimId: string, patch: Partial<DimensionLine>, recordHistory?: boolean) => void;
  updateAnnotation: (annId: string, patch: Partial<Annotation>, recordHistory?: boolean) => void;
  updatePhoto: (photoId: string, patch: Partial<PlanPhoto>, recordHistory?: boolean) => void;
  pushHistorySnapshot: () => void;
  snapPointForDimension: (
    rawX: number,
    rawY: number,
    anchorPt: { x: number; y: number } | null,
    shiftKey: boolean,
  ) => { x: number; y: number; snappedToObj: boolean };
  startMultiDragSession: (anchorType: 'item' | 'poly', anchorId: string) => void;
  applyMultiDragDelta: (dx: number, dy: number) => void;
  finishMultiDragSession: (anchorType: 'item' | 'poly', anchorId: string, dx: number, dy: number) => void;
  getPointerWorldMm: () => { x: number; y: number } | null;
  onMultiRotateStart: (pivot: MultiSelectionPivot, e: Konva.KonvaEventObject<DragEvent>) => void;
  onMultiRotateMove: (pivot: MultiSelectionPivot, e: Konva.KonvaEventObject<DragEvent>) => void;
  onMultiRotateEnd: (pivot: MultiSelectionPivot, e: Konva.KonvaEventObject<DragEvent>) => void;
}

/**
 * Ebene 4: Freie Formen (Vordergrund), Zonen-Labels, AP-Beschriftungen, Maßlinien,
 * Texte, Referenzfotos & gemeinsamer Mehrfachauswahl-Drehgriff.
 */
export const ForegroundLayer: React.FC<ForegroundLayerProps> = ({
  nodeRefs,
  listening,
  scale,
  activeTool,
  isSpaceDown,
  isTimeMachinePreview,
  layers,
  photoAssets,
  foregroundPolygons,
  visibleZonesData,
  visibleWorkstations,
  visibleDimensions,
  visibleAnnotations,
  visiblePhotos,
  selectedPolygonSet,
  selectedPolygonIds,
  selectedItemIds,
  selectedDimensionId,
  selectedAnnotationId,
  selectedPhotoId,
  multiSelectionPivot,
  selectPolygon,
  togglePolygonSelection,
  selectWorkstation,
  enterGroupEdit,
  selectDimension,
  selectAnnotation,
  selectPhoto,
  updatePolygon,
  updatePolygonVertex,
  insertPolygonVertex,
  removePolygonVertex,
  updateZoneDef,
  updateWorkstation,
  updateDimension,
  updateAnnotation,
  updatePhoto,
  pushHistorySnapshot,
  snapPointForDimension,
  startMultiDragSession,
  applyMultiDragDelta,
  finishMultiDragSession,
  getPointerWorldMm,
  onMultiRotateStart,
  onMultiRotateMove,
  onMultiRotateEnd,
}) => {
  return (
    <KonvaLayer ref={nodeRefs.fgLayerRef} listening={listening}>
      {foregroundPolygons.map((poly) => {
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
            ref={(node) => {
              if (node) nodeRefs.wsLabelNodeRefs.current.set(ws.id, node);
              else nodeRefs.wsLabelNodeRefs.current.delete(ws.id);
            }}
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
        const locked = isLayerEffectivelyLocked(dim.layerId, layers);
        const layerOpacity = getLayerEffectiveOpacity(dim.layerId, layers);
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
              if (locked || activeTool !== 'select') return;
              selectDimension(dim.id);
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
        const locked =
          isTimeMachinePreview || isLayerEffectivelyLocked(ann.layerId, layers);
        const layerOpacity = getLayerEffectiveOpacity(ann.layerId, layers);
        return (
          <AnnotationShape
            key={ann.id}
            annotation={ann}
            scale={scale}
            layerOpacity={layerOpacity}
            selected={ann.id === selectedAnnotationId}
            locked={locked}
            draggable={activeTool === 'select' && !isSpaceDown && !isTimeMachinePreview}
            onSelect={() => {
              if (locked || activeTool !== 'select') return;
              selectAnnotation(ann.id);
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

      {/* Referenzfotos auf Ebenen (rein ebenengesteuert, inkl. Zuschneiden/Drehen/Zeiger) */}
      {visiblePhotos.map((ph) => {
        const locked =
          isTimeMachinePreview || isLayerEffectivelyLocked(ph.layerId, layers);
        const layerOpacity = getLayerEffectiveOpacity(ph.layerId, layers);
        return (
          <PhotoShape
            key={ph.id}
            photo={ph}
            dataUrl={photoAssets?.[ph.assetId]}
            scale={scale}
            layerOpacity={layerOpacity}
            selected={ph.id === selectedPhotoId}
            locked={locked}
            draggable={activeTool === 'select' && !isSpaceDown && !isTimeMachinePreview}
            allowSelectWhenLocked={isTimeMachinePreview}
            onSelect={() => {
              if ((!isTimeMachinePreview && locked) || activeTool !== 'select') return;
              selectPhoto(ph.id);
            }}
            onDragEnd={(x, y, pointerX, pointerY) =>
              updatePhoto(
                ph.id,
                pointerX !== undefined && pointerY !== undefined
                  ? { x, y, pointerX, pointerY }
                  : { x, y },
                true,
              )
            }
            onResizeEnd={(width, height) => updatePhoto(ph.id, { width, height }, true)}
            onRotateEnd={(rotation) => updatePhoto(ph.id, { rotation }, true)}
            onPointerDragEnd={(px, py) =>
              updatePhoto(ph.id, { pointerX: px, pointerY: py }, true)
            }
          />
        );
      })}

      {/* Gemeinsamer Dreh-Griff für Mehrfachauswahl / Arbeitsplatz (Zero-Render Live-Drehung) */}
      {multiSelectionPivot && activeTool === 'select' && !isTimeMachinePreview && (
        <Group
          ref={nodeRefs.pivotGroupRef}
          x={multiSelectionPivot.cx}
          y={multiSelectionPivot.cy}
        >
          <Circle
            x={0}
            y={0}
            radius={4 / scale}
            fill="#4f46e5"
            stroke="#ffffff"
            strokeWidth={1.5 / scale}
            listening={false}
          />
          <Line
            ref={nodeRefs.pivotStemRef}
            points={[0, 0, 0, multiSelectionPivot.handleOffsetY]}
            stroke="#4f46e5"
            strokeWidth={1.5 / scale}
            dash={[4 / scale, 3 / scale]}
            listening={false}
          />
          <Circle
            x={0}
            y={multiSelectionPivot.handleOffsetY}
            radius={7.5 / scale}
            fill="#ffffff"
            stroke="#4f46e5"
            strokeWidth={2 / scale}
            draggable
            onMouseDown={(e) => {
              e.cancelBubble = true;
            }}
            onDragStart={(e) => onMultiRotateStart(multiSelectionPivot, e)}
            onDragMove={(e) => onMultiRotateMove(multiSelectionPivot, e)}
            onDragEnd={(e) => onMultiRotateEnd(multiSelectionPivot, e)}
          />
        </Group>
      )}
    </KonvaLayer>
  );
};
