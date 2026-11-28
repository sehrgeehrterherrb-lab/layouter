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
 */
export function computeAutoRuler(scene: RulerScene, px: number, py: number): RulerAutoResult {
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
