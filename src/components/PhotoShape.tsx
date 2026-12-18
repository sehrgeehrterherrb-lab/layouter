import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Group, Rect, Image as KonvaImage, Text, Line, Circle } from 'react-konva';
import type Konva from 'konva';
import type { PlanPhoto } from '../types/layout';

interface PhotoShapeProps {
  photo: PlanPhoto;
  dataUrl: string | undefined;
  scale: number;
  layerOpacity: number;
  selected: boolean;
  locked: boolean;
  draggable: boolean;
  allowSelectWhenLocked?: boolean;
  onSelect: () => void;
  onDragEnd: (x: number, y: number, pointerX?: number, pointerY?: number) => void;
  onResizeEnd: (width: number, height: number) => void;
  onRotateEnd: (rotation: number) => void;
  onPointerDragEnd?: (px: number, py: number) => void;
}

/**
 * Konva-Renderer für Referenzfotos / Detailbilder auf Ebenen:
 * - Unterstützt zerstörungsfreien Ausschnitt (`crop`), Drehung, Deckkraft, Rahmen, Bildunterschrift
 * - Optionaler Zeiger-Pfeil (`hasPointer`) mit ziehbarer Spitze auf dem Plan
 * - Proportionale Eck-Skalierungsgriffe & Drehgriff im ausgewählten Zustand (Zero-Render während Drag)
 */
export const PhotoShape: React.FC<PhotoShapeProps> = ({
  photo,
  dataUrl,
  scale,
  layerOpacity,
  selected,
  locked,
  draggable,
  allowSelectWhenLocked = false,
  onSelect,
  onDragEnd,
  onResizeEnd,
  onRotateEnd,
  onPointerDragEnd,
}) => {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const groupRef = useRef<Konva.Group>(null);
  const imgRef = useRef<Konva.Image>(null);
  const borderRef = useRef<Konva.Rect>(null);
  const captionBgRef = useRef<Konva.Rect>(null);
  const captionTextRef = useRef<Konva.Text>(null);
  const pointerLineRef = useRef<Konva.Line>(null);

  useEffect(() => {
    if (!dataUrl) {
      setImg(null);
      return;
    }
    let cancelled = false;
    const el = new window.Image();
    el.onload = () => {
      if (!cancelled) setImg(el);
    };
    el.onerror = () => {
      if (!cancelled) setImg(null);
    };
    el.src = dataUrl;
    return () => {
      cancelled = true;
    };
  }, [dataUrl]);

  const cropPx = useMemo(() => {
    if (!img || !photo.crop) return undefined;
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    return {
      x: Math.max(0, photo.crop.x * nw),
      y: Math.max(0, photo.crop.y * nh),
      width: Math.max(1, photo.crop.width * nw),
      height: Math.max(1, photo.crop.height * nh),
    };
  }, [img, photo.crop]);

  const halfW = photo.width / 2;
  const halfH = photo.height / 2;
  const caption = photo.caption?.trim() || '';
  const captionFontMm = Math.max(120, Math.min(260, photo.width * 0.065));
  const captionH = caption ? captionFontMm * 1.75 : 0;
  const effOpacity = (photo.opacity ?? 1) * layerOpacity;
  const strokeW = (photo.borderWidth ?? 2) > 0 ? ((photo.borderWidth ?? 2) * 0.9) / scale : 0;
  const pointerX = photo.pointerX ?? photo.x - halfW * 0.8;
  const pointerY = photo.pointerY ?? photo.y + halfH + Math.max(800, photo.height * 0.35);

  const canInteract = !locked || allowSelectWhenLocked;
  const showHandles = selected && !locked && draggable;
  const handleR = 5.5 / scale;
  const rotDist = 26 / scale;

  const corners = [
    { key: 'tl', sx: -1, sy: -1 },
    { key: 'tr', sx: 1, sy: -1 },
    { key: 'br', sx: 1, sy: 1 },
    { key: 'bl', sx: -1, sy: 1 },
  ] as const;

  return (
    <Group listening={canInteract} opacity={effOpacity}>
      {/* Optionaler Zeiger-Pfeil (hinter dem Foto) */}
      {photo.hasPointer && (
        <>
          <Line
            ref={pointerLineRef}
            points={[photo.x, photo.y, pointerX, pointerY]}
            stroke={photo.borderColor || '#334155'}
            strokeWidth={Math.max(1.8 / scale, strokeW)}
            lineCap="round"
            listening={false}
          />
          <Circle
            x={pointerX}
            y={pointerY}
            radius={Math.max(3.5 / scale, 35)}
            fill="#D40511"
            stroke="#ffffff"
            strokeWidth={1.5 / scale}
            listening={false}
          />
        </>
      )}

      {/* Hauptgruppe: Foto + Rahmen + optionale Bildunterschrift */}
      <Group
        ref={groupRef}
        x={photo.x}
        y={photo.y}
        rotation={photo.rotation}
        draggable={draggable && !locked}
        onMouseDown={(e) => {
          e.cancelBubble = true;
          onSelect();
        }}
        onClick={(e) => {
          e.cancelBubble = true;
          onSelect();
        }}
        onDragMove={(e) => {
          if (photo.hasPointer && pointerLineRef.current) {
            pointerLineRef.current.points([e.target.x(), e.target.y(), pointerX, pointerY]);
          }
        }}
        onDragEnd={(e) => {
          const nx = Math.round(e.target.x());
          const ny = Math.round(e.target.y());
          const dx = nx - photo.x;
          const dy = ny - photo.y;
          onDragEnd(
            nx,
            ny,
            photo.hasPointer ? Math.round(pointerX + dx) : undefined,
            photo.hasPointer ? Math.round(pointerY + dy) : undefined,
          );
        }}
      >
        {/* Weißer Hintergrund / Platzhalter während Laden */}
        <Rect
          x={-halfW}
          y={-halfH}
          width={photo.width}
          height={photo.height + captionH}
          fill="#ffffff"
          shadowColor="rgba(15, 23, 42, 0.22)"
          shadowBlur={8 / scale}
          shadowOffsetY={2 / scale}
        />

        {img ? (
          <KonvaImage
            ref={imgRef}
            image={img}
            x={-halfW}
            y={-halfH}
            width={photo.width}
            height={photo.height}
            crop={cropPx}
          />
        ) : (
          <Text
            x={-halfW}
            y={-halfH}
            width={photo.width}
            height={photo.height}
            text="Foto wird geladen…"
            fontSize={Math.max(120, 12 / scale)}
            fill="#64748b"
            align="center"
            verticalAlign="middle"
            listening={false}
          />
        )}

        {/* Optionale Bildunterschrift */}
        {caption && (
          <>
            <Rect
              ref={captionBgRef}
              x={-halfW}
              y={halfH}
              width={photo.width}
              height={captionH}
              fill="#f8fafc"
              listening={false}
            />
            <Text
              ref={captionTextRef}
              x={-halfW + captionFontMm * 0.4}
              y={halfH}
              width={Math.max(50, photo.width - captionFontMm * 0.8)}
              height={captionH}
              text={caption}
              fontSize={captionFontMm}
              fontStyle="bold"
              fontFamily="system-ui, -apple-system, sans-serif"
              fill="#1e293b"
              align="center"
              verticalAlign="middle"
              ellipsis
              wrap="none"
              listening={false}
            />
          </>
        )}

        {/* Rahmen */}
        {photo.borderColor && strokeW > 0 && (
          <Rect
            ref={borderRef}
            x={-halfW}
            y={-halfH}
            width={photo.width}
            height={photo.height + captionH}
            stroke={photo.borderColor}
            strokeWidth={strokeW}
            listening={false}
          />
        )}

        {/* Auswahlrahmen */}
        {selected && (
          <Rect
            x={-halfW - 4 / scale}
            y={-halfH - 4 / scale}
            width={photo.width + 8 / scale}
            height={photo.height + captionH + 8 / scale}
            stroke="#2563eb"
            strokeWidth={1.6 / scale}
            dash={[5 / scale, 3 / scale]}
            listening={false}
          />
        )}

        {/* Skalierungs- & Drehgriffe (nur wenn entsperrt & selektiert) */}
        {showHandles && (
          <>
            {/* Dreh-Stiel & Drehgriff oben */}
            <Line
              points={[0, -halfH - 4 / scale, 0, -halfH - rotDist]}
              stroke="#2563eb"
              strokeWidth={1.4 / scale}
              listening={false}
            />
            <Circle
              x={0}
              y={-halfH - rotDist}
              radius={handleR * 1.05}
              fill="#ffffff"
              stroke="#2563eb"
              strokeWidth={1.8 / scale}
              draggable
              onMouseDown={(e) => {
                e.cancelBubble = true;
              }}
              onDragMove={(e) => {
                e.cancelBubble = true;
                const stage = e.target.getStage();
                const group = groupRef.current;
                if (!stage || !group) return;
                const ptr = stage.getPointerPosition();
                if (!ptr) return;
                const worldX = (ptr.x - stage.x()) / stage.scaleX();
                const worldY = (ptr.y - stage.y()) / stage.scaleY();
                let deg = (Math.atan2(worldY - photo.y, worldX - photo.x) * 180) / Math.PI + 90;
                if (e.evt?.shiftKey) {
                  deg = Math.round(deg / 15) * 15;
                }
                group.rotation(deg);
                // Griff an lokaler Position festhalten
                e.target.position({ x: 0, y: -halfH - rotDist });
                group.getLayer()?.batchDraw();
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                const group = groupRef.current;
                e.target.position({ x: 0, y: -halfH - rotDist });
                if (group) {
                  onRotateEnd(Math.round(group.rotation()));
                }
              }}
            />

            {/* 4 Eck-Skalierungsgriffe (proportional) */}
            {corners.map((c) => {
              const hx = c.sx * halfW;
              const hy = c.sy * halfH;
              const aspect = photo.width / Math.max(1, photo.height);
              return (
                <Rect
                  key={c.key}
                  x={hx - handleR}
                  y={hy - handleR}
                  width={handleR * 2}
                  height={handleR * 2}
                  fill="#ffffff"
                  stroke="#2563eb"
                  strokeWidth={1.6 / scale}
                  draggable
                  onMouseDown={(e) => {
                    e.cancelBubble = true;
                  }}
                  onDragMove={(e) => {
                    e.cancelBubble = true;
                    const lx = e.target.x() + handleR;
                    const ly = e.target.y() + handleR;
                    const newW = Math.max(300, Math.abs(lx) * 2);
                    const newH = e.evt?.shiftKey
                      ? Math.max(200, Math.abs(ly) * 2)
                      : Math.max(200, newW / aspect);
                    if (imgRef.current) {
                      imgRef.current.position({ x: -newW / 2, y: -newH / 2 });
                      imgRef.current.size({ width: newW, height: newH });
                    }
                    if (borderRef.current) {
                      borderRef.current.position({ x: -newW / 2, y: -newH / 2 });
                      borderRef.current.size({ width: newW, height: newH + captionH });
                    }
                    e.target.getLayer()?.batchDraw();
                  }}
                  onDragEnd={(e) => {
                    e.cancelBubble = true;
                    const lx = e.target.x() + handleR;
                    const ly = e.target.y() + handleR;
                    const newW = Math.max(300, Math.round(Math.abs(lx) * 2));
                    const newH = e.evt?.shiftKey
                      ? Math.max(200, Math.round(Math.abs(ly) * 2))
                      : Math.max(200, Math.round(newW / aspect));
                    e.target.position({ x: hx - handleR, y: hy - handleR });
                    onResizeEnd(newW, newH);
                  }}
                />
              );
            })}
          </>
        )}
      </Group>

      {/* Ziehbarer Griff für Zeiger-Spitze (außerhalb der rotierten Gruppe in Weltkoordinaten) */}
      {photo.hasPointer && showHandles && (
        <Circle
          x={pointerX}
          y={pointerY}
          radius={6.5 / scale}
          fill="#FFCC00"
          stroke="#1e293b"
          strokeWidth={1.6 / scale}
          draggable
          onMouseDown={(e) => {
            e.cancelBubble = true;
          }}
          onDragMove={(e) => {
            e.cancelBubble = true;
            if (pointerLineRef.current) {
              pointerLineRef.current.points([photo.x, photo.y, e.target.x(), e.target.y()]);
              e.target.getLayer()?.batchDraw();
            }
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
