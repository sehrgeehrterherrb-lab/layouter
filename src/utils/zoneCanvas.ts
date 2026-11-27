import type { ZoneDef } from '../types/layout';

export interface ZoneStats {
  cellCount: number;
  areaSqm: number;
  centroidXMm: number;
  centroidYMm: number;
}

export interface RenderedZonesCanvas {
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
 * Berechnet pro Zone Zellanzahl, Fläche in m² und Schwerpunkt in mm.
 */
export function computeZoneStats(
  cells: Record<string, string>,
  cellSizeMm: number,
): Map<string, ZoneStats> {
  const accum = new Map<string, { count: number; sumX: number; sumY: number }>();

  for (const [key, zoneId] of Object.entries(cells)) {
    const parsed = parseCellKey(key);
    if (!parsed) continue;
    const [gx, gy] = parsed;
    let entry = accum.get(zoneId);
    if (!entry) {
      entry = { count: 0, sumX: 0, sumY: 0 };
      accum.set(zoneId, entry);
    }
    entry.count += 1;
    entry.sumX += (gx + 0.5) * cellSizeMm;
    entry.sumY += (gy + 0.5) * cellSizeMm;
  }

  const cellAreaSqm = (cellSizeMm / 1000) * (cellSizeMm / 1000);
  const result = new Map<string, ZoneStats>();
  for (const [zoneId, data] of accum.entries()) {
    result.set(zoneId, {
      cellCount: data.count,
      areaSqm: data.count * cellAreaSqm,
      centroidXMm: data.sumX / data.count,
      centroidYMm: data.sumY / data.count,
    });
  }
  return result;
}

/**
 * Rendert alle sichtbaren Zonen-Zellen extrem performant in ein einzelnes
 * Offscreen-Canvas (Architektur-Entscheidung 2a.4 für große Hallen mit mehreren 100 m²).
 * Zeichnet zusätzlich eine saubere Außenkontur an den Rändern jeder Zone.
 */
export function renderZonesToOffscreenCanvas(
  cells: Record<string, string>,
  definitions: ZoneDef[],
  cellSizeMm: number,
): RenderedZonesCanvas | null {
  const visibleZoneMap = new Map<string, ZoneDef>();
  for (const def of definitions) {
    if (def.visible !== false) {
      visibleZoneMap.set(def.id, def);
    }
  }

  const activeEntries: { gx: number; gy: number; zoneId: string; color: string }[] = [];
  let minGx = Infinity;
  let minGy = Infinity;
  let maxGx = -Infinity;
  let maxGy = -Infinity;

  for (const [key, zoneId] of Object.entries(cells)) {
    const def = visibleZoneMap.get(zoneId);
    if (!def) continue;
    const parsed = parseCellKey(key);
    if (!parsed) continue;
    const [gx, gy] = parsed;
    activeEntries.push({ gx, gy, zoneId, color: def.color });
    if (gx < minGx) minGx = gx;
    if (gy < minGy) minGy = gy;
    if (gx > maxGx) maxGx = gx;
    if (gy > maxGy) maxGy = gy;
  }

  if (activeEntries.length === 0) return null;

  const gridW = maxGx - minGx + 1;
  const gridH = maxGy - minGy + 1;

  // Pixel pro Zelle so wählen, dass das Offscreen-Canvas scharf bleibt,
  // aber bei sehr großen Hallen nicht über 2048 px explodiert
  const maxDim = Math.max(gridW, gridH);
  const pxPerCell = maxDim > 512 ? 2 : maxDim > 256 ? 4 : 8;

  const canvas = document.createElement('canvas');
  canvas.width = gridW * pxPerCell;
  canvas.height = gridH * pxPerCell;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 1. Flächen füllen
  for (const entry of activeEntries) {
    const px = (entry.gx - minGx) * pxPerCell;
    const py = (entry.gy - minGy) * pxPerCell;
    ctx.fillStyle = entry.color;
    ctx.fillRect(px, py, pxPerCell, pxPerCell);
  }

  // 2. Saubere Außenkonturen pro Zone zeichnen (Cities: Skylines-Look)
  if (pxPerCell >= 4) {
    const borderPx = Math.max(1, Math.round(pxPerCell * 0.22));
    ctx.globalAlpha = 0.85;
    for (const entry of activeEntries) {
      const px = (entry.gx - minGx) * pxPerCell;
      const py = (entry.gy - minGy) * pxPerCell;
      ctx.fillStyle = entry.color;

      if (cells[makeCellKey(entry.gx, entry.gy - 1)] !== entry.zoneId) {
        ctx.fillRect(px, py, pxPerCell, borderPx);
      }
      if (cells[makeCellKey(entry.gx, entry.gy + 1)] !== entry.zoneId) {
        ctx.fillRect(px, py + pxPerCell - borderPx, pxPerCell, borderPx);
      }
      if (cells[makeCellKey(entry.gx - 1, entry.gy)] !== entry.zoneId) {
        ctx.fillRect(px, py, borderPx, pxPerCell);
      }
      if (cells[makeCellKey(entry.gx + 1, entry.gy)] !== entry.zoneId) {
        ctx.fillRect(px + pxPerCell - borderPx, py, borderPx, pxPerCell);
      }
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
 * entlang einer Linie zwischen zwei Punkten (damit schnelles Ziehen keine Lücken lässt).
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
