import polygonClipping, { type Polygon, type Ring } from 'polygon-clipping';
import type { FreePolygon } from '../types/layout';

const CIRCLE_SEGMENTS = 32;

/**
 * Wandelt eine geschlossene FreePolygon-Form (Rechteck, Kreis/Oval oder Polygon)
 * in ein GeoJSON-kompatibles Polygon-Ring-Format `[[[x, y], ...]]` in Welt-mm um.
 * Gibt `null` zurück für offene Linien (`closed === false`) oder ungültige Formen.
 */
function freeShapeToClippingPolygon(shape: FreePolygon): Polygon | null {
  const kind = shape.kind ?? 'polygon';
  let ring: [number, number][] = [];

  if (kind === 'rect' || kind === 'circle') {
    const cx = shape.x ?? 0;
    const cy = shape.y ?? 0;
    const hw = Math.max(5, (shape.width ?? 1000) / 2);
    const hh = Math.max(5, (shape.height ?? 1000) / 2);
    const rad = ((shape.rotation ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    if (kind === 'circle') {
      for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
        const theta = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
        const ex = Math.cos(theta) * hw;
        const ey = Math.sin(theta) * hh;
        ring.push([
          Math.round((cx + ex * cos - ey * sin) * 10) / 10,
          Math.round((cy + ex * sin + ey * cos) * 10) / 10,
        ]);
      }
    } else {
      const corners: [number, number][] = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      ring = corners.map(([lx, ly]) => [
        Math.round((cx + lx * cos - ly * sin) * 10) / 10,
        Math.round((cy + lx * sin + ly * cos) * 10) / 10,
      ]);
    }
  } else {
    if (!shape.closed || shape.points.length < 6) return null;
    for (let i = 0; i < shape.points.length; i += 2) {
      ring.push([shape.points[i], shape.points[i + 1]]);
    }
  }

  if (ring.length < 3) return null;
  // Ring explizit schließen
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) > 0.01) {
    ring.push([first[0], first[1]]);
  }
  return [ring];
}

/**
 * Entfernt doppelte und kollineare Zwischenpunkte aus einem geschlossenen Ring,
 * sodass z. B. zwei zu einem L-Tisch verschmolzene Rechtecke exakt 6 saubere Ecken erhalten.
 */
function simplifyCollinearRing(rawRing: Ring): number[] {
  // Letzten Schließpunkt entfernen, falls identisch mit erstem
  const pts: [number, number][] = [];
  for (let i = 0; i < rawRing.length; i++) {
    const x = Math.round(rawRing[i][0]);
    const y = Math.round(rawRing[i][1]);
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(x - prev[0], y - prev[1]) >= 1) {
      pts.push([x, y]);
    }
  }
  if (pts.length > 1) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1) {
      pts.pop();
    }
  }
  if (pts.length < 3) return [];

  // Kollineare Punkte auf geraden Kanten bereinigen
  const cleaned: [number, number][] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = curr[0] - prev[0];
    const v1y = curr[1] - prev[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < 0.5 || len2 < 0.5) continue;

    // Kreuzprodukt-Sinus: < 0.002 ≈ < 0,11° Abweichung -> praktisch gerade Kante
    const crossSin = Math.abs((v1x * v2y - v1y * v2x) / (len1 * len2));
    const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
    if (crossSin < 0.002 && dot > 0) {
      continue;
    }
    cleaned.push(curr);
  }

  const out: number[] = [];
  for (const [x, y] of cleaned) {
    out.push(x, y);
  }
  return out;
}

export interface PolygonUnionResult {
  ok: true;
  /** Liste der resultierenden verschmolzenen Außenkonturen (bei verbundenen Formen genau 1 Eintrag) */
  polygons: number[][];
}

export interface PolygonUnionError {
  ok: false;
  reason: string;
}

/**
 * Verschmilzt mehrere geschlossene freie Formen (Rechtecke, Kreise/Ovale, Polygone)
 * per Boolean Union zu einem (oder bei getrennten Inseln mehreren) sauberen Polygon(en).
 */
export function unionFreeShapes(
  shapes: FreePolygon[],
): PolygonUnionResult | PolygonUnionError {
  const clippingPolys: Polygon[] = [];
  for (const s of shapes) {
    const p = freeShapeToClippingPolygon(s);
    if (p) clippingPolys.push(p);
  }

  if (clippingPolys.length < 2) {
    return {
      ok: false,
      reason: 'Bitte mindestens 2 geschlossene Formen (Rechteck, Kreis oder Polygon) auswählen.',
    };
  }

  try {
    const [first, ...rest] = clippingPolys;
    const merged = polygonClipping.union(first, ...rest);
    if (!merged || merged.length === 0) {
      return { ok: false, reason: 'Formen konnten nicht verschmolzen werden.' };
    }
    if (merged.length >= clippingPolys.length) {
      return {
        ok: false,
        reason: 'Die ausgewählten Formen berühren oder überlappen sich nicht.',
      };
    }

    const polygons: number[][] = [];
    for (const poly of merged) {
      // Außenring (poly[0]) bereinigen
      const outer = poly[0];
      if (!outer) continue;
      const flat = simplifyCollinearRing(outer);
      if (flat.length >= 6) {
        polygons.push(flat);
      }
    }

    if (polygons.length === 0) {
      return { ok: false, reason: 'Ergebnis-Polygon war leer.' };
    }
    return { ok: true, polygons };
  } catch {
    return { ok: false, reason: 'Geometrie-Fehler beim Verschmelzen der Formen.' };
  }
}
