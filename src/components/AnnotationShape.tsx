import React from 'react';
import { Group, Rect, Text, Line, Circle } from 'react-konva';
import type { Annotation } from '../types/layout';

export function resolveFontFamilyCss(family: Annotation['fontFamily']): string {
  switch (family) {
    case 'serif':
      return 'Georgia, "Times New Roman", serif';
    case 'mono':
      return 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    default:
      return 'system-ui, -apple-system, "Segoe UI", sans-serif';
  }
}

/**
 * Schätzt die Box-Höhe in mm für mehrzeiligen Text bei gegebener Breite und Schriftgröße.
 */
export function estimateAnnotationBoxHeightMm(ann: Annotation): number {
  const padY = ann.backgroundColor || ann.borderColor ? ann.fontSizeMm * 0.45 : ann.fontSizeMm * 0.15;
  const padX = ann.backgroundColor || ann.borderColor ? ann.fontSizeMm * 0.55 : ann.fontSizeMm * 0.15;
  const innerW = Math.max(ann.fontSizeMm * 2, ann.width - padX * 2);
  const avgCharW = ann.fontSizeMm * (ann.fontFamily === 'mono' ? 0.62 : 0.54);
  const charsPerLine = Math.max(4, Math.floor(innerW / avgCharW));

  const paragraphs = (ann.text || ' ').split('\n');
  let totalLines = 0;
  for (const para of paragraphs) {
    totalLines += Math.max(1, Math.ceil(para.length / charsPerLine));
  }
  const lineH = ann.fontSizeMm * 1.28;
  const autoH = Math.max(ann.fontSizeMm * 1.6, totalLines * lineH + padY * 2);
  if (ann.height !== undefined && ann.height > 0) {
    return Math.max(ann.height, autoH);
  }
  return autoH;
}

interface AnnotationShapeProps {
  annotation: Annotation;
  scale: number;
  layerOpacity: number;
  selected: boolean;
  locked: boolean;
  draggable: boolean;
  onSelect: () => void;
  onDragEnd: (x: number, y: number) => void;
  onPointerDragStart?: () => void;
  onPointerDragMove?: (px: number, py: number) => void;
  onPointerDragEnd?: (px: number, py: number) => void;
}

export const AnnotationShape: React.FC<AnnotationShapeProps> = ({
  annotation: ann,
  scale,
  layerOpacity,
  selected,
  locked,
  draggable,
  onSelect,
  onDragEnd,
  onPointerDragStart,
  onPointerDragMove,
  onPointerDragEnd,
}) => {
  const boxH = estimateAnnotationBoxHeightMm(ann);
  const halfW = ann.width / 2;
  const halfH = boxH / 2;
  const hasBox = Boolean(ann.backgroundColor || (ann.borderColor && ann.borderWidth > 0));
  const padX = hasBox ? ann.fontSizeMm * 0.5 : 0;
  const padY = hasBox ? ann.fontSizeMm * 0.4 : 0;

  const fontStyle =
    ann.bold && ann.italic
      ? 'bold italic'
      : ann.bold
        ? 'bold'
        : ann.italic
          ? 'italic'
          : 'normal';

  const pointerX = ann.pointerX ?? ann.x - halfW * 0.8;
  const pointerY = ann.pointerY ?? ann.y + halfH + ann.fontSizeMm * 2;

  // Dreieckige Sprechblasen-Zunge von Box-Mitte zur Spitze (in Weltkoordinaten hinter der Box)
  const calloutTailPoints = (() => {
    if (ann.kind !== 'callout') return null;
    const dx = pointerX - ann.x;
    const dy = pointerY - ann.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return null;
    const nx = -dy / dist;
    const ny = dx / dist;
    const baseHalf = Math.min(halfW * 0.35, halfH * 0.65, ann.fontSizeMm * 0.85);
    return [
      ann.x + nx * baseHalf,
      ann.y + ny * baseHalf,
      pointerX,
      pointerY,
      ann.x - nx * baseHalf,
      ann.y - ny * baseHalf,
    ];
  })();

  const strokePx = ann.borderWidth > 0 ? (ann.borderWidth * 0.9) / scale : 0;

  return (
    <Group listening={!locked} opacity={layerOpacity}>
      {/* Sprechblasen-Zeiger (hinter der Textbox) */}
      {ann.kind === 'callout' && calloutTailPoints && (
        <Line
          points={calloutTailPoints}
          closed
          fill={ann.backgroundColor ?? '#ffffff'}
          stroke={ann.borderColor ?? '#334155'}
          strokeWidth={Math.max(1.2 / scale, strokePx)}
          lineJoin="round"
          listening={false}
        />
      )}

      {/* Haupt-Textbox (verschiebbar & drehbar) */}
      <Group
        x={ann.x}
        y={ann.y}
        rotation={ann.rotation}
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
          onSelect();
        }}
        onDragEnd={(e) => {
          e.cancelBubble = true;
          onDragEnd(Math.round(e.target.x()), Math.round(e.target.y()));
        }}
      >
        {/* Box / Hintergrund / Rahmen (oder transparenter Klickbereich bei reinem Text) */}
        <Rect
          x={-halfW}
          y={-halfH}
          width={ann.width}
          height={boxH}
          cornerRadius={hasBox ? Math.min(ann.fontSizeMm * 0.35, 160) : 0}
          fill={ann.backgroundColor ?? 'rgba(0,0,0,0)'}
          stroke={
            selected
              ? '#2563eb'
              : ann.borderColor && ann.borderWidth > 0
                ? ann.borderColor
                : undefined
          }
          strokeWidth={
            selected
              ? Math.max(1.8 / scale, strokePx)
              : strokePx
          }
          dash={selected && !hasBox ? [5 / scale, 4 / scale] : undefined}
        />

        <Text
          x={-halfW + padX}
          y={-halfH + padY}
          width={Math.max(50, ann.width - padX * 2)}
          height={Math.max(50, boxH - padY * 2)}
          text={ann.text || ' '}
          fontSize={ann.fontSizeMm}
          lineHeight={1.25}
          fontFamily={resolveFontFamilyCss(ann.fontFamily)}
          fontStyle={fontStyle}
          align={ann.align}
          verticalAlign={ann.verticalAlign ?? 'middle'}
          fill={ann.textColor}
          stroke={!ann.backgroundColor ? 'rgba(255,255,255,0.88)' : undefined}
          strokeWidth={!ann.backgroundColor ? Math.max(2 / scale, ann.fontSizeMm * 0.12) : 0}
          fillAfterStrokeEnabled={!ann.backgroundColor}
          listening={false}
        />
      </Group>

      {/* Ziehbarer gelber Ankerpunkt an der Sprechblasen-Spitze (wie in PowerPoint!) */}
      {ann.kind === 'callout' && selected && !locked && draggable && (
        <Circle
          x={pointerX}
          y={pointerY}
          radius={7 / scale}
          fill="#facc15"
          stroke="#854d0e"
          strokeWidth={2 / scale}
          draggable
          onMouseDown={(e) => {
            e.cancelBubble = true;
          }}
          onDragStart={(e) => {
            e.cancelBubble = true;
            onPointerDragStart?.();
          }}
          onDragMove={(e) => {
            e.cancelBubble = true;
            onPointerDragMove?.(Math.round(e.target.x()), Math.round(e.target.y()));
          }}
          onDragEnd={(e) => {
            e.cancelBubble = true;
            onPointerDragEnd?.(Math.round(e.target.x()), Math.round(e.target.y()));
          }}
        />
      )}
    </Group>
  );
};
