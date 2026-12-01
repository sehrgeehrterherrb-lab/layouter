import type { EquipmentTemplate, FreePolygon, PlacedItem } from '../types/layout';
import {
  getItemEffectiveParts,
  getPolygonTransformedPoints,
} from './geometry';

export interface RulerSegment {
  ownerId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface RulerPolygonLoop {
  points: [number, number][];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface RulerEntity {
  id: string;
  kind: 'item' | 'poly';
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
  loops: RulerPolygonLoop[];
}

export interface RulerScene {
  segments: RulerSegment[];
  /** Platzierte Items für Hover-Erkennung (Abstände rund um ein Objekt) */
  itemEntities: RulerEntity[];
}

export interface RulerGapLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  distanceMm: number;
  orientation: 'h' | 'v';
  /** true = zwischen zwei echten Kanten (lichte Weite), false = nur eine Kante bis Cursor */
  bothBounded: boolean;
}

export interface RulerAutoResult {
  mode: 'space' | 'object';
  cursorX: number;
  cursorY: number;
  hoveredBox?: { minX: number; minY: number; maxX: number; maxY: number };
  lines: RulerGapLine[];
}

export type RulerFloorPlanMode = 'off' | 'normal' | 'strong';

/**
 * Graustufen-Kantenkarte des importierten Grundriss-Bildes (PNG/JPG/PDF/SVG)
 * für echtes PowerToys-Pixel-Raycasting gegen gezeichnete Wände ohne Nachzeichnen.
 */
export interface FloorPlanEdgeMap {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  /** Reale Millimeter pro Pixel dieser Kantenkarte */
  mmPerPx: number;
  /** Graustufenwerte 0 (schwarz) .. 255 (weiß), bei Transparenz auf Weiß geblendet */
  luma: Uint8Array;
}

export interface RulerFloorPlanOptions {
  edgeMap: FloorPlanEdgeMap | null;
  mode: RulerFloorPlanMode;
}

const MAX_EDGE_MAP_DIM = 2048;

/**
 * Erzeugt einmalig eine kompakte 1-Byte-Graustufenkarte aus einem geladenen Grundrissbild.
 * Transparente PNG/SVG-Bereiche werden vorher auf Weiß geblendet, damit leerer Raum nicht schwarz erscheint.
 */
export function buildFloorPlanEdgeMap(
  img: HTMLImageElement | HTMLCanvasElement,
  offsetX: number,
  offsetY: number,
  pxPerMm: number,
  maxDim = MAX_EDGE_MAP_DIM,
): FloorPlanEdgeMap | null {
  if (!pxPerMm || pxPerMm <= 0) return null;
  const natW = 'naturalWidth' in img ? img.naturalWidth || img.width : img.width;
  const natH = 'naturalHeight' in img ? img.naturalHeight || img.height : img.height;
  if (natW <= 0 || natH <= 0) return null;

  const scaleFactor = Math.min(1, maxDim / Math.max(natW, natH));
  const width = Math.max(1, Math.round(natW * scaleFactor));
  const height = Math.max(1, Math.round(natH * scaleFactor));
  const mmPerPx = 1 / (pxPerMm * scaleFactor);

  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const data = ctx.getImageData(0, 0, width, height).data;
    const luma = new Uint8Array(width * height);
    for (let i = 0, p = 0; p < luma.length; i += 4, p++) {
      luma[p] = (77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2]) >> 8;
    }

    return { width, height, offsetX, offsetY, mmPerPx, luma };
  } catch {
    return null;
  }
}

/**
 * Schießt einen einzelnen Pixel-Strahl entlang (dxStep, dyStep) durch die Grundriss-Kantenkarte.
 * Gibt die getroffene Welt-Koordinate (X bei horizontal, Y bei vertikal) in mm zurück oder null.
 */
export function castFloorPlanPixelRay(
  edgeMap: FloorPlanEdgeMap,
  startXMm: number,
  startYMm: number,
  dxStep: -1 | 0 | 1,
  dyStep: -1 | 0 | 1,
  mode: Exclude<RulerFloorPlanMode, 'off'>,
): number | null {
  const { width, height, offsetX, offsetY, mmPerPx, luma } = edgeMap;
  const sx = Math.round((startXMm - offsetX) / mmPerPx);
  const sy = Math.round((startYMm - offsetY) / mmPerPx);
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return null;

  // Lokale Hintergrund-Helligkeit um den Startpunkt (3×3-Mittelwert)
  let sum = 0;
  let cnt = 0;
  for (let oy = -1; oy <= 1; oy++) {
    const ny = sy + oy;
    if (ny < 0 || ny >= height) continue;
    for (let ox = -1; ox <= 1; ox++) {
      const nx = sx + ox;
      if (nx < 0 || nx >= width) continue;
      sum += luma[ny * width + nx];
      cnt++;
    }
  }
  const startLuma = cnt > 0 ? sum / cnt : 255;
  // Liegt der Startpunkt selbst auf einer dunklen Linie, keinen 0-mm-Fehltreffer melden
  if (startLuma < 125) return null;

  const isStrong = mode === 'strong';
  const maxLuma = isStrong ? 130 : 185;
  const minContrast = isStrong ? 65 : 35;
  const minRun = isStrong ? 3 : 2;
  const perpDx = dyStep !== 0 ? 1 : 0;
  const perpDy = dxStep !== 0 ? 1 : 0;

  const isWallPx = (x: number, y: number): boolean => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    const v = luma[y * width + x];
    return v < maxLuma && startLuma - v >= minContrast;
  };

  let x = sx + dxStep;
  let y = sy + dyStep;
  let run = 0;
  let runStartX = x;
  let runStartY = y;

  while (x >= 0 && x < width && y >= 0 && y < height) {
    const v = luma[y * width + x];
    if (v < maxLuma && startLuma - v >= minContrast) {
      if (run === 0) {
        runStartX = x;
        runStartY = y;
      }
      run++;

      // Modus 'normal': 2 zusammenhängende dunkle Pixel ODER scharfe 1px-CAD-Linie mit Quer-Nachbar
      if (!isStrong) {
        if (run >= minRun) {
          return dxStep !== 0
            ? offsetX + runStartX * mmPerPx
            : offsetY + runStartY * mmPerPx;
        }
        if (v < 95) {
          const hasPerpNeighbor =
            isWallPx(x - perpDx, y - perpDy) || isWallPx(x + perpDx, y + perpDy);
          if (hasPerpNeighbor) {
            return dxStep !== 0 ? offsetX + x * mmPerPx : offsetY + y * mmPerPx;
          }
        }
      } else if (run >= minRun) {
        // Modus 'strong': dicke Linie (>= 3 px) UND senkrechte Kontinuität (>= 3 von 5 Quer-Pixeln dunkel)
        let perpHits = 0;
        for (let k = -2; k <= 2; k++) {
          if (isWallPx(runStartX + perpDx * k, runStartY + perpDy * k)) {
            perpHits++;
          }
        }
        if (perpHits >= 3) {
          return dxStep !== 0
            ? offsetX + runStartX * mmPerPx
            : offsetY + runStartY * mmPerPx;
        }
      }
    } else {
      run = 0;
    }
    x += dxStep;
    y += dyStep;
  }

  return null;
}

const CIRCLE_STEPS = 24;

function makeSegment(ownerId: string, x1: number, y1: number, x2: number, y2: number): RulerSegment {
  return {
    ownerId,
    x1,
    y1,
    x2,
    y2,
    minX: Math.min(x1, x2),
    maxX: Math.max(x1, x2),
    minY: Math.min(y1, y2),
    maxY: Math.max(y1, y2),
  };
}

function makeLoop(pts: [number, number][]): RulerPolygonLoop {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { points: pts, minX, maxX, minY, maxY };
}

function addLoopSegments(ownerId: string, pts: [number, number][], closed: boolean, out: RulerSegment[]) {
  if (pts.length < 2) return;
  const count = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) continue;
    out.push(makeSegment(ownerId, a[0], a[1], b[0], b[1]));
  }
}

function pointInPolygon(px: number, py: number, loop: RulerPolygonLoop): boolean {
  if (px < loop.minX || px > loop.maxX || py < loop.minY || py > loop.maxY) return false;
  const pts = loop.points;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Erstellt einen flachen Vektor-Kanten-Index aus allen sichtbaren Betriebsmitteln
 * und freien Formen (Wände, Türen, Säulen, Räume, Polygone, Rechtecke, Kreise).
 */
export function buildRulerScene(
  visibleItems: PlacedItem[],
  visiblePolygons: FreePolygon[],
  resolveTemplate: (templateId: string) => EquipmentTemplate | undefined,
  showClearance: boolean,
): RulerScene {
  const segments: RulerSegment[] = [];
  const itemEntities: RulerEntity[] = [];

  for (const item of visibleItems) {
    const tpl = resolveTemplate(item.templateId);
    if (!tpl) continue;
    const effParts = getItemEffectiveParts(tpl, item);
    const activeParts = showClearance
      ? effParts
      : effParts.filter((p) => p.role === 'body');
    const partsToUse = activeParts.length > 0 ? activeParts : effParts;

    const rad = (item.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const toWorld = (lx: number, ly: number): [number, number] => [
      item.x + lx * cos - ly * sin,
      item.y + lx * sin + ly * cos,
    ];

    const loops: RulerPolygonLoop[] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const part of partsToUse) {
      let worldPts: [number, number][] = [];
      let closed = true;

      if ((part.kind === 'polygon' || part.kind === 'line') && part.points && part.points.length >= 4) {
        const tPts = getPolygonTransformedPoints(part);
        for (let i = 0; i < tPts.length; i += 2) {
          worldPts.push(toWorld(tPts[i], tPts[i + 1]));
        }
        closed = part.kind === 'polygon';
      } else if (part.kind === 'circle') {
        const pcx = part.x + part.width / 2;
        const pcy = part.y + part.height / 2;
        const rx = part.width / 2;
        const ry = part.height / 2;
        const pRad = (part.rotation * Math.PI) / 180;
        const pCos = Math.cos(pRad);
        const pSin = Math.sin(pRad);
        for (let i = 0; i < CIRCLE_STEPS; i++) {
          const theta = (i / CIRCLE_STEPS) * Math.PI * 2;
          const ex = Math.cos(theta) * rx;
          const ey = Math.sin(theta) * ry;
          const lx = pcx + ex * pCos - ey * pSin;
          const ly = pcy + ex * pSin + ey * pCos;
          worldPts.push(toWorld(lx, ly));
        }
      } else {
        const pcx = part.x + part.width / 2;
        const pcy = part.y + part.height / 2;
        const hw = part.width / 2;
        const hh = part.height / 2;
        const pRad = (part.rotation * Math.PI) / 180;
        const pCos = Math.cos(pRad);
        const pSin = Math.sin(pRad);
        const corners: [number, number][] = [
          [-hw, -hh],
          [hw, -hh],
          [hw, hh],
          [-hw, hh],
        ];
        worldPts = corners.map(([cx, cy]) =>
          toWorld(pcx + cx * pCos - cy * pSin, pcy + cx * pSin + cy * pCos),
        );
      }

      if (worldPts.length < 2) continue;
      addLoopSegments(item.id, worldPts, closed, segments);

      if (closed && worldPts.length >= 3) {
        const loop = makeLoop(worldPts);
        loops.push(loop);
        if (loop.minX < minX) minX = loop.minX;
        if (loop.maxX > maxX) maxX = loop.maxX;
        if (loop.minY < minY) minY = loop.minY;
        if (loop.maxY > maxY) maxY = loop.maxY;
      } else {
        for (const [wx, wy] of worldPts) {
          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
        }
      }
    }

    if (Number.isFinite(minX) && loops.length > 0) {
      itemEntities.push({
        id: item.id,
        kind: 'item',
        minX,
        maxX,
        minY,
        maxY,
        area: Math.max(1, (maxX - minX) * (maxY - minY)),
        loops,
      });
    }
  }

  // Alle freien Formen (Räume, Wände, Fluchtwege, Rechtecke, Kreise, Polygone) als Kanten aufnehmen
  for (const poly of visiblePolygons) {
    const kind = poly.kind ?? 'polygon';
    let worldPts: [number, number][] = [];
    let closed = true;

    if (kind === 'rect' || kind === 'circle') {
      const cx = poly.x ?? 0;
      const cy = poly.y ?? 0;
      const hw = Math.max(25, (poly.width ?? 1000) / 2);
      const hh = Math.max(25, (poly.height ?? 1000) / 2);
      const rad = ((poly.rotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      if (kind === 'circle') {
        for (let i = 0; i < CIRCLE_STEPS; i++) {
          const theta = (i / CIRCLE_STEPS) * Math.PI * 2;
          const ex = Math.cos(theta) * hw;
          const ey = Math.sin(theta) * hh;
          worldPts.push([cx + ex * cos - ey * sin, cy + ex * sin + ey * cos]);
        }
      } else {
        const corners: [number, number][] = [
          [-hw, -hh],
          [hw, -hh],
          [hw, hh],
          [-hw, hh],
        ];
        worldPts = corners.map(([lx, ly]) => [
          cx + lx * cos - ly * sin,
          cy + lx * sin + ly * cos,
        ]);
      }
    } else {
      const pts = poly.points;
      for (let i = 0; i < pts.length; i += 2) {
        worldPts.push([pts[i], pts[i + 1]]);
      }
      closed = poly.closed;
    }

    addLoopSegments(poly.id, worldPts, closed, segments);
  }

  return { segments, itemEntities };
}

/**
 * Findet das kleinste/oberste platzierte Objekt unter dem Cursor.
 */
function findHoveredItem(scene: RulerScene, px: number, py: number): RulerEntity | null {
  let best: RulerEntity | null = null;
  for (let i = scene.itemEntities.length - 1; i >= 0; i--) {
    const ent = scene.itemEntities[i];
    if (px < ent.minX || px > ent.maxX || py < ent.minY || py > ent.maxY) continue;
    if (ent.loops.some((l) => pointInPolygon(px, py, l))) {
      if (!best || ent.area < best.area) {
        best = ent;
      }
    }
  }
  return best;
}

/**
 * Schneidet ein Segment auf das Y-Intervall [minY, maxY] zu (für horizontale Objekt-Abstände).
 */
function clipSegmentToYBand(
  s: RulerSegment,
  minY: number,
  maxY: number,
): [number, number, number, number] | null {
  if (s.maxY < minY || s.minY > maxY) return null;
  let x1 = s.x1;
  let y1 = s.y1;
  let x2 = s.x2;
  let y2 = s.y2;
  const dy = y2 - y1;
  if (Math.abs(dy) < 1e-6) {
    return y1 >= minY && y1 <= maxY ? [x1, y1, x2, y2] : null;
  }
  if (y1 < minY) {
    const t = (minY - y1) / dy;
    x1 = x1 + t * (x2 - x1);
    y1 = minY;
  } else if (y1 > maxY) {
    const t = (maxY - y1) / dy;
    x1 = x1 + t * (x2 - x1);
    y1 = maxY;
  }
  if (y2 < minY) {
    const t = (minY - y2) / (y1 - y2);
    x2 = x2 + t * (x1 - x2);
    y2 = minY;
  } else if (y2 > maxY) {
    const t = (maxY - y2) / (y1 - y2);
    x2 = x2 + t * (x1 - x2);
    y2 = maxY;
  }
  return [x1, y1, x2, y2];
}

/**
 * Schneidet ein Segment auf das X-Intervall [minX, maxX] zu (für vertikale Objekt-Abstände).
 */
function clipSegmentToXBand(
  s: RulerSegment,
  minX: number,
  maxX: number,
): [number, number, number, number] | null {
  if (s.maxX < minX || s.minX > maxX) return null;
  let x1 = s.x1;
  let y1 = s.y1;
  let x2 = s.x2;
  let y2 = s.y2;
  const dx = x2 - x1;
  if (Math.abs(dx) < 1e-6) {
    return x1 >= minX && x1 <= maxX ? [x1, y1, x2, y2] : null;
  }
  if (x1 < minX) {
    const t = (minX - x1) / dx;
    y1 = y1 + t * (y2 - y1);
    x1 = minX;
  } else if (x1 > maxX) {
    const t = (maxX - x1) / dx;
    y1 = y1 + t * (y2 - y1);
    x1 = maxX;
  }
  if (x2 < minX) {
    const t = (minX - x2) / (x1 - x2);
    y2 = y2 + t * (y1 - y2);
    x2 = minX;
  } else if (x2 > maxX) {
    const t = (maxX - x2) / (x1 - x2);
    y2 = y2 + t * (y1 - y2);
    x2 = maxX;
  }
  return [x1, y1, x2, y2];
}

/**
 * Berechnet für die aktuelle Mausposition (px, py) die PowerToys-Abstandslinien:
 * - Über einem Objekt: 4 kürzeste Abstände zu Nachbarelementen/Wänden (L/R/O/U).
 * - Im freien Raum (Gang/Raum): 4-Wege-Raycasting für lichte Breite (↔) und lichte Höhe (↕).
 * Optional kombiniert als Hybrid-Engine mit Pixel-Kantenerkennung auf dem Grundrissbild.
 */
export function computeAutoRuler(
  scene: RulerScene,
  px: number,
  py: number,
  floorPlan?: RulerFloorPlanOptions,
): RulerAutoResult {
  const fpMap =
    floorPlan && floorPlan.mode !== 'off' && floorPlan.edgeMap ? floorPlan.edgeMap : null;
  const fpMode: Exclude<RulerFloorPlanMode, 'off'> =
    floorPlan && floorPlan.mode !== 'off' ? floorPlan.mode : 'normal';

  const hovered = findHoveredItem(scene, px, py);

  // --- Modus A: Objekt-Abstand zu Nachbarelementen in alle 4 Richtungen ---
  if (hovered) {
    const lines: RulerGapLine[] = [];
    const eps = 2;
    const bandPad = Math.min(5, Math.max(0, (hovered.maxY - hovered.minY) * 0.05));
    const bandPadX = Math.min(5, Math.max(0, (hovered.maxX - hovered.minX) * 0.05));

    let bestLeftDist = Infinity;
    let bestLeftHit: { x: number; y: number } | null = null;
    let bestRightDist = Infinity;
    let bestRightHit: { x: number; y: number } | null = null;
    let bestTopDist = Infinity;
    let bestTopHit: { x: number; y: number } | null = null;
    let bestBottomDist = Infinity;
    let bestBottomHit: { x: number; y: number } | null = null;

    for (const s of scene.segments) {
      if (s.ownerId === hovered.id) continue;

      // Links / Rechts (im Y-Band des Objekts)
      const cy = clipSegmentToYBand(s, hovered.minY + bandPad, hovered.maxY - bandPad);
      if (cy) {
        const [cx1, cy1, cx2, cy2] = cy;
        const segMaxX = Math.max(cx1, cx2);
        const segMinX = Math.min(cx1, cx2);

        if (segMaxX <= hovered.minX + eps) {
          const dist = hovered.minX - segMaxX;
          if (dist >= eps && dist < bestLeftDist) {
            bestLeftDist = dist;
            const y = Math.abs(cx1 - cx2) < 1 ? (cy1 + cy2) / 2 : cx1 > cx2 ? cy1 : cy2;
            bestLeftHit = { x: segMaxX, y };
          }
        }
        if (segMinX >= hovered.maxX - eps) {
          const dist = segMinX - hovered.maxX;
          if (dist >= eps && dist < bestRightDist) {
            bestRightDist = dist;
            const y = Math.abs(cx1 - cx2) < 1 ? (cy1 + cy2) / 2 : cx1 < cx2 ? cy1 : cy2;
            bestRightHit = { x: segMinX, y };
          }
        }
      }

      // Oben / Unten (im X-Band des Objekts)
      const cx = clipSegmentToXBand(s, hovered.minX + bandPadX, hovered.maxX - bandPadX);
      if (cx) {
        const [cx1, cy1, cx2, cy2] = cx;
        const segMaxY = Math.max(cy1, cy2);
        const segMinY = Math.min(cy1, cy2);

        if (segMaxY <= hovered.minY + eps) {
          const dist = hovered.minY - segMaxY;
          if (dist >= eps && dist < bestTopDist) {
            bestTopDist = dist;
            const x = Math.abs(cy1 - cy2) < 1 ? (cx1 + cx2) / 2 : cy1 > cy2 ? cx1 : cx2;
            bestTopHit = { x, y: segMaxY };
          }
        }
        if (segMinY >= hovered.maxY - eps) {
          const dist = segMinY - hovered.maxY;
          if (dist >= eps && dist < bestBottomDist) {
            bestBottomDist = dist;
            const x = Math.abs(cy1 - cy2) < 1 ? (cx1 + cx2) / 2 : cy1 < cy2 ? cx1 : cx2;
            bestBottomHit = { x, y: segMinY };
          }
        }
      }
    }

    // Hybrid: Zusätzlich je 5 Strahlen pro Objekt-Außenkante gegen die Grundriss-Kantenkarte
    if (fpMap) {
      const sampleFractions = [0.15, 0.325, 0.5, 0.675, 0.85];
      const stepOut = Math.max(4, fpMap.mmPerPx * 2);
      const objW = hovered.maxX - hovered.minX;
      const objH = hovered.maxY - hovered.minY;

      for (const f of sampleFractions) {
        const sy = hovered.minY + objH * f;
        const hitL = castFloorPlanPixelRay(fpMap, hovered.minX - stepOut, sy, -1, 0, fpMode);
        if (hitL !== null) {
          const dist = hovered.minX - hitL;
          if (dist >= eps && dist < bestLeftDist) {
            bestLeftDist = dist;
            bestLeftHit = { x: hitL, y: sy };
          }
        }
        const hitR = castFloorPlanPixelRay(fpMap, hovered.maxX + stepOut, sy, 1, 0, fpMode);
        if (hitR !== null) {
          const dist = hitR - hovered.maxX;
          if (dist >= eps && dist < bestRightDist) {
            bestRightDist = dist;
            bestRightHit = { x: hitR, y: sy };
          }
        }

        const sx = hovered.minX + objW * f;
        const hitT = castFloorPlanPixelRay(fpMap, sx, hovered.minY - stepOut, 0, -1, fpMode);
        if (hitT !== null) {
          const dist = hovered.minY - hitT;
          if (dist >= eps && dist < bestTopDist) {
            bestTopDist = dist;
            bestTopHit = { x: sx, y: hitT };
          }
        }
        const hitB = castFloorPlanPixelRay(fpMap, sx, hovered.maxY + stepOut, 0, 1, fpMode);
        if (hitB !== null) {
          const dist = hitB - hovered.maxY;
          if (dist >= eps && dist < bestBottomDist) {
            bestBottomDist = dist;
            bestBottomHit = { x: sx, y: hitB };
          }
        }
      }
    }

    if (bestLeftHit) {
      lines.push({
        x1: bestLeftHit.x,
        y1: bestLeftHit.y,
        x2: hovered.minX,
        y2: bestLeftHit.y,
        distanceMm: Math.round(bestLeftDist),
        orientation: 'h',
        bothBounded: true,
      });
    }
    if (bestRightHit) {
      lines.push({
        x1: hovered.maxX,
        y1: bestRightHit.y,
        x2: bestRightHit.x,
        y2: bestRightHit.y,
        distanceMm: Math.round(bestRightDist),
        orientation: 'h',
        bothBounded: true,
      });
    }
    if (bestTopHit) {
      lines.push({
        x1: bestTopHit.x,
        y1: bestTopHit.y,
        x2: bestTopHit.x,
        y2: hovered.minY,
        distanceMm: Math.round(bestTopDist),
        orientation: 'v',
        bothBounded: true,
      });
    }
    if (bestBottomHit) {
      lines.push({
        x1: bestBottomHit.x,
        y1: hovered.maxY,
        x2: bestBottomHit.x,
        y2: bestBottomHit.y,
        distanceMm: Math.round(bestBottomDist),
        orientation: 'v',
        bothBounded: true,
      });
    }

    return {
      mode: 'object',
      cursorX: px,
      cursorY: py,
      hoveredBox: {
        minX: hovered.minX,
        minY: hovered.minY,
        maxX: hovered.maxX,
        maxY: hovered.maxY,
      },
      lines,
    };
  }

  // --- Modus B: Freier Raum / Gangbreite (PowerToys 4-Wege-Raycasting) ---
  let leftX = -Infinity;
  let rightX = Infinity;
  let topY = -Infinity;
  let bottomY = Infinity;
  const eps = 1;

  for (const s of scene.segments) {
    // Horizontaler Strahl auf Höhe py
    if (py >= s.minY - 1e-3 && py <= s.maxY + 1e-3) {
      const dy = s.y2 - s.y1;
      if (Math.abs(dy) < 1e-6) {
        if (Math.abs(s.y1 - py) <= 1) {
          for (const hx of [s.x1, s.x2]) {
            if (hx < px - eps && hx > leftX) leftX = hx;
            if (hx > px + eps && hx < rightX) rightX = hx;
          }
        }
      } else {
        const t = (py - s.y1) / dy;
        if (t >= -1e-6 && t <= 1 + 1e-6) {
          const hx = s.x1 + t * (s.x2 - s.x1);
          if (hx < px - eps && hx > leftX) leftX = hx;
          if (hx > px + eps && hx < rightX) rightX = hx;
        }
      }
    }

    // Vertikaler Strahl auf Breite px
    if (px >= s.minX - 1e-3 && px <= s.maxX + 1e-3) {
      const dx = s.x2 - s.x1;
      if (Math.abs(dx) < 1e-6) {
        if (Math.abs(s.x1 - px) <= 1) {
          for (const hy of [s.y1, s.y2]) {
            if (hy < py - eps && hy > topY) topY = hy;
            if (hy > py + eps && hy < bottomY) bottomY = hy;
          }
        }
      } else {
        const t = (px - s.x1) / dx;
        if (t >= -1e-6 && t <= 1 + 1e-6) {
          const hy = s.y1 + t * (s.y2 - s.y1);
          if (hy < py - eps && hy > topY) topY = hy;
          if (hy > py + eps && hy < bottomY) bottomY = hy;
        }
      }
    }
  }

  // Hybrid: Pixel-Strahlen auf dem Grundrissbild mit den Vektor-Treffern zusammenführen (näherer gewinnt!)
  if (fpMap) {
    const fpL = castFloorPlanPixelRay(fpMap, px, py, -1, 0, fpMode);
    if (fpL !== null && fpL < px - eps && fpL > leftX) leftX = fpL;
    const fpR = castFloorPlanPixelRay(fpMap, px, py, 1, 0, fpMode);
    if (fpR !== null && fpR > px + eps && fpR < rightX) rightX = fpR;
    const fpT = castFloorPlanPixelRay(fpMap, px, py, 0, -1, fpMode);
    if (fpT !== null && fpT < py - eps && fpT > topY) topY = fpT;
    const fpB = castFloorPlanPixelRay(fpMap, px, py, 0, 1, fpMode);
    if (fpB !== null && fpB > py + eps && fpB < bottomY) bottomY = fpB;
  }

  const lines: RulerGapLine[] = [];

  if (Number.isFinite(leftX) && Number.isFinite(rightX)) {
    lines.push({
      x1: leftX,
      y1: py,
      x2: rightX,
      y2: py,
      distanceMm: Math.round(rightX - leftX),
      orientation: 'h',
      bothBounded: true,
    });
  } else if (Number.isFinite(leftX)) {
    lines.push({
      x1: leftX,
      y1: py,
      x2: px,
      y2: py,
      distanceMm: Math.round(px - leftX),
      orientation: 'h',
      bothBounded: false,
    });
  } else if (Number.isFinite(rightX)) {
    lines.push({
      x1: px,
      y1: py,
      x2: rightX,
      y2: py,
      distanceMm: Math.round(rightX - px),
      orientation: 'h',
      bothBounded: false,
    });
  }

  if (Number.isFinite(topY) && Number.isFinite(bottomY)) {
    lines.push({
      x1: px,
      y1: topY,
      x2: px,
      y2: bottomY,
      distanceMm: Math.round(bottomY - topY),
      orientation: 'v',
      bothBounded: true,
    });
  } else if (Number.isFinite(topY)) {
    lines.push({
      x1: px,
      y1: topY,
      x2: px,
      y2: py,
      distanceMm: Math.round(py - topY),
      orientation: 'v',
      bothBounded: false,
    });
  } else if (Number.isFinite(bottomY)) {
    lines.push({
      x1: px,
      y1: py,
      x2: px,
      y2: bottomY,
      distanceMm: Math.round(bottomY - py),
      orientation: 'v',
      bothBounded: false,
    });
  }

  return {
    mode: 'space',
    cursorX: px,
    cursorY: py,
    lines,
  };
}

/**
 * Berechnet die 4 kürzesten Abstände einer gegebenen Welt-Bounding-Box (z. B. eines gerade
 * verschobenen Objekts / Arbeitsplatzes) zu allen Segmenten in `scene` + optionalen Grundriss-Kanten.
 * Ideal für Live-Abstände beim Verschieben (Zero-Render in `onDragMove`).
 */
export function computeBoxAutoRuler(
  scene: RulerScene,
  box: { minX: number; minY: number; maxX: number; maxY: number },
  floorPlan?: RulerFloorPlanOptions,
): RulerAutoResult {
  const fpMap =
    floorPlan && floorPlan.mode !== 'off' && floorPlan.edgeMap ? floorPlan.edgeMap : null;
  const fpMode: Exclude<RulerFloorPlanMode, 'off'> =
    floorPlan && floorPlan.mode !== 'off' ? floorPlan.mode : 'normal';

  const lines: RulerGapLine[] = [];
  const eps = 2;
  const bandPadY = Math.min(5, Math.max(0, (box.maxY - box.minY) * 0.05));
  const bandPadX = Math.min(5, Math.max(0, (box.maxX - box.minX) * 0.05));

  let bestLeftDist = Infinity;
  let bestLeftHit: { x: number; y: number } | null = null;
  let bestRightDist = Infinity;
  let bestRightHit: { x: number; y: number } | null = null;
  let bestTopDist = Infinity;
  let bestTopHit: { x: number; y: number } | null = null;
  let bestBottomDist = Infinity;
  let bestBottomHit: { x: number; y: number } | null = null;

  for (const s of scene.segments) {
    const cy = clipSegmentToYBand(s, box.minY + bandPadY, box.maxY - bandPadY);
    if (cy) {
      const [cx1, cy1, cx2, cy2] = cy;
      const segMaxX = Math.max(cx1, cx2);
      const segMinX = Math.min(cx1, cx2);

      if (segMaxX <= box.minX + eps) {
        const dist = box.minX - segMaxX;
        if (dist >= eps && dist < bestLeftDist) {
          bestLeftDist = dist;
          const y = Math.abs(cx1 - cx2) < 1 ? (cy1 + cy2) / 2 : cx1 > cx2 ? cy1 : cy2;
          bestLeftHit = { x: segMaxX, y };
        }
      }
      if (segMinX >= box.maxX - eps) {
        const dist = segMinX - box.maxX;
        if (dist >= eps && dist < bestRightDist) {
          bestRightDist = dist;
          const y = Math.abs(cx1 - cx2) < 1 ? (cy1 + cy2) / 2 : cx1 < cx2 ? cy1 : cy2;
          bestRightHit = { x: segMinX, y };
        }
      }
    }

    const cx = clipSegmentToXBand(s, box.minX + bandPadX, box.maxX - bandPadX);
    if (cx) {
      const [cx1, cy1, cx2, cy2] = cx;
      const segMaxY = Math.max(cy1, cy2);
      const segMinY = Math.min(cy1, cy2);

      if (segMaxY <= box.minY + eps) {
        const dist = box.minY - segMaxY;
        if (dist >= eps && dist < bestTopDist) {
          bestTopDist = dist;
          const x = Math.abs(cy1 - cy2) < 1 ? (cx1 + cx2) / 2 : cy1 > cy2 ? cx1 : cx2;
          bestTopHit = { x, y: segMaxY };
        }
      }
      if (segMinY >= box.maxY - eps) {
        const dist = segMinY - box.maxY;
        if (dist >= eps && dist < bestBottomDist) {
          bestBottomDist = dist;
          const x = Math.abs(cy1 - cy2) < 1 ? (cx1 + cx2) / 2 : cy1 < cy2 ? cx1 : cx2;
          bestBottomHit = { x, y: segMinY };
        }
      }
    }
  }

  if (fpMap) {
    const sampleFractions = [0.15, 0.325, 0.5, 0.675, 0.85];
    const stepOut = Math.max(4, fpMap.mmPerPx * 2);
    const objW = box.maxX - box.minX;
    const objH = box.maxY - box.minY;

    for (const f of sampleFractions) {
      const sy = box.minY + objH * f;
      const hitL = castFloorPlanPixelRay(fpMap, box.minX - stepOut, sy, -1, 0, fpMode);
      if (hitL !== null) {
        const dist = box.minX - hitL;
        if (dist >= eps && dist < bestLeftDist) {
          bestLeftDist = dist;
          bestLeftHit = { x: hitL, y: sy };
        }
      }
      const hitR = castFloorPlanPixelRay(fpMap, box.maxX + stepOut, sy, 1, 0, fpMode);
      if (hitR !== null) {
        const dist = hitR - box.maxX;
        if (dist >= eps && dist < bestRightDist) {
          bestRightDist = dist;
          bestRightHit = { x: hitR, y: sy };
        }
      }

      const sx = box.minX + objW * f;
      const hitT = castFloorPlanPixelRay(fpMap, sx, box.minY - stepOut, 0, -1, fpMode);
      if (hitT !== null) {
        const dist = box.minY - hitT;
        if (dist >= eps && dist < bestTopDist) {
          bestTopDist = dist;
          bestTopHit = { x: sx, y: hitT };
        }
      }
      const hitB = castFloorPlanPixelRay(fpMap, sx, box.maxY + stepOut, 0, 1, fpMode);
      if (hitB !== null) {
        const dist = hitB - box.maxY;
        if (dist >= eps && dist < bestBottomDist) {
          bestBottomDist = dist;
          bestBottomHit = { x: sx, y: hitB };
        }
      }
    }
  }

  if (bestLeftHit) {
    lines.push({
      x1: bestLeftHit.x,
      y1: bestLeftHit.y,
      x2: box.minX,
      y2: bestLeftHit.y,
      distanceMm: Math.round(bestLeftDist),
      orientation: 'h',
      bothBounded: true,
    });
  }
  if (bestRightHit) {
    lines.push({
      x1: box.maxX,
      y1: bestRightHit.y,
      x2: bestRightHit.x,
      y2: bestRightHit.y,
      distanceMm: Math.round(bestRightDist),
      orientation: 'h',
      bothBounded: true,
    });
  }
  if (bestTopHit) {
    lines.push({
      x1: bestTopHit.x,
      y1: bestTopHit.y,
      x2: bestTopHit.x,
      y2: box.minY,
      distanceMm: Math.round(bestTopDist),
      orientation: 'v',
      bothBounded: true,
    });
  }
  if (bestBottomHit) {
    lines.push({
      x1: bestBottomHit.x,
      y1: box.maxY,
      x2: bestBottomHit.x,
      y2: bestBottomHit.y,
      distanceMm: Math.round(bestBottomDist),
      orientation: 'v',
      bothBounded: true,
    });
  }

  return {
    mode: 'object',
    cursorX: (box.minX + box.maxX) / 2,
    cursorY: (box.minY + box.maxY) / 2,
    hoveredBox: box,
    lines,
  };
}
