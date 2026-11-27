import React from 'react';
import { Group, Line, Shape, Circle, Text } from 'react-konva';
import type { FreePolygon } from '../types/layout';
import { getFreePolygonMetrics } from '../utils/geometry';

interface FreePolygonShapeProps {
  polygon: FreePolygon;
  scale: number;
  layerOpacity: number;
  selected: boolean;
  locked: boolean;
  draggable: boolean;
  onSelect: () => void;
  onMoveEnd: (dxMm: number, dyMm: number) => void;
  onVertexDragStart: () => void;
  onVertexDragMove: (
    vertexIndex: number,
    rawX: number,
    rawY: number,
    shiftKey: boolean,
  ) => { x: number; y: number };
  onVertexDragEnd: (vertexIndex: number, x: number, y: number) => void;
  onInsertVertex: (afterIndex: number, x: number, y: number) => void;
  onRemoveVertex: (vertexIndex: number) => void;
}

export const FreePolygonShape: React.FC<FreePolygonShapeProps> = ({
  polygon,
  scale,
  layerOpacity,
  selected,
  locked,
  draggable,
  onSelect,
  onMoveEnd,
  onVertexDragStart,
  onVertexDragMove,
  onVertexDragEnd,
  onInsertVertex,
  onRemoveVertex,
}) => {
  const pts = polygon.points;
  const vertexCount = Math.floor(pts.length / 2);
  if (vertexCount < 2) return null;

  const metrics = getFreePolygonMetrics(pts, polygon.closed);
  const strokeWidth = Math.max(polygon.strokeWidthMm, (selected ? 2.5 : 1.5) / scale);
  const dash = polygon.dashed ? [Math.max(120, 8 / scale), Math.max(80, 5 / scale)] : undefined;

  const vertices: { x: number; y: number }[] = [];
  for (let i = 0; i < vertexCount; i++) {
    vertices.push({ x: pts[i * 2], y: pts[i * 2 + 1] });
  }

  const edgeCount = polygon.closed ? vertexCount : vertexCount - 1;
  const midpoints: { afterIndex: number; x: number; y: number }[] = [];
  if (selected && !locked) {
    for (let i = 0; i < edgeCount; i++) {
      const a = vertices[i];
      const b = vertices[(i + 1) % vertexCount];
      midpoints.push({
        afterIndex: i,
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      });
    }
  }

  return (
    <Group opacity={layerOpacity}>
      {/* Verschiebbare Hauptform */}
      <Group
        draggable={draggable && !locked}
        onClick={(e) => {
          e.cancelBubble = true;
          onSelect();
        }}
        onTap={(e) => {
          e.cancelBubble = true;
          onSelect();
        }}
        onDragStart={(e) => {
          e.cancelBubble = true;
          if (!selected) onSelect();
        }}
        onDragEnd={(e) => {
          e.cancelBubble = true;
          const dx = Math.round(e.target.x());
          const dy = Math.round(e.target.y());
          e.target.position({ x: 0, y: 0 });
          if (dx !== 0 || dy !== 0) {
            onMoveEnd(dx, dy);
          }
        }}
      >
        {/* Füllung + Umriss */}
        <Line
          points={pts}
          closed={polygon.closed}
          fill={polygon.closed && polygon.fill ? polygon.fill : undefined}
          opacity={polygon.closed && polygon.fill ? polygon.fillOpacity : 1}
          stroke={polygon.closed && polygon.fill ? undefined : polygon.stroke}
          strokeWidth={polygon.closed && polygon.fill ? 0 : strokeWidth}
          lineJoin="round"
          lineCap="round"
          hitStrokeWidth={Math.max(strokeWidth, 14 / scale)}
        />

        {/* Diagonale Schraffur (z. B. für Fluchtwege / Sperrflächen) */}
        {polygon.closed && polygon.hatched && vertexCount >= 3 && (
          <Shape
            listening={false}
            sceneFunc={(ctx) => {
              ctx.save();
              ctx.beginPath();
              ctx.moveTo(pts[0], pts[1]);
              for (let i = 2; i < pts.length; i += 2) {
                ctx.lineTo(pts[i], pts[i + 1]);
              }
              ctx.closePath();
              ctx.clip();

              const step = Math.max(250, 14 / scale);
              const span = metrics.maxX - metrics.minX + (metrics.maxY - metrics.minY);
              ctx.beginPath();
              for (let d = -span; d <= span; d += step) {
                const x1 = metrics.minX + d;
                const y1 = metrics.minY;
                const x2 = x1 - (metrics.maxY - metrics.minY);
                const y2 = metrics.maxY;
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
              }
              ctx.strokeStyle = polygon.stroke;
              ctx.globalAlpha = 0.32;
              ctx.lineWidth = Math.max(20, 1.4 / scale);
              ctx.stroke();
              ctx.restore();
            }}
          />
        )}

        {/* Klarer Umriss / Wandkontur (bei gefüllten Polygonen mit voller Deckkraft obenauf) */}
        <Line
          points={pts}
          closed={polygon.closed}
          stroke={selected ? '#2563eb' : polygon.stroke}
          strokeWidth={strokeWidth}
          dash={dash}
          lineJoin="round"
          lineCap="round"
          hitStrokeWidth={Math.max(strokeWidth, 14 / scale)}
        />

        {/* Optionale Beschriftung im Schwerpunkt */}
        {polygon.label && polygon.label.trim() && (
          <Text
            x={metrics.centerX - Math.max(polygon.label.length * 9, 100) / (2 * scale)}
            y={metrics.centerY - (13 / scale) / 2}
            width={Math.max(polygon.label.length * 9, 100) / scale}
            align="center"
            text={polygon.label}
            fontSize={13 / scale}
            fontStyle="bold"
            fontFamily="system-ui, sans-serif"
            fill={polygon.labelColor || polygon.stroke}
            stroke="#ffffff"
            strokeWidth={3.5 / scale}
            fillAfterStrokeEnabled={true}
            listening={false}
          />
        )}
      </Group>

      {/* Kanten-Mittelpunkte zum Einfügen neuer Eckpunkte */}
      {selected &&
        !locked &&
        midpoints.map((m) => (
          <Circle
            key={`mid-${m.afterIndex}`}
            x={m.x}
            y={m.y}
            radius={4.5 / scale}
            fill="#dbeafe"
            stroke="#2563eb"
            strokeWidth={1.3 / scale}
            opacity={0.85}
            onMouseDown={(e) => {
              e.cancelBubble = true;
            }}
            onClick={(e) => {
              e.cancelBubble = true;
              onInsertVertex(m.afterIndex, m.x, m.y);
            }}
            onTap={(e) => {
              e.cancelBubble = true;
              onInsertVertex(m.afterIndex, m.x, m.y);
            }}
          />
        ))}

      {/* Ziehbare Eckpunkt-Griffe */}
      {selected &&
        !locked &&
        vertices.map((v, idx) => (
          <Circle
            key={`v-${idx}`}
            x={v.x}
            y={v.y}
            radius={6.5 / scale}
            fill="#ffffff"
            stroke="#2563eb"
            strokeWidth={2 / scale}
            draggable
            onMouseDown={(e) => {
              e.cancelBubble = true;
              if (e.evt.button === 2) {
                e.evt.preventDefault();
                onRemoveVertex(idx);
              }
            }}
            onContextMenu={(e) => {
              e.evt.preventDefault();
              e.cancelBubble = true;
            }}
            onDragStart={(e) => {
              e.cancelBubble = true;
              onVertexDragStart();
            }}
            onDragMove={(e) => {
              e.cancelBubble = true;
              const snapped = onVertexDragMove(idx, e.target.x(), e.target.y(), e.evt.shiftKey);
              e.target.position(snapped);
            }}
            onDragEnd={(e) => {
              e.cancelBubble = true;
              onVertexDragEnd(idx, Math.round(e.target.x()), Math.round(e.target.y()));
            }}
          />
        ))}
    </Group>
  );
};
