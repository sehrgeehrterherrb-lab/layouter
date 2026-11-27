import type { ZoneSmoothStyle } from '../types/layout';
import { makeCellKey, parseCellKey } from './zoneCanvas';

interface Pt {
  x: number;
  y: number;
}

/**
 * 1. Morphologische Bereinigung (Closing + Opening / Majority-Cleanup)
 * Entfernt 1-Zellen-Ausreißer und füllt winzige Kerben/1-Zellen-Löcher,
 * bevor die Vektor-Kontur extrahiert wird.
 */
function cleanCellGrid(cellKeys: string[], iterations: number): Set<string> {
  let set = new Set<string>(cellKeys);
  if (set.size === 0) return set;

  for (let iter = 0; iter < iterations; iter++) {
    // Kandidaten = alle aktuellen Zellen + deren 8 Nachbarn
    const candidates = new Set<string>();
    for (const k of set) {
      const parsed = parseCellKey(k);
      if (!parsed) continue;
      const [gx, gy] = parsed;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          candidates.add(makeCellKey(gx + dx, gy + dy));
        }
      }
    }

    // Schritt A (Closing-artig): Leere Zelle mit >= 5 gefüllten 8-Nachbarn (oder >= 3 4-Nachbarn) füllen
    const filled = new Set<string>(set);
    for (const k of candidates) {
      if (set.has(k)) continue;
      const parsed = parseCellKey(k);
      if (!parsed) continue;
      const [gx, gy] = parsed;
      let n4 = 0;
      let n8 = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (set.has(makeCellKey(gx + dx, gy + dy))) {
            n8++;
            if (dx === 0 || dy === 0) n4++;
          }
        }
      }
      if (n4 >= 3 || n8 >= 5) {
        filled.add(k);
      }
    }

    // Schritt B (Opening-artig): Isolierte Ausreißer / 1-Zellen-Zipfel mit <= 1 4-Nachbarn entfernen
    const pruned = new Set<string>();
    for (const k of filled) {
      const parsed = parseCellKey(k);
      if (!parsed) continue;
      const [gx, gy] = parsed;
      let n4 = 0;
      if (filled.has(makeCellKey(gx + 1, gy))) n4++;
      if (filled.has(makeCellKey(gx - 1, gy))) n4++;
      if (filled.has(makeCellKey(gx, gy + 1))) n4++;
      if (filled.has(makeCellKey(gx, gy - 1))) n4++;
      if (n4 >= 2) {
        pruned.add(k);
      }
    }

    // Falls alles weggefiltert würde (z. B. winzige 1-2 Zellen-Zone), Original behalten
    if (pruned.size > 0) {
      set = pruned;
    } else {
      set = filled;
    }
  }

  return set;
}

/**
 * 2. Exaktes Boundary-Tracing: Wandelt eine Menge von Rasterzellen in geschlossene
 * Polygon-Ringe (Außenkonturen & Löcher) in mm-Koordinaten um.
 */
function traceCellBoundaries(cellSet: Set<string>, cellSizeMm: number): Pt[][] {
  if (cellSet.size === 0) return [];

  // Gerichtete Kanten (im Uhrzeigersinn um gefüllte Zellen)
  // Jeder Knoten ist eine Gitterecke "vx,vy"
  const adj = new Map<string, { to: string; vx: number; vy: number; used: boolean }[]>();

  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const fromKey = `${x1},${y1}`;
    const toKey = `${x2},${y2}`;
    let list = adj.get(fromKey);
    if (!list) {
      list = [];
      adj.set(fromKey, list);
    }
    list.push({ to: toKey, vx: x2, vy: y2, used: false });
  };

  for (const key of cellSet) {
    const parsed = parseCellKey(key);
    if (!parsed) continue;
    const [gx, gy] = parsed;

    // Oben frei -> Kante links nach rechts
    if (!cellSet.has(makeCellKey(gx, gy - 1))) {
      addEdge(gx, gy, gx + 1, gy);
    }
    // Rechts frei -> Kante oben nach unten
    if (!cellSet.has(makeCellKey(gx + 1, gy))) {
      addEdge(gx + 1, gy, gx + 1, gy + 1);
    }
    // Unten frei -> Kante rechts nach links
    if (!cellSet.has(makeCellKey(gx, gy + 1))) {
      addEdge(gx + 1, gy + 1, gx, gy + 1);
    }
    // Links frei -> Kante unten nach oben
    if (!cellSet.has(makeCellKey(gx - 1, gy))) {
      addEdge(gx, gy + 1, gx, gy);
    }
  }

  const loops: Pt[][] = [];

  for (const [startKey, edges] of adj.entries()) {
    for (const startEdge of edges) {
      if (startEdge.used) continue;

      const loop: Pt[] = [];
      const [sx, sy] = startKey.split(',').map(Number);
      loop.push({ x: sx * cellSizeMm, y: sy * cellSizeMm });

      let currEdge = startEdge;
      let prevDx = currEdge.vx - sx;
      let prevDy = currEdge.vy - sy;
      let safety = 0;

      while (currEdge && !currEdge.used && safety < 200000) {
        safety++;
        currEdge.used = true;
        const currX = currEdge.vx;
        const currY = currEdge.vy;
        const currKey = currEdge.to;

        if (currKey === startKey) {
          break;
        }

        loop.push({ x: currX * cellSizeMm, y: currY * cellSizeMm });

        const outgoing = adj.get(currKey);
        if (!outgoing || outgoing.length === 0) break;

        // Bei Kreuzungen (diagonale Berührung zweier Zellen): Rechtsabbiegen bevorzugen
        const unused = outgoing.filter((e) => !e.used);
        if (unused.length === 0) break;

        if (unused.length === 1) {
          currEdge = unused[0];
        } else {
          // Wähle Kante mit minimalem Rechts-Turn-Winkel
          let best = unused[0];
          let bestScore = -Infinity;
          for (const cand of unused) {
            const dx = cand.vx - currX;
            const dy = cand.vy - currY;
            // Kreuzprodukt & Skalarprodukt zur Richtungsbewertung
            const cross = prevDx * dy - prevDy * dx;
            const dot = prevDx * dx + prevDy * dy;
            // Bevorzuge Rechtsknick (cross > 0), dann geradeaus (dot > 0)
            const score = cross > 0 ? 2 : dot > 0 ? 1 : 0;
            if (score > bestScore) {
              bestScore = score;
              best = cand;
            }
          }
          currEdge = best;
        }
        prevDx = currEdge.vx - currX;
        prevDy = currEdge.vy - currY;
      }

      if (loop.length >= 3) {
        loops.push(removeCollinearPoints(loop));
      }
    }
  }

  return loops;
}

/**
 * Entfernt überflüssige kollineare Zwischenpunkte auf geraden Gitterkanten.
 */
function removeCollinearPoints(pts: Pt[]): Pt[] {
  const n = pts.length;
  if (n < 3) return pts;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const cross =
      (curr.x - prev.x) * (next.y - curr.y) - (curr.y - prev.y) * (next.x - curr.x);
    if (Math.abs(cross) > 1e-3) {
      out.push(curr);
    }
  }
  return out.length >= 3 ? out : pts;
}

/**
 * Punkt-zu-Segment-Abstand für Ramer-Douglas-Peucker.
 */
function pointToSegmentDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpOpen(pts: Pt[], epsilon: number): Pt[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let maxIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointToSegmentDist(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpOpen(pts.slice(0, maxIdx + 1), epsilon);
    const right = rdpOpen(pts.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/**
 * Ramer-Douglas-Peucker für geschlossene Polygone (wählt stabil die zwei
 * am weitesten entfernten Punkte als Schnittstellen).
 */
function simplifyClosedPolygon(pts: Pt[], epsilon: number): Pt[] {
  if (pts.length <= 4) return pts;
  // Punkt mit maximalem Abstand zum Startpunkt finden
  let farIdx = 0;
  let maxD = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y);
    if (d > maxD) {
      maxD = d;
      farIdx = i;
    }
  }
  const half1 = rdpOpen(pts.slice(0, farIdx + 1), epsilon);
  const half2 = rdpOpen([...pts.slice(farIdx), pts[0]], epsilon);
  const merged = [...half1.slice(0, -1), ...half2.slice(0, -1)];
  return merged.length >= 3 ? merged : pts;
}

/**
 * Architektur-Begradigung:
 * Kanten, die fast waagerecht oder fast senkrecht sind (innerhalb toleranceDeg),
 * werden sauber auf eine gemeinsame X- bzw. Y-Koordinate ausgerichtet.
 */
function straightenArchitecturalPolygon(pts: Pt[], toleranceDeg: number): Pt[] {
  const n = pts.length;
  if (n < 3) return pts;

  const out = pts.map((p) => ({ ...p }));
  const tolRad = (toleranceDeg * Math.PI) / 180;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const a = out[i];
      const b = out[(i + 1) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;

      const angle = Math.abs(Math.atan2(dy, dx));
      // Fast horizontal (0° oder 180°)
      if (angle < tolRad || Math.abs(angle - Math.PI) < tolRad) {
        const avgY = (a.y + b.y) / 2;
        a.y = avgY;
        b.y = avgY;
      } else if (Math.abs(angle - Math.PI / 2) < tolRad) {
        // Fast vertikal (90°)
        const avgX = (a.x + b.x) / 2;
        a.x = avgX;
        b.x = avgX;
      }
    }
  }

  return removeCollinearPoints(out);
}

/**
 * Chaikin Corner-Cutting für weiche, organische Rundungen.
 */
function chaikinSmoothClosed(pts: Pt[], iterations: number): Pt[] {
  let curr = pts;
  for (let iter = 0; iter < iterations; iter++) {
    const n = curr.length;
    if (n < 3) break;
    const next: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const a = curr[i];
      const b = curr[(i + 1) % n];
      next.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
      next.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    curr = next;
  }
  return curr;
}

/**
 * Hauptfunktion: Glättet eine bemalte Zonen-Fläche in saubere Vektor-Polygone.
 * - level 1: leichtes Glätten (erhält feine Details)
 * - level 2: mittleres Glätten (ideal für die meisten Hallenbereiche)
 * - level 3: starkes Glätten (sehr klare, regelmäßige Großformen)
 */
export function smoothZoneCellsToPolygons(
  cellKeys: string[],
  cellSizeMm: number,
  level: number,
  style: ZoneSmoothStyle,
): number[][] {
  if (cellKeys.length === 0 || level <= 0) return [];

  const clampedLevel = Math.max(1, Math.min(3, level));
  // 1. Morphologisches Aufräumen
  const cleaned = cleanCellGrid(cellKeys, clampedLevel === 3 ? 2 : 1);

  // 2. Exakte Rand-Konturen extrahieren
  const loops = traceCellBoundaries(cleaned, cellSizeMm);

  // 3. Vereinfachen & stilabhängig veredeln
  const epsilonFactor = clampedLevel === 1 ? 0.75 : clampedLevel === 2 ? 1.35 : 2.2;
  const epsilonMm = cellSizeMm * epsilonFactor;
  const orthoTolDeg = clampedLevel === 1 ? 10 : clampedLevel === 2 ? 16 : 22;

  const result: number[][] = [];
  for (const loop of loops) {
    let poly = simplifyClosedPolygon(loop, epsilonMm);
    if (style === 'architectural') {
      poly = straightenArchitecturalPolygon(poly, orthoTolDeg);
      // Zweiter leichter RDP-Durchgang um Mini-Treppen nach Begradigung zu entfernen
      poly = simplifyClosedPolygon(poly, cellSizeMm * 0.45);
    } else {
      poly = chaikinSmoothClosed(poly, clampedLevel >= 2 ? 2 : 1);
    }

    if (poly.length >= 3) {
      const flat: number[] = [];
      for (const p of poly) {
        flat.push(Math.round(p.x), Math.round(p.y));
      }
      result.push(flat);
    }
  }

  return result;
}

/**
 * Berechnet Fläche (m²) und Schwerpunkt (mm) aus geglätteten Polygon-Ringen
 * (mit Vorzeichen-Berücksichtigung für Löcher via Shoelace-Formel).
 */
export function computePolygonsStats(polygons: number[][]): {
  areaSqm: number;
  centroidXMm: number;
  centroidYMm: number;
} {
  let totalSignedAreaMm2 = 0;
  let weightedCx = 0;
  let weightedCy = 0;

  for (const flat of polygons) {
    const n = Math.floor(flat.length / 2);
    if (n < 3) continue;
    let signedArea2 = 0;
    let cxAcc = 0;
    let cyAcc = 0;
    for (let i = 0; i < n; i++) {
      const x0 = flat[i * 2];
      const y0 = flat[i * 2 + 1];
      const next = (i + 1) % n;
      const x1 = flat[next * 2];
      const y1 = flat[next * 2 + 1];
      const cross = x0 * y1 - x1 * y0;
      signedArea2 += cross;
      cxAcc += (x0 + x1) * cross;
      cyAcc += (y0 + y1) * cross;
    }
    const area = signedArea2 / 2;
    if (Math.abs(area) > 1e-3) {
      const cx = cxAcc / (3 * signedArea2);
      const cy = cyAcc / (3 * signedArea2);
      totalSignedAreaMm2 += area;
      weightedCx += cx * area;
      weightedCy += cy * area;
    }
  }

  const absAreaMm2 = Math.abs(totalSignedAreaMm2);
  return {
    areaSqm: absAreaMm2 / 1_000_000,
    centroidXMm: Math.abs(totalSignedAreaMm2) > 1e-3 ? weightedCx / totalSignedAreaMm2 : 0,
    centroidYMm: Math.abs(totalSignedAreaMm2) > 1e-3 ? weightedCy / totalSignedAreaMm2 : 0,
  };
}
