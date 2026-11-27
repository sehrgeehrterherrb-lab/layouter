import type { ShapePart } from '../types/layout';

export interface BoundsMm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

/**
 * Liefert die Eckpunkte eines Polygons in Template-Koordinaten (inkl. Offset & Rotation).
 */
export function getPolygonTransformedPoints(part: ShapePart): number[] {
  const pts = part.points ?? [];
  if (pts.length < 4) return [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    const px = part.x + pts[i];
    const py = part.y + pts[i + 1];
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  }

  if (!part.rotation) {
    const out: number[] = [];
    for (let i = 0; i < pts.length; i += 2) {
      out.push(part.x + pts[i], part.y + pts[i + 1]);
    }
    return out;
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rad = (part.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const dx = part.x + pts[i] - cx;
    const dy = part.y + pts[i + 1] - cy;
    out.push(cx + dx * cos - dy * sin, cy + dx * sin + dy * cos);
  }
  return out;
}

/**
 * Berechnet die Bounding-Box einer Liste von ShapeParts in mm (Rechteck, Kreis & Polygon).
 */
export function getPartsBounds(parts: ShapePart[]): BoundsMm {
  if (parts.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, centerX: 0, centerY: 0 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const part of parts) {
    if (part.kind === 'polygon' || part.kind === 'line') {
      const transformed = getPolygonTransformedPoints(part);
      for (let i = 0; i < transformed.length; i += 2) {
        minX = Math.min(minX, transformed[i]);
        maxX = Math.max(maxX, transformed[i]);
        minY = Math.min(minY, transformed[i + 1]);
        maxY = Math.max(maxY, transformed[i + 1]);
      }
      continue;
    }

    const cx = part.x + part.width / 2;
    const cy = part.y + part.height / 2;
    const rad = (part.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    if (part.kind === 'circle') {
      const rx = part.width / 2;
      const ry = part.height / 2;
      const halfW = Math.hypot(rx * cos, ry * sin);
      const halfH = Math.hypot(rx * sin, ry * cos);
      minX = Math.min(minX, cx - halfW);
      maxX = Math.max(maxX, cx + halfW);
      minY = Math.min(minY, cy - halfH);
      maxY = Math.max(maxY, cy + halfH);
    } else {
      const hw = part.width / 2;
      const hh = part.height / 2;
      const corners = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      for (const [dx, dy] of corners) {
        const px = cx + dx * cos - dy * sin;
        const py = cy + dx * sin + dy * cos;
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        minY = Math.min(minY, py);
        maxY = Math.max(maxY, py);
      }
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, centerX: 0, centerY: 0 };
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

/**
 * Zentriert alle Teilformen so, dass der Ursprung (0, 0) exakt in der
 * Mitte des physischen `body` liegt (Architektur-Entscheidung 2a.1).
 */
export function centerPartsOnBody(parts: ShapePart[]): ShapePart[] {
  const bodyParts = parts.filter((p) => p.role === 'body');
  const refBounds = getPartsBounds(bodyParts.length > 0 ? bodyParts : parts);

  return parts.map((p) => {
    if ((p.kind === 'polygon' || p.kind === 'line') && p.points) {
      const shiftedPoints: number[] = [];
      for (let i = 0; i < p.points.length; i += 2) {
        shiftedPoints.push(
          Math.round((p.x + p.points[i] - refBounds.centerX) * 10) / 10,
          Math.round((p.y + p.points[i + 1] - refBounds.centerY) * 10) / 10,
        );
      }
      return {
        ...p,
        x: 0,
        y: 0,
        points: shiftedPoints,
      };
    }

    return {
      ...p,
      x: Math.round((p.x - refBounds.centerX) * 10) / 10,
      y: Math.round((p.y - refBounds.centerY) * 10) / 10,
    };
  });
}

/**
 * Berechnet die äußeren Kanten (minX, maxX, minY, maxY) eines platzierten Items
 * in Weltkoordinaten (mm).
 */
export function getWorldBoundsForParts(
  parts: ShapePart[],
  itemX: number,
  itemY: number,
  itemRotationDeg: number,
): BoundsMm {
  const rad = (itemRotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const localBounds = getPartsBounds(parts);
  const corners = [
    [localBounds.minX, localBounds.minY],
    [localBounds.maxX, localBounds.minY],
    [localBounds.maxX, localBounds.maxY],
    [localBounds.minX, localBounds.maxY],
  ];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const [lx, ly] of corners) {
    const wx = itemX + lx * cos - ly * sin;
    const wy = itemY + lx * sin + ly * cos;
    minX = Math.min(minX, wx);
    maxX = Math.max(maxX, wx);
    minY = Math.min(minY, wy);
    maxY = Math.max(maxY, wy);
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}
