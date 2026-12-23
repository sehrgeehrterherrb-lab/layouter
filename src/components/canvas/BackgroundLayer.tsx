import React from 'react';
import {
  Group,
  Image as KonvaImage,
  Layer as KonvaLayer,
  Shape,
} from 'react-konva';
import type { ActiveTool, FloorPlanData } from '../../types/layout';
import type { VisibleZoneEntry } from './types';

interface BackgroundLayerProps {
  fp: FloorPlanData;
  fpVisible: boolean;
  fpLocked: boolean;
  fpWidthMm: number;
  fpHeightMm: number;
  processedFloorPlanImg: HTMLCanvasElement | HTMLImageElement | null;
  isTimeMachinePreview: boolean;
  activeTool: ActiveTool;
  isSpaceDown: boolean;
  isPanning: boolean;
  updateFloorPlanSettings: (patch: Partial<FloorPlanData>) => void;
  showGrid: boolean;
  gridOpacity: number;
  gridLineStepMm: number;
  scale: number;
  stagePos: { x: number; y: number };
  stageSize: { width: number; height: number };
  visibleZonesData: VisibleZoneEntry[];
  zonesOpacity: number;
}

/**
 * Ebene 1: Grundriss-Bild -> darüber gebatchtes Raster -> darüber Zonen-Overlay.
 */
export const BackgroundLayer: React.FC<BackgroundLayerProps> = ({
  fp,
  fpVisible,
  fpLocked,
  fpWidthMm,
  fpHeightMm,
  processedFloorPlanImg,
  isTimeMachinePreview,
  activeTool,
  isSpaceDown,
  isPanning,
  updateFloorPlanSettings,
  showGrid,
  gridOpacity,
  gridLineStepMm,
  scale,
  stagePos,
  stageSize,
  visibleZonesData,
  zonesOpacity,
}) => {
  return (
    <KonvaLayer>
      {fpVisible && processedFloorPlanImg && fpWidthMm > 0 && fpHeightMm > 0 && (
        <KonvaImage
          name="floorplan-image"
          image={processedFloorPlanImg}
          x={fp.offsetX}
          y={fp.offsetY}
          width={fpWidthMm}
          height={fpHeightMm}
          opacity={fp.opacity}
          listening={!fpLocked && !isTimeMachinePreview}
          draggable={
            !fpLocked && !isTimeMachinePreview && activeTool === 'select' && !isSpaceDown && !isPanning
          }
          onDragStart={(e) => {
            if (e.evt.button !== 0 || fpLocked || isPanning) {
              e.target.stopDrag();
            }
          }}
          onDragEnd={(e) => {
            if (fpLocked) return;
            updateFloorPlanSettings({
              offsetX: Math.round(e.target.x()),
              offsetY: Math.round(e.target.y()),
            });
          }}
        />
      )}

      {/* Raster als einzelner Konva-Shape-Batch (2 Canvas-Stroke-Calls statt 200+ Einzel-Nodes) */}
      {showGrid && gridOpacity > 0.001 && (
        <Shape
          opacity={gridOpacity}
          listening={false}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
          sceneFunc={(ctx) => {
            const worldLeft = -stagePos.x / scale;
            const worldTop = -stagePos.y / scale;
            const worldRight = (stageSize.width - stagePos.x) / scale;
            const worldBottom = (stageSize.height - stagePos.y) / scale;

            let step = gridLineStepMm;
            while (step * scale < 10) {
              step *= 2;
            }
            const majorStep = step < 1000 ? 1000 : step * 5;
            const startX = Math.floor(worldLeft / step) * step;
            const endX = Math.ceil(worldRight / step) * step;
            const startY = Math.floor(worldTop / step) * step;
            const endY = Math.ceil(worldBottom / step) * step;

            ctx.beginPath();
            for (let x = startX; x <= endX; x += step) {
              if (Math.abs(x % majorStep) < 0.01) continue;
              ctx.moveTo(x, worldTop);
              ctx.lineTo(x, worldBottom);
            }
            for (let y = startY; y <= endY; y += step) {
              if (Math.abs(y % majorStep) < 0.01) continue;
              ctx.moveTo(worldLeft, y);
              ctx.lineTo(worldRight, y);
            }
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 0.75 / scale;
            ctx.stroke();

            ctx.beginPath();
            for (let x = startX; x <= endX; x += step) {
              if (Math.abs(x % majorStep) >= 0.01) continue;
              ctx.moveTo(x, worldTop);
              ctx.lineTo(x, worldBottom);
            }
            for (let y = startY; y <= endY; y += step) {
              if (Math.abs(y % majorStep) >= 0.01) continue;
              ctx.moveTo(worldLeft, y);
              ctx.lineTo(worldRight, y);
            }
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 1.25 / scale;
            ctx.stroke();
          }}
        />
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
  );
};
