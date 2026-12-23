import type React from 'react';
import type Konva from 'konva';
import type { WorkstationGroup, ZoneDef } from '../../types/layout';
import type { RulerAutoResult, RulerScene } from '../../utils/rulerGeometry';
import type { computeSingleZoneStats, renderRasterZoneToOffscreenCanvas } from '../../utils/zoneCanvas';

export interface CanvasStageHandle {
  resetView: () => void;
  getViewportCenterMm: () => { x: number; y: number };
}

export interface SnapGuide {
  orientation: 'v' | 'h';
  pos: number;
}

export interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ShapeDraft {
  kind: 'rect' | 'circle' | 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DimHoverSnap {
  x: number;
  y: number;
  snappedToObj: boolean;
}

export interface PolyHoverPt {
  x: number;
  y: number;
  closeToStart: boolean;
  snappedToObj: boolean;
  angleSnapped?: boolean;
}

export type FloorPlanEraseDraft =
  | { kind: 'rect'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'brush'; pointsMm: number[] };

export interface RulerMeasureState {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  snappedStart: boolean;
  snappedEnd: boolean;
  dragging: boolean;
}

export interface DragRulerState {
  scene: RulerScene;
  baseBox: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface SnapTargetsCache {
  anchorId: string;
  targetXs: number[];
  targetYs: number[];
  anchorRelBounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
}

export interface DragSession {
  anchorType: 'item' | 'poly';
  anchorId: string;
  movingItems: { id: string; x: number; y: number }[];
  movingPolys: { id: string; kind: 'polygon' | 'rect' | 'circle'; x: number; y: number }[];
  movingWsIds: string[];
}

export interface SingleRotateSession {
  itemId: string;
  initialRot: number;
  currentRot: number;
}

export interface MultiRotateSession {
  cx: number;
  cy: number;
  totalDelta: number;
  items: { id: string; x: number; y: number; rotation: number }[];
  polys: { id: string; kind: 'polygon' | 'rect' | 'circle'; x: number; y: number; rotation: number }[];
  wsIds: string[];
  wsLabels: { id: string; baseX: number; baseY: number }[];
}

export interface WsBoundsEntry {
  borderX: number;
  borderY: number;
  labelX: number;
  labelY: number;
}

export interface VisibleWorkstationEntry {
  ws: WorkstationGroup;
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
  };
  isFullySelected: boolean;
  isEditing: boolean;
  locked: boolean;
}

export interface VisibleZoneEntry {
  zone: ZoneDef;
  isSmoothed: boolean;
  raster: ReturnType<typeof renderRasterZoneToOffscreenCanvas>;
  stats: ReturnType<typeof computeSingleZoneStats>;
  layerOpacity: number;
  locked: boolean;
}

export interface MultiSelectionPivot {
  cx: number;
  cy: number;
  handleY: number;
  handleOffsetY: number;
}

export interface ZoneStrokeState {
  active: boolean;
  mode: 'paint' | 'erase';
  lastXMm: number;
  lastYMm: number;
}

/**
 * Gemeinsamer Container für alle Zero-Render Konva-Layer-, Node- und Overlay-Refs.
 * Wird einmalig in CanvasStage erzeugt und ohne Re-Render an Hooks & Layer-Komponenten durchgereicht.
 */
export interface CanvasNodeRefs {
  stageRef: React.RefObject<Konva.Stage | null>;
  bgLayerRef: React.RefObject<Konva.Layer | null>;
  itemsLayerRef: React.RefObject<Konva.Layer | null>;
  fgLayerRef: React.RefObject<Konva.Layer | null>;
  itemNodeRefs: React.RefObject<Map<string, Konva.Group>>;
  itemLabelNodeRefs: React.RefObject<Map<string, Konva.Group>>;
  polyNodeRefs: React.RefObject<Map<string, Konva.Group>>;
  wsBorderNodeRefs: React.RefObject<Map<string, Konva.Rect>>;
  wsLabelNodeRefs: React.RefObject<Map<string, Konva.Group>>;
  pivotGroupRef: React.RefObject<Konva.Group | null>;
  pivotStemRef: React.RefObject<Konva.Line | null>;
  wsBoundsMapRef: React.RefObject<Map<string, WsBoundsEntry>>;
  pivotBaseRef: React.RefObject<{ cx: number; cy: number } | null>;
  rulerShapeRef: React.RefObject<Konva.Shape | null>;
  rulerAutoRef: React.RefObject<RulerAutoResult | null>;
  rulerMeasureRef: React.RefObject<RulerMeasureState | null>;
  dragRulerRef: React.RefObject<DragRulerState | null>;
  zoneCursorRef: React.RefObject<Konva.Circle | null>;
  fpEraseRectRef: React.RefObject<Konva.Rect | null>;
  fpEraseBrushLineRef: React.RefObject<Konva.Line | null>;
  fpEraseCursorRef: React.RefObject<Konva.Circle | null>;
}

export const MIN_SCALE = 0.004;
export const MAX_SCALE = 1.5;
export const DEFAULT_SCALE = 0.05;
