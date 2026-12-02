import React from 'react';
import { Group, Line, Circle, Text } from 'react-konva';
import { formatSmartMm } from '../utils/units';

interface DimensionLineShapeProps {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
  color?: string;
  layerOpacity?: number;
  scale: number;
  selected?: boolean;
  locked?: boolean;
  isPreview?: boolean;
  onSelect?: () => void;
  onEndpointDragStart?: () => void;
  onEndpointDragMove?: (which: 'start' | 'end', rawX: number, rawY: number, shiftKey: boolean) => { x: number; y: number };
  onEndpointDragEnd?: (which: 'start' | 'end', x: number, y: number) => void;
}

export const DimensionLineShape: React.FC<DimensionLineShapeProps> = ({
  x1,
  y1,
  x2,
  y2,
  label,
  color: customColor,
  layerOpacity = 1,
  scale,
  selected = false,
  locked = false,
  isPreview = false,
  onSelect,
  onEndpointDragStart,
  onEndpointDragMove,
  onEndpointDragEnd,
}) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenMm = Math.hypot(dx, dy);

  const baseColor = customColor || '#0369a1';
  const color = baseColor;
  const strokeW = (selected ? 2.4 : 1.6) / scale;

  // Einheitsvektoren entlang & senkrecht zur Maßlinie
  const ux = lenMm > 0.001 ? dx / lenMm : 1;
  const uy = lenMm > 0.001 ? dy / lenMm : 0;
  const nx = -uy;
  const ny = ux;

  // Senkrechte Endstriche + architektonische 45°-Schrägstriche
  const tickHalf = 7 / scale;
  const slashHalf = 4.5 / scale;
  // 45° gedrehter Vektor: (ux + nx)/sqrt(2)
  const sx = (ux + nx) * 0.7071 * slashHalf;
  const sy = (uy + ny) * 0.7071 * slashHalf;

  // Lesbarer Textwinkel (immer aufrecht zwischen -90° und +90°)
  let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  let flipNormal = 1;
  if (angleDeg > 90 || angleDeg <= -90) {
    angleDeg += 180;
    flipNormal = -1;
  }

  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const textOffset = 11 / scale;
  const textX = midX - nx * flipNormal * textOffset;
  const textY = midY - ny * flipNormal * textOffset;

  const lengthText = formatSmartMm(lenMm);
  const fullText = label ? `${label}: ${lengthText}` : lengthText;
  const fontSize = 12.5 / scale;
  const textW = Math.max(fullText.length * 8.5, 90) / scale;

  return (
    <Group listening={!isPreview && !locked} opacity={layerOpacity}>
      {/* Hauptlinie */}
      <Line
        points={[x1, y1, x2, y2]}
        stroke={color}
        strokeWidth={strokeW}
        hitStrokeWidth={14 / scale}
        dash={isPreview ? [6 / scale, 4 / scale] : undefined}
        onClick={(e) => {
          if (isPreview) return;
          e.cancelBubble = true;
          onSelect?.();
        }}
        onTap={(e) => {
          if (isPreview) return;
          e.cancelBubble = true;
          onSelect?.();
        }}
      />

      {/* End-Ticks Start */}
      <Line
        points={[
          x1 - nx * tickHalf,
          y1 - ny * tickHalf,
          x1 + nx * tickHalf,
          y1 + ny * tickHalf,
        ]}
        stroke={color}
        strokeWidth={strokeW}
        listening={false}
      />
      <Line
        points={[x1 - sx, y1 - sy, x1 + sx, y1 + sy]}
        stroke={color}
        strokeWidth={(selected ? 2.4 : 1.8) / scale}
        listening={false}
      />

      {/* End-Ticks Ende */}
      <Line
        points={[
          x2 - nx * tickHalf,
          y2 - ny * tickHalf,
          x2 + nx * tickHalf,
          y2 + ny * tickHalf,
        ]}
        stroke={color}
        strokeWidth={strokeW}
        listening={false}
      />
      <Line
        points={[x2 - sx, y2 - sy, x2 + sx, y2 + sy]}
        stroke={color}
        strokeWidth={(selected ? 2.4 : 1.8) / scale}
        listening={false}
      />

      {/* Beschriftung (reiner Text mit feinem weißem Halo, immer aufrecht lesbar) */}
      {lenMm >= 10 && (
        <Group
          x={textX}
          y={textY}
          rotation={angleDeg}
          onClick={(e) => {
            if (isPreview) return;
            e.cancelBubble = true;
            onSelect?.();
          }}
        >
          <Text
            x={-textW / 2}
            y={-fontSize / 2}
            width={textW}
            align="center"
            text={fullText}
            fontSize={fontSize}
            fontStyle="bold"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fill={baseColor}
            stroke="#ffffff"
            strokeWidth={3.5 / scale}
            fillAfterStrokeEnabled={true}
          />
        </Group>
      )}

      {/* Verschiebbare Endpunkte wenn ausgewählt */}
      {selected && !locked && !isPreview && (
        <>
          <Circle
            x={x1}
            y={y1}
            radius={6 / scale}
            fill="#ffffff"
            stroke="#2563eb"
            strokeWidth={2 / scale}
            draggable
            onMouseDown={(e) => {
              e.cancelBubble = true;
            }}
            onDragStart={(e) => {
              e.cancelBubble = true;
              onEndpointDragStart?.();
            }}
            onDragMove={(e) => {
              e.cancelBubble = true;
              if (onEndpointDragMove) {
                const snapped = onEndpointDragMove(
                  'start',
                  e.target.x(),
                  e.target.y(),
                  e.evt.shiftKey,
                );
                e.target.position(snapped);
              }
            }}
            onDragEnd={(e) => {
              e.cancelBubble = true;
              onEndpointDragEnd?.('start', Math.round(e.target.x()), Math.round(e.target.y()));
            }}
          />
          <Circle
            x={x2}
            y={y2}
            radius={6 / scale}
            fill="#ffffff"
            stroke="#2563eb"
            strokeWidth={2 / scale}
            draggable
            onMouseDown={(e) => {
              e.cancelBubble = true;
            }}
            onDragStart={(e) => {
              e.cancelBubble = true;
              onEndpointDragStart?.();
            }}
            onDragMove={(e) => {
              e.cancelBubble = true;
              if (onEndpointDragMove) {
                const snapped = onEndpointDragMove(
                  'end',
                  e.target.x(),
                  e.target.y(),
                  e.evt.shiftKey,
                );
                e.target.position(snapped);
              }
            }}
            onDragEnd={(e) => {
              e.cancelBubble = true;
              onEndpointDragEnd?.('end', Math.round(e.target.x()), Math.round(e.target.y()));
            }}
          />
        </>
      )}
    </Group>
  );
};
