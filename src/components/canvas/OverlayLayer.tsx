import React from 'react';
import {
  Arc,
  Circle,
  Ellipse,
  Group,
  Layer as KonvaLayer,
  Line,
  Rect,
  Shape,
  Text,
} from 'react-konva';
import type { ActiveTool, CalibrationPoint, ZoneDef } from '../../types/layout';
import { formatLengthMm, formatSmartMm } from '../../utils/units';
import { DimensionLineShape } from '../DimensionLineShape';
import { drawPowerToysRuler } from './rulerRenderer';
import type {
  CanvasNodeRefs,
  DimHoverSnap,
  MarqueeRect,
  PolyHoverPt,
  ShapeDraft,
  SnapGuide,
} from './types';

interface OverlayLayerProps {
  nodeRefs: CanvasNodeRefs;
  scale: number;
  stagePos: { x: number; y: number };
  stageSize: { width: number; height: number };
  activeTool: ActiveTool;
  isSpaceDown: boolean;
  isPanning: boolean;
  isRulerTool: boolean;
  showLiveDragDistances: boolean;
  isFloorPlanEraseTool: boolean;
  isZoneTool: boolean;
  isDimensionTool: boolean;
  isPolygonTool: boolean;
  dimensionColor: string;
  floorPlanEraserSizeMm: number;
  zoneBrushRadiusCells: number;
  zoneCellSizeMm: number;
  activeZoneDef: ZoneDef | null;
  snapGuides: SnapGuide[];
  marquee: MarqueeRect | null;
  calibrationPoints: CalibrationPoint[];
  cropDraft: MarqueeRect | null;
  shapeDraft: ShapeDraft | null;
  polyDraftPoints: number[];
  polyHoverPt: PolyHoverPt | null;
  dimDraftStart: { x: number; y: number } | null;
  dimHoverSnap: DimHoverSnap | null;
}

/**
 * Ebene 5 (`listening={false}`): Snap-Linien, Auswahlrahmen, Kalibrierung,
 * Zeichen-Vorschauen, PowerToys-Lineal (Zero-Render), Radiergummi- & Zonen-Pinselvorschau.
 */
export const OverlayLayer: React.FC<OverlayLayerProps> = ({
  nodeRefs,
  scale,
  stagePos,
  stageSize,
  activeTool,
  isSpaceDown,
  isPanning,
  isRulerTool,
  showLiveDragDistances,
  isFloorPlanEraseTool,
  isZoneTool,
  isDimensionTool,
  isPolygonTool,
  dimensionColor,
  floorPlanEraserSizeMm,
  zoneBrushRadiusCells,
  zoneCellSizeMm,
  activeZoneDef,
  snapGuides,
  marquee,
  calibrationPoints,
  cropDraft,
  shapeDraft,
  polyDraftPoints,
  polyHoverPt,
  dimDraftStart,
  dimHoverSnap,
}) => {
  return (
    <KonvaLayer listening={false}>
      {snapGuides.map((g, idx) =>
        g.orientation === 'v' ? (
          <Line
            key={idx}
            points={[
              g.pos,
              -stagePos.y / scale,
              g.pos,
              (stageSize.height - stagePos.y) / scale,
            ]}
            stroke="#3b82f6"
            strokeWidth={1 / scale}
            dash={[5 / scale, 4 / scale]}
          />
        ) : (
          <Line
            key={idx}
            points={[
              -stagePos.x / scale,
              g.pos,
              (stageSize.width - stagePos.x) / scale,
              g.pos,
            ]}
            stroke="#3b82f6"
            strokeWidth={1 / scale}
            dash={[5 / scale, 4 / scale]}
          />
        ),
      )}

      {marquee && (
        <Rect
          x={Math.min(marquee.x1, marquee.x2)}
          y={Math.min(marquee.y1, marquee.y2)}
          width={Math.abs(marquee.x2 - marquee.x1)}
          height={Math.abs(marquee.y2 - marquee.y1)}
          fill="rgba(37, 99, 235, 0.12)"
          stroke="#2563eb"
          strokeWidth={1.4 / scale}
          dash={[5 / scale, 3 / scale]}
        />
      )}

      {calibrationPoints.length === 2 && (
        <Line
          points={[
            calibrationPoints[0].xMm,
            calibrationPoints[0].yMm,
            calibrationPoints[1].xMm,
            calibrationPoints[1].yMm,
          ]}
          stroke="#f59e0b"
          strokeWidth={2.5 / scale}
          dash={[8 / scale, 4 / scale]}
        />
      )}

      {calibrationPoints.map((pt, idx) => (
        <Circle
          key={idx}
          x={pt.xMm}
          y={pt.yMm}
          radius={6 / scale}
          fill="#f59e0b"
          stroke="#ffffff"
          strokeWidth={2 / scale}
        />
      ))}

      {/* Druckausschnitt-Rahmen beim Aufziehen */}
      {cropDraft && (() => {
        const rx = Math.min(cropDraft.x1, cropDraft.x2);
        const ry = Math.min(cropDraft.y1, cropDraft.y2);
        const rw = Math.abs(cropDraft.x2 - cropDraft.x1);
        const rh = Math.abs(cropDraft.y2 - cropDraft.y1);
        const label = `${formatLengthMm(rw, 'm')} × ${formatLengthMm(rh, 'm')}`;
        return (
          <Group>
            <Rect
              x={rx}
              y={ry}
              width={rw}
              height={rh}
              fill="rgba(5, 150, 105, 0.14)"
              stroke="#059669"
              strokeWidth={2.2 / scale}
              dash={[8 / scale, 5 / scale]}
            />
            {rw > 200 && rh > 200 && (
              <Text
                x={rx}
                y={ry + rh / 2 - 8 / scale}
                width={rw}
                align="center"
                text={label}
                fontSize={14 / scale}
                fontStyle="bold"
                fontFamily="ui-monospace, monospace"
                fill="#065f46"
                stroke="#ffffff"
                strokeWidth={3.5 / scale}
                fillAfterStrokeEnabled={true}
              />
            )}
          </Group>
        );
      })()}

      {/* Live-Vorschau beim Aufziehen eines freien Rechtecks, Kreises oder einer Linie */}
      {shapeDraft && (() => {
        if (shapeDraft.kind === 'line') {
          const len = Math.hypot(shapeDraft.x2 - shapeDraft.x1, shapeDraft.y2 - shapeDraft.y1);
          return (
            <Group>
              <Line
                points={[shapeDraft.x1, shapeDraft.y1, shapeDraft.x2, shapeDraft.y2]}
                stroke="#059669"
                strokeWidth={2.5 / scale}
                dash={[6 / scale, 4 / scale]}
                lineCap="round"
              />
              {len >= 20 && (
                <Text
                  x={(shapeDraft.x1 + shapeDraft.x2) / 2 - 55 / scale}
                  y={(shapeDraft.y1 + shapeDraft.y2) / 2 - 18 / scale}
                  width={110 / scale}
                  align="center"
                  text={formatSmartMm(len)}
                  fontSize={12.5 / scale}
                  fontStyle="bold"
                  fontFamily="ui-monospace, monospace"
                  fill="#065f46"
                  stroke="#ffffff"
                  strokeWidth={3.5 / scale}
                  fillAfterStrokeEnabled={true}
                />
              )}
            </Group>
          );
        }
        const rx = Math.min(shapeDraft.x1, shapeDraft.x2);
        const ry = Math.min(shapeDraft.y1, shapeDraft.y2);
        const rw = Math.abs(shapeDraft.x2 - shapeDraft.x1);
        const rh = Math.abs(shapeDraft.y2 - shapeDraft.y1);
        const label = `${formatSmartMm(rw)} × ${formatSmartMm(rh)}`;
        return (
          <Group>
            {shapeDraft.kind === 'circle' ? (
              <Ellipse
                x={rx + rw / 2}
                y={ry + rh / 2}
                radiusX={Math.max(10, rw / 2)}
                radiusY={Math.max(10, rh / 2)}
                fill="rgba(16, 185, 129, 0.16)"
                stroke="#059669"
                strokeWidth={2 / scale}
                dash={[6 / scale, 4 / scale]}
              />
            ) : (
              <Rect
                x={rx}
                y={ry}
                width={rw}
                height={rh}
                fill="rgba(16, 185, 129, 0.16)"
                stroke="#059669"
                strokeWidth={2 / scale}
                dash={[6 / scale, 4 / scale]}
              />
            )}
            {(rw > 80 || rh > 80) && (
              <Text
                x={rx + rw / 2 - 70 / scale}
                y={ry + rh / 2 - 8 / scale}
                width={140 / scale}
                align="center"
                text={label}
                fontSize={12.5 / scale}
                fontStyle="bold"
                fontFamily="ui-monospace, monospace"
                fill="#065f46"
                stroke="#ffffff"
                strokeWidth={3.5 / scale}
                fillAfterStrokeEnabled={true}
              />
            )}
          </Group>
        );
      })()}

      {/* Live-Vorschau beim Zeichnen eines freien Polygons (inkl. Länge & Winkelanzeige!) */}
      {isPolygonTool && (polyDraftPoints.length > 0 || polyHoverPt) && (() => {
        const n = polyDraftPoints.length;
        const lastX = n >= 2 ? polyDraftPoints[n - 2] : null;
        const lastY = n >= 2 ? polyDraftPoints[n - 1] : null;
        const prevX = n >= 4 ? polyDraftPoints[n - 4] : null;
        const prevY = n >= 4 ? polyDraftPoints[n - 3] : null;
        const previewPts = polyHoverPt
          ? [...polyDraftPoints, polyHoverPt.x, polyHoverPt.y]
          : polyDraftPoints;
        const segLen =
          lastX !== null && lastY !== null && polyHoverPt
            ? Math.hypot(polyHoverPt.x - lastX, polyHoverPt.y - lastY)
            : 0;

        // Winkelberechnung für Live-Winkelbogen & Grad-Anzeige am Scheitelpunkt
        let angleOverlay: {
          deg: number;
          label: string;
          arcStartDeg: number;
          arcSweepDeg: number;
          labelX: number;
          labelY: number;
          isClean: boolean;
          refGuide?: number[];
        } | null = null;

        if (lastX !== null && lastY !== null && polyHoverPt && segLen >= 20) {
          const curAngleRad = Math.atan2(polyHoverPt.y - lastY, polyHoverPt.x - lastX);
          const refAngleRad =
            prevX !== null && prevY !== null
              ? Math.atan2(prevY - lastY, prevX - lastX)
              : 0; // Bei der 1. Kante: Referenz = Horizontale (+X)

          const signedDeltaRad = Math.atan2(
            Math.sin(curAngleRad - refAngleRad),
            Math.cos(curAngleRad - refAngleRad),
          );
          const absDeg = Math.abs((signedDeltaRad * 180) / Math.PI);
          const rounded1 = Math.round(absDeg * 10) / 10;
          const isWhole = Math.abs(rounded1 - Math.round(rounded1)) < 0.05;
          const isClean =
            Boolean(polyHoverPt.angleSnapped) ||
            [0, 45, 90, 135, 180].some((c) => Math.abs(absDeg - c) < 0.15);
          const label = isWhole
            ? `${Math.round(rounded1)}°`
            : `${rounded1.toFixed(1).replace('.', ',')}°`;

          const startRad = signedDeltaRad >= 0 ? refAngleRad : curAngleRad;
          const sweepDeg = Math.abs((signedDeltaRad * 180) / Math.PI);
          const bisectorRad = refAngleRad + signedDeltaRad / 2;
          const labelDist = 42 / scale;

          angleOverlay = {
            deg: absDeg,
            label,
            arcStartDeg: (startRad * 180) / Math.PI,
            arcSweepDeg: sweepDeg,
            labelX: lastX + Math.cos(bisectorRad) * labelDist,
            labelY: lastY + Math.sin(bisectorRad) * labelDist,
            isClean,
            refGuide:
              prevX === null
                ? [lastX, lastY, lastX + 36 / scale, lastY]
                : undefined,
          };
        }

        return (
          <Group>
            {previewPts.length >= 6 && (
              <Line
                points={previewPts}
                closed
                fill="#10b981"
                opacity={0.14}
              />
            )}
            {polyDraftPoints.length >= 4 && (
              <Line
                points={polyDraftPoints}
                stroke="#059669"
                strokeWidth={2.2 / scale}
                lineJoin="round"
              />
            )}
            {lastX !== null && lastY !== null && polyHoverPt && (
              <>
                <Line
                  points={[lastX, lastY, polyHoverPt.x, polyHoverPt.y]}
                  stroke={polyHoverPt.angleSnapped ? '#10b981' : '#059669'}
                  strokeWidth={(polyHoverPt.angleSnapped ? 2.2 : 1.8) / scale}
                  dash={[6 / scale, 4 / scale]}
                />

                {/* Winkelbogen + exakte Gradanzeige am Scheitelpunkt */}
                {angleOverlay && (
                  <>
                    {angleOverlay.refGuide && (
                      <Line
                        points={angleOverlay.refGuide}
                        stroke="#94a3b8"
                        strokeWidth={1.1 / scale}
                        dash={[3 / scale, 3 / scale]}
                      />
                    )}
                    {angleOverlay.arcSweepDeg > 1 && angleOverlay.arcSweepDeg < 179.5 && (
                      <Arc
                        x={lastX}
                        y={lastY}
                        innerRadius={0}
                        outerRadius={24 / scale}
                        rotation={angleOverlay.arcStartDeg}
                        angle={angleOverlay.arcSweepDeg}
                        fill={angleOverlay.isClean ? 'rgba(16, 185, 129, 0.20)' : 'rgba(51, 65, 85, 0.10)'}
                        stroke={angleOverlay.isClean ? '#059669' : '#64748b'}
                        strokeWidth={1.3 / scale}
                      />
                    )}
                    <Text
                      x={angleOverlay.labelX - 32 / scale}
                      y={angleOverlay.labelY - 7 / scale}
                      width={64 / scale}
                      align="center"
                      text={angleOverlay.label}
                      fontSize={11.5 / scale}
                      fontStyle="bold"
                      fontFamily="ui-monospace, monospace"
                      fill={angleOverlay.isClean ? '#047857' : '#334155'}
                      stroke="#ffffff"
                      strokeWidth={3.2 / scale}
                      fillAfterStrokeEnabled={true}
                    />
                  </>
                )}

                {/* Kantenlänge in der Mitte des aktiven Segments */}
                {segLen >= 20 && (
                  <Text
                    x={(lastX + polyHoverPt.x) / 2 - 45 / scale}
                    y={(lastY + polyHoverPt.y) / 2 - 18 / scale}
                    width={90 / scale}
                    align="center"
                    text={formatSmartMm(segLen)}
                    fontSize={12 / scale}
                    fontStyle="bold"
                    fontFamily="ui-monospace, monospace"
                    fill="#065f46"
                    stroke="#ffffff"
                    strokeWidth={3.5 / scale}
                    fillAfterStrokeEnabled={true}
                  />
                )}
              </>
            )}
            {Array.from({ length: Math.floor(n / 2) }, (_, i) => (
              <Circle
                key={i}
                x={polyDraftPoints[i * 2]}
                y={polyDraftPoints[i * 2 + 1]}
                radius={(i === 0 && polyHoverPt?.closeToStart ? 9 : 5) / scale}
                fill={i === 0 && polyHoverPt?.closeToStart ? '#10b981' : '#ffffff'}
                stroke="#059669"
                strokeWidth={2 / scale}
              />
            ))}
            {polyHoverPt && !polyHoverPt.closeToStart && (
              <Circle
                x={polyHoverPt.x}
                y={polyHoverPt.y}
                radius={(polyHoverPt.snappedToObj ? 6 : 4) / scale}
                fill={polyHoverPt.snappedToObj ? '#10b981' : '#059669'}
                stroke="#ffffff"
                strokeWidth={1.8 / scale}
              />
            )}
          </Group>
        );
      })()}

      {/* Live-Vorschau beim Zeichnen einer Maßlinie */}
      {isDimensionTool && dimHoverSnap && (
        <>
          {dimDraftStart && (
            <DimensionLineShape
              x1={dimDraftStart.x}
              y1={dimDraftStart.y}
              x2={dimHoverSnap.x}
              y2={dimHoverSnap.y}
              color={dimensionColor}
              scale={scale}
              isPreview={true}
            />
          )}
          <Circle
            x={dimHoverSnap.x}
            y={dimHoverSnap.y}
            radius={(dimHoverSnap.snappedToObj ? 6 : 4) / scale}
            fill={dimHoverSnap.snappedToObj ? '#10b981' : '#0284c7'}
            stroke="#ffffff"
            strokeWidth={1.8 / scale}
          />
        </>
      )}

      {/* PowerToys-Lineal, Live-Abstände beim Ziehen & Punkt-zu-Punkt-Messung (Zero-Render) */}
      {(isRulerTool || showLiveDragDistances) && (
        <Shape
          ref={nodeRefs.rulerShapeRef}
          listening={false}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
          sceneFunc={(ctx) =>
            drawPowerToysRuler(
              ctx,
              scale,
              nodeRefs.rulerAutoRef.current,
              nodeRefs.rulerMeasureRef.current,
            )
          }
        />
      )}

      {/* Live-Vorschau für Grundriss-Radiergummi (Zero-Render über Konva-Refs) */}
      {isFloorPlanEraseTool && !isSpaceDown && !isPanning && (
        <>
          <Rect
            ref={nodeRefs.fpEraseRectRef}
            visible={false}
            x={0}
            y={0}
            width={0}
            height={0}
            fill="#ffffff"
            opacity={0.78}
            stroke="#e11d48"
            strokeWidth={2 / scale}
            dash={[6 / scale, 4 / scale]}
            listening={false}
            perfectDrawEnabled={false}
          />
          <Line
            ref={nodeRefs.fpEraseBrushLineRef}
            visible={false}
            points={[]}
            stroke="#ffffff"
            strokeWidth={floorPlanEraserSizeMm}
            lineCap="round"
            lineJoin="round"
            opacity={0.85}
            listening={false}
            perfectDrawEnabled={false}
          />
          {activeTool === 'floorplan-erase-brush' && (
            <Circle
              ref={nodeRefs.fpEraseCursorRef}
              visible={false}
              x={0}
              y={0}
              radius={floorPlanEraserSizeMm / 2}
              fill="#ffffff"
              opacity={0.45}
              stroke="#e11d48"
              strokeWidth={2 / scale}
              dash={[5 / scale, 3 / scale]}
              listening={false}
              perfectDrawEnabled={false}
              shadowForStrokeEnabled={false}
            />
          )}
        </>
      )}

      {/* Live-Pinselvorschau für Zonen-Pinsel & Radiergummi (Zero-Render über Konva-Ref) */}
      {isZoneTool && !isSpaceDown && !isPanning && (
        <Circle
          ref={nodeRefs.zoneCursorRef}
          visible={false}
          x={0}
          y={0}
          radius={
            zoneBrushRadiusCells <= 1
              ? zoneCellSizeMm * 0.6
              : zoneBrushRadiusCells * zoneCellSizeMm
          }
          fill={
            activeTool === 'zone-paint' && activeZoneDef
              ? activeZoneDef.color
              : '#64748b'
          }
          opacity={0.22}
          stroke={
            activeTool === 'zone-paint' && activeZoneDef
              ? activeZoneDef.color
              : '#334155'
          }
          strokeWidth={2 / scale}
          dash={activeTool === 'zone-erase' ? [6 / scale, 4 / scale] : undefined}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
        />
      )}
    </KonvaLayer>
  );
};
