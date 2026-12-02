import React, { useCallback, useRef } from 'react';
import { Group, Line, Rect, Ellipse, Shape, Circle, Text } from 'react-konva';
import type Konva from 'konva';
import type { FreePolygon } from '../types/layout';
import { getFreePolygonMetrics } from '../utils/geometry';
import { normalizeAngleDeg } from '../utils/units';

interface FreePolygonShapeProps {
  polygon: FreePolygon;
  scale: number;
  layerOpacity: number;
  selected: boolean;
  showHandles: boolean;
  locked: boolean;
  draggable: boolean;
  nodeRef?: (node: Konva.Group | null) => void;
  onSelect: (additive: boolean) => void;
  onDragBegin?: () => void;
  onDragDeltaMove?: (dxMm: number, dyMm: number) => void;
  onMoveEnd: (dxMm: number, dyMm: number) => void;
  onUpdateRectOrCircle: (
    patch: Partial<Pick<FreePolygon, 'x' | 'y' | 'width' | 'height' | 'rotation'>>,
    recordHistory?: boolean,
  ) => void;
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
  getPointerWorldMm: () => { x: number; y: number } | null;
}

export const FreePolygonShape: React.FC<FreePolygonShapeProps> = ({
  polygon,
  scale,
  layerOpacity,
  selected,
  showHandles,
  locked,
  draggable,
  nodeRef,
  onSelect,
  onDragBegin,
  onDragDeltaMove,
  onMoveEnd,
  onUpdateRectOrCircle,
  onVertexDragStart,
  onVertexDragMove,
  onVertexDragEnd,
  onInsertVertex,
  onRemoveVertex,
  getPointerWorldMm,
}) => {
  const internalGroupRef = useRef<Konva.Group | null>(null);
  const labelGroupRef = useRef<Konva.Group | null>(null);
  const pendingRotRef = useRef<number | null>(null);

  const setGroupRef = useCallback(
    (node: Konva.Group | null) => {
      internalGroupRef.current = node;
      nodeRef?.(node);
    },
    [nodeRef],
  );

  const kind = polygon.kind ?? 'polygon';
  const strokeWidth = Math.max(polygon.strokeWidthMm, (selected ? 2.5 : 1.5) / scale);
  const dash = polygon.dashed ? [Math.max(120, 8 / scale), Math.max(80, 5 / scale)] : undefined;

  // --- Fall 1: Rechteck oder Kreis / Ellipse direkt auf dem Haupt-Canvas ---
  if (kind === 'rect' || kind === 'circle') {
    const cx = polygon.x ?? 0;
    const cy = polygon.y ?? 0;
    const w = Math.max(50, polygon.width ?? 1000);
    const h = Math.max(50, polygon.height ?? 1000);
    const rot = polygon.rotation ?? 0;
    const hw = w / 2;
    const hh = h / 2;
    const rotHandleDist = hh + 28 / scale;

    return (
      <Group
        ref={setGroupRef}
        x={cx}
        y={cy}
        rotation={rot}
        opacity={layerOpacity}
        listening={!locked}
        draggable={draggable && !locked}
        onClick={(e) => {
          e.cancelBubble = true;
          onSelect(e.evt.shiftKey || e.evt.ctrlKey);
        }}
        onTap={(e) => {
          e.cancelBubble = true;
          onSelect(false);
        }}
        onDragStart={(e) => {
          e.cancelBubble = true;
          if (!selected) onSelect(false);
          onDragBegin?.();
        }}
        onDragMove={(e) => {
          e.cancelBubble = true;
          onDragDeltaMove?.(
            Math.round(e.target.x() - cx),
            Math.round(e.target.y() - cy),
          );
        }}
        onDragEnd={(e) => {
          e.cancelBubble = true;
          const dx = Math.round(e.target.x() - cx);
          const dy = Math.round(e.target.y() - cy);
          onMoveEnd(dx, dy);
        }}
      >
        {/* Füllung */}
        {polygon.fill && (
          kind === 'circle' ? (
            <Ellipse
              x={0}
              y={0}
              radiusX={hw}
              radiusY={hh}
              fill={polygon.fill}
              opacity={polygon.fillOpacity}
              perfectDrawEnabled={false}
              shadowForStrokeEnabled={false}
            />
          ) : (
            <Rect
              x={-hw}
              y={-hh}
              width={w}
              height={h}
              fill={polygon.fill}
              opacity={polygon.fillOpacity}
              perfectDrawEnabled={false}
              shadowForStrokeEnabled={false}
            />
          )
        )}

        {/* Diagonale Schraffur (z. B. rechteckiger Fluchtweg oder runde Sperrzone) */}
        {polygon.hatched && (
          <Shape
            listening={false}
            perfectDrawEnabled={false}
            shadowForStrokeEnabled={false}
            sceneFunc={(ctx) => {
              ctx.save();
              ctx.beginPath();
              if (kind === 'circle') {
                ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
              } else {
                ctx.rect(-hw, -hh, w, h);
              }
              ctx.clip();

              const step = Math.max(250, 14 / scale);
              const span = w + h;
              ctx.beginPath();
              for (let d = -span; d <= span; d += step) {
                ctx.moveTo(-hw + d, -hh);
                ctx.lineTo(-hw + d - h, hh);
              }
              ctx.strokeStyle = polygon.stroke;
              ctx.globalAlpha = 0.32;
              ctx.lineWidth = Math.max(20, 1.4 / scale);
              ctx.stroke();
              ctx.restore();
            }}
          />
        )}

        {/* Umriss / Wandkontur */}
        {kind === 'circle' ? (
          <Ellipse
            x={0}
            y={0}
            radiusX={hw}
            radiusY={hh}
            stroke={selected ? '#2563eb' : polygon.stroke}
            strokeWidth={strokeWidth}
            dash={dash}
            hitStrokeWidth={Math.max(strokeWidth, 14 / scale)}
            perfectDrawEnabled={false}
            shadowForStrokeEnabled={false}
          />
        ) : (
          <Rect
            x={-hw}
            y={-hh}
            width={w}
            height={h}
            stroke={selected ? '#2563eb' : polygon.stroke}
            strokeWidth={strokeWidth}
            dash={dash}
            hitStrokeWidth={Math.max(strokeWidth, 14 / scale)}
            perfectDrawEnabled={false}
            shadowForStrokeEnabled={false}
          />
        )}

        {/* Optionale Beschriftung (bleibt lesbar aufrecht) */}
        {polygon.label && polygon.label.trim() && (
          <Group ref={labelGroupRef} x={0} y={0} rotation={-rot} listening={false}>
            <Text
              x={-Math.max(polygon.label.length * 9, 100) / (2 * scale)}
              y={-(13 / scale) / 2}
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
            />
          </Group>
        )}

        {/* Griffe (Drehen + Breite/Höhe/Ecke) nur bei Einzelauswahl */}
        {showHandles && !locked && (
          <>
            {/* Dreh-Griff oben (Zero-Render Live-Drehung) */}
            <Line
              points={[0, -hh, 0, -rotHandleDist]}
              stroke="#2563eb"
              strokeWidth={1.5 / scale}
              listening={false}
            />
            <Circle
              x={0}
              y={-rotHandleDist}
              radius={6.5 / scale}
              fill="#ffffff"
              stroke="#2563eb"
              strokeWidth={2 / scale}
              draggable
              onMouseDown={(e) => {
                e.cancelBubble = true;
              }}
              onDragStart={(e) => {
                e.cancelBubble = true;
                pendingRotRef.current = rot;
              }}
              onDragMove={(e) => {
                e.cancelBubble = true;
                const pt = getPointerWorldMm();
                if (!pt) return;
                let angle = (Math.atan2(pt.y - cy, pt.x - cx) * 180) / Math.PI + 90;
                angle = e.evt.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
                const norm = normalizeAngleDeg(angle);
                pendingRotRef.current = norm;
                if (internalGroupRef.current) {
                  internalGroupRef.current.rotation(norm);
                  labelGroupRef.current?.rotation(-norm);
                  internalGroupRef.current.getLayer()?.batchDraw();
                }
                e.target.position({ x: 0, y: -rotHandleDist });
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                e.target.position({ x: 0, y: -rotHandleDist });
                const finalRot = pendingRotRef.current;
                pendingRotRef.current = null;
                if (finalRot !== null && finalRot !== rot) {
                  onUpdateRectOrCircle({ rotation: finalRot }, true);
                }
              }}
            />

            {/* Rechter Griff: Breite */}
            <Rect
              x={hw - 5 / scale}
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
                onVertexDragStart();
              }}
              onDragMove={(e) => {
                e.cancelBubble = true;
                const localX = e.target.x() + 5 / scale;
                const nextW = Math.max(50, Math.round((localX * 2) / 50) * 50);
                onUpdateRectOrCircle({ width: nextW }, false);
                e.target.position({ x: nextW / 2 - 5 / scale, y: -5 / scale });
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                e.target.position({ x: hw - 5 / scale, y: -5 / scale });
              }}
            />

            {/* Unterer Griff: Höhe / Länge */}
            <Rect
              x={-5 / scale}
              y={hh - 5 / scale}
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
                onVertexDragStart();
              }}
              onDragMove={(e) => {
                e.cancelBubble = true;
                const localY = e.target.y() + 5 / scale;
                const nextH = Math.max(50, Math.round((localY * 2) / 50) * 50);
                onUpdateRectOrCircle({ height: nextH }, false);
                e.target.position({ x: -5 / scale, y: nextH / 2 - 5 / scale });
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                e.target.position({ x: -5 / scale, y: hh - 5 / scale });
              }}
            />

            {/* Eck-Griff unten rechts: Breite & Höhe gleichzeitig (Shift = Quadrat/Kreis) */}
            <Rect
              x={hw - 5 / scale}
              y={hh - 5 / scale}
              width={10 / scale}
              height={10 / scale}
              cornerRadius={2 / scale}
              fill="#059669"
              stroke="#ffffff"
              strokeWidth={1.8 / scale}
              draggable
              onMouseDown={(e) => {
                e.cancelBubble = true;
              }}
              onDragStart={(e) => {
                e.cancelBubble = true;
                onVertexDragStart();
              }}
              onDragMove={(e) => {
                e.cancelBubble = true;
                const localX = e.target.x() + 5 / scale;
                const localY = e.target.y() + 5 / scale;
                let nextW = Math.max(50, Math.round((localX * 2) / 50) * 50);
                let nextH = Math.max(50, Math.round((localY * 2) / 50) * 50);
                if (e.evt.shiftKey) {
                  const side = Math.max(nextW, nextH);
                  nextW = side;
                  nextH = side;
                }
                onUpdateRectOrCircle({ width: nextW, height: nextH }, false);
                e.target.position({ x: nextW / 2 - 5 / scale, y: nextH / 2 - 5 / scale });
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                e.target.position({ x: hw - 5 / scale, y: hh - 5 / scale });
              }}
            />
          </>
        )}
      </Group>
    );
  }

  // --- Fall 2: Freies Polygon / Linienzug ---
  const pts = polygon.points;
  const vertexCount = Math.floor(pts.length / 2);
  if (vertexCount < 2) return null;

  const metrics = getFreePolygonMetrics(pts, polygon.closed);

  const vertices: { x: number; y: number }[] = [];
  for (let i = 0; i < vertexCount; i++) {
    vertices.push({ x: pts[i * 2], y: pts[i * 2 + 1] });
  }

  const edgeCount = polygon.closed ? vertexCount : vertexCount - 1;
  const midpoints: { afterIndex: number; x: number; y: number }[] = [];
  if (showHandles && !locked) {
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
    <Group ref={setGroupRef} listening={!locked} opacity={layerOpacity} x={0} y={0}>
      {/* Verschiebbare Hauptform */}
      <Group
        listening={!locked}
        draggable={draggable && !locked}
        onClick={(e) => {
          e.cancelBubble = true;
          onSelect(e.evt.shiftKey || e.evt.ctrlKey);
        }}
        onTap={(e) => {
          e.cancelBubble = true;
          onSelect(false);
        }}
        onDragStart={(e) => {
          e.cancelBubble = true;
          if (!selected) onSelect(false);
          onDragBegin?.();
        }}
        onDragMove={(e) => {
          e.cancelBubble = true;
          onDragDeltaMove?.(Math.round(e.target.x()), Math.round(e.target.y()));
        }}
        onDragEnd={(e) => {
          e.cancelBubble = true;
          const dx = Math.round(e.target.x());
          const dy = Math.round(e.target.y());
          e.target.position({ x: 0, y: 0 });
          onMoveEnd(dx, dy);
        }}
      >
        {/* Füllung */}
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
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
        />

        {/* Diagonale Schraffur */}
        {polygon.closed && polygon.hatched && vertexCount >= 3 && (
          <Shape
            listening={false}
            perfectDrawEnabled={false}
            shadowForStrokeEnabled={false}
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

        {/* Klarer Umriss */}
        <Line
          points={pts}
          closed={polygon.closed}
          stroke={selected ? '#2563eb' : polygon.stroke}
          strokeWidth={strokeWidth}
          dash={dash}
          lineJoin="round"
          lineCap="round"
          hitStrokeWidth={Math.max(strokeWidth, 14 / scale)}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
        />

        {/* Optionale Beschriftung */}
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
      {showHandles &&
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
      {showHandles &&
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
