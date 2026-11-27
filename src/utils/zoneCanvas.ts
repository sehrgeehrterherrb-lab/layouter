import type { ZoneDef } from '../types/layout';
import { computePolygonsStats } from './zoneSmoothing';

export interface ZoneStats {
  cellCount: number;
  areaSqm: number;
  centroidXMm: number;
  centroidYMm: number;
}

export interface RenderedZoneCanvas {
  canvas: HTMLCanvasElement;
  originXMm: number;
  originYMm: number;
  widthMm: number;
  heightMm: number;
}

export function parseCellKey(key: string): [number, number] | null {
  const comma = key.indexOf(',');
  if (comma === -1) return null;
  const gx = Number(key.slice(0, comma));
  const gy = Number(key.slice(comma + 1));
  if (!Number.isInteger(gx) || !Number.isInteger(gy)) return null;
  return [gx, gy];
}

export function makeCellKey(gx: number, gy: number): string {
  return `${gx},${gy}`;
}

/**
 * Berechnet Fläche (m²) und Schwerpunkt (mm) einer einzelnen Zone
 * (nutzt bei geglätteten Zonen die exakten Vektor-Polygone, sonst das Raster).
 */
export function computeSingleZoneStats(zone: ZoneDef, cellSizeMm: number): ZoneStats {
  const cells = zone.cells ?? [];
  if (zone.smoothedPolygons && zone.smoothedPolygons.length > 0 && (zone.smoothLevel ?? 0) > 0) {
    const polyStats = computePolygonsStats(zone.smoothedPolygons);
    return {
      cellCount: cells.length,
      areaSqm: polyStats.areaSqm,
      centroidXMm: polyStats.centroidXMm,
      centroidYMm: polyStats.centroidYMm,
    };
  }

  let count = 0;
  let sumX = 0;
  let sumY = 0;
  for (const key of cells) {
    const parsed = parseCellKey(key);
    if (!parsed) continue;
    count += 1;
    sumX += (parsed[0] + 0.5) * cellSizeMm;
    sumY += (parsed[1] + 0.5) * cellSizeMm;
  }

  if (count === 0) {
    return { cellCount: 0, areaSqm: 0, centroidXMm: 0, centroidYMm: 0 };
  }

  const cellAreaSqm = (cellSizeMm / 1000) * (cellSizeMm / 1000);
  return {
    cellCount: count,
    areaSqm: count * cellAreaSqm,
    centroidXMm: sumX / count,
    centroidYMm: sumY / count,
  };
}

/**
 * Rendert eine einzelne ungeglättete Raster-Zone performant in ein Offscreen-Canvas
 * inkl. sauberer Außenkontur.
 */
export function renderRasterZoneToOffscreenCanvas(
  zone: ZoneDef,
  cellSizeMm: number,
): RenderedZoneCanvas | null {
  const cellList = zone.cells ?? [];
  if (cellList.length === 0) return null;

  const cellSet = new Set(cellList);
  const parsedCoords: [number, number][] = [];
  let minGx = Infinity;
  let minGy = Infinity;
  let maxGx = -Infinity;
  let maxGy = -Infinity;

  for (const key of cellSet) {
    const parsed = parseCellKey(key);
    if (!parsed) continue;
    const [gx, gy] = parsed;
    parsedCoords.push([gx, gy]);
    if (gx < minGx) minGx = gx;
    if (gy < minGy) minGy = gy;
    if (gx > maxGx) maxGx = gx;
    if (gy > maxGy) maxGy = gy;
  }

  if (parsedCoords.length === 0) return null;

  const gridW = maxGx - minGx + 1;
  const gridH = maxGy - minGy + 1;
  const maxDim = Math.max(gridW, gridH);
  const pxPerCell = maxDim > 512 ? 2 : maxDim > 256 ? 4 : 8;

  const canvas = document.createElement('canvas');
  canvas.width = gridW * pxPerCell;
  canvas.height = gridH * pxPerCell;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = zone.color;
  for (const [gx, gy] of parsedCoords) {
    ctx.fillRect((gx - minGx) * pxPerCell, (gy - minGy) * pxPerCell, pxPerCell, pxPerCell);
  }

  // Saubere Außenkontur an den Rändern
  if (pxPerCell >= 4) {
    const borderPx = Math.max(1, Math.round(pxPerCell * 0.24));
    ctx.globalAlpha = 0.9;
    for (const [gx, gy] of parsedCoords) {
      const px = (gx - minGx) * pxPerCell;
      const py = (gy - minGy) * pxPerCell;
      if (!cellSet.has(makeCellKey(gx, gy - 1))) ctx.fillRect(px, py, pxPerCell, borderPx);
      if (!cellSet.has(makeCellKey(gx, gy + 1))) ctx.fillRect(px, py + pxPerCell - borderPx, pxPerCell, borderPx);
      if (!cellSet.has(makeCellKey(gx - 1, gy))) ctx.fillRect(px, py, borderPx, pxPerCell);
      if (!cellSet.has(makeCellKey(gx + 1, gy))) ctx.fillRect(px + pxPerCell - borderPx, py, borderPx, pxPerCell);
    }
    ctx.globalAlpha = 1;
  }

  return {
    canvas,
    originXMm: minGx * cellSizeMm,
    originYMm: minGy * cellSizeMm,
    widthMm: gridW * cellSizeMm,
    heightMm: gridH * cellSizeMm,
  };
}

/**
 * Liefert alle Raster-Zellen innerhalb eines kreisförmigen Pinsels (Radius in Zellen)
 * entlang einer Linie zwischen zwei Punkten.
 */
export function getBrushCellsAlongSegment(
  x1Mm: number,
  y1Mm: number,
  x2Mm: number,
  y2Mm: number,
  cellSizeMm: number,
  brushRadiusCells: number,
): string[] {
  const dist = Math.hypot(x2Mm - x1Mm, y2Mm - y1Mm);
  const stepMm = Math.max(cellSizeMm * 0.35, 1);
  const steps = Math.max(1, Math.ceil(dist / stepMm));

  const r = Math.max(0.5, brushRadiusCells);
  const rInt = Math.ceil(r);
  const rSq = r * r;
  const result = new Set<string>();

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const xMm = x1Mm + (x2Mm - x1Mm) * t;
    const yMm = y1Mm + (y2Mm - y1Mm) * t;
    const centerGx = Math.floor(xMm / cellSizeMm);
    const centerGy = Math.floor(yMm / cellSizeMm);

    if (brushRadiusCells <= 1) {
      result.add(makeCellKey(centerGx, centerGy));
      continue;
    }

    for (let dy = -rInt; dy <= rInt; dy++) {
      for (let dx = -rInt; dx <= rInt; dx++) {
        if (dx * dx + dy * dy <= rSq) {
          result.add(makeCellKey(centerGx + dx, centerGy + dy));
        }
      }
    }
  }

  return Array.from(result);
}
