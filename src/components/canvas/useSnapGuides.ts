import { useCallback, useRef, useState } from 'react';
import type { EquipmentTemplate, FreePolygon, PlacedItem } from '../../types/layout';
import { useLayoutStore } from '../../store/useLayoutStore';
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getPolygonTransformedPoints,
  getWorldBoundsForParts,
} from '../../utils/geometry';
import type { SnapGuide, SnapTargetsCache } from './types';

interface UseSnapGuidesParams {
  scale: number;
  snapEnabled: boolean;
  isAltDown: boolean;
  polygonAngleSnap: boolean;
  showClearance: boolean;
  gridSizeMm: number;
  projectItems: PlacedItem[];
  visibleItems: PlacedItem[];
  visiblePolygons: FreePolygon[];
  resolveTemplate: (templateId: string) => EquipmentTemplate | undefined;
}

export function useSnapGuides({
  scale,
  snapEnabled,
  isAltDown,
  polygonAngleSnap,
  showClearance,
  gridSizeMm,
  projectItems,
  visibleItems,
  visiblePolygons,
  resolveTemplate,
}: UseSnapGuidesParams) {
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const snapTargetsCacheRef = useRef<SnapTargetsCache | null>(null);
  const snapGuidesKeyRef = useRef<string>('');

  const updateSnapGuidesDeduped = useCallback((guides: SnapGuide[]) => {
    const key = guides.length === 0 ? '' : guides.map((g) => `${g.orientation}:${g.pos}`).join('|');
    if (key !== snapGuidesKeyRef.current) {
      snapGuidesKeyRef.current = key;
      setSnapGuides(guides);
    }
  }, []);

  // Einmalige Vorberechnung aller Snap-Zielkanten zu DragStart (statt 60×/s pro Drag-Frame)
  const buildSnapTargetsCache = useCallback(
    (anchorId: string, movingItemSet: Set<string>, movingPolySet: Set<string>) => {
      const targetXs: number[] = [];
      const targetYs: number[] = [];

      for (const other of visibleItems) {
        if (movingItemSet.has(other.id)) continue;
        const otherTpl = resolveTemplate(other.templateId);
        if (!otherTpl) continue;
        const otherEffParts = getItemEffectiveParts(otherTpl, other);

        const otherBody = otherEffParts.filter((p) => p.role === 'body');
        if (otherBody.length > 0) {
          const b = getWorldBoundsForParts(otherBody, other.x, other.y, other.rotation);
          targetXs.push(b.minX, b.maxX);
          targetYs.push(b.minY, b.maxY);
        }
        if (showClearance) {
          const otherClear = otherEffParts.filter((p) => p.role === 'clearance');
          if (otherClear.length > 0) {
            const c = getWorldBoundsForParts(otherClear, other.x, other.y, other.rotation);
            targetXs.push(c.minX, c.maxX);
            targetYs.push(c.minY, c.maxY);
          }
        }
      }

      for (const poly of visiblePolygons) {
        if (movingPolySet.has(poly.id)) continue;
        const m = getFreeShapeMetrics(poly);
        for (const [wx, wy] of m.snapPoints) {
          targetXs.push(wx);
          targetYs.push(wy);
        }
      }

      let anchorRelBounds: { minX: number; minY: number; maxX: number; maxY: number } | null = null;
      const anchorItem = useLayoutStore.getState().project.items.find((i) => i.id === anchorId);
      const anchorTpl = anchorItem ? resolveTemplate(anchorItem.templateId) : undefined;
      if (anchorItem && anchorTpl) {
        const eff = getItemEffectiveParts(anchorTpl, anchorItem);
        const activeParts = showClearance ? eff : eff.filter((p) => p.role === 'body');
        anchorRelBounds = getWorldBoundsForParts(
          activeParts.length > 0 ? activeParts : eff,
          0,
          0,
          anchorItem.rotation,
        );
      }

      snapTargetsCacheRef.current = { anchorId, targetXs, targetYs, anchorRelBounds };
    },
    [resolveTemplate, showClearance, visibleItems, visiblePolygons],
  );

  // Snapping (nutzt gecachte Snap-Ziele & deduplizierte Snap-Guides für 0 React-Re-Renders)
  const computeSnappedPosition = useCallback(
    (itemId: string, rawX: number, rawY: number, itemRotation: number, movingIds: Set<string>) => {
      if (!snapEnabled || isAltDown) {
        updateSnapGuidesDeduped([]);
        return { x: Math.round(rawX), y: Math.round(rawY) };
      }

      let cache = snapTargetsCacheRef.current;
      if (!cache || cache.anchorId !== itemId) {
        buildSnapTargetsCache(itemId, movingIds, new Set());
        cache = snapTargetsCacheRef.current;
      }

      let rel = cache?.anchorRelBounds ?? null;
      if (!rel) {
        const item = projectItems.find((i) => i.id === itemId);
        const tpl = item ? resolveTemplate(item.templateId) : undefined;
        if (!item || !tpl) {
          return { x: Math.round(rawX), y: Math.round(rawY) };
        }
        const myEffParts = getItemEffectiveParts(tpl, item);
        const activeParts = showClearance
          ? myEffParts
          : myEffParts.filter((p) => p.role === 'body');
        rel = getWorldBoundsForParts(
          activeParts.length > 0 ? activeParts : myEffParts,
          0,
          0,
          itemRotation,
        );
      }

      const thresholdMm = 7 / scale;
      const minX = rawX + rel.minX;
      const maxX = rawX + rel.maxX;
      const minY = rawY + rel.minY;
      const maxY = rawY + rel.maxY;

      const targetXs = cache?.targetXs ?? [];
      const targetYs = cache?.targetYs ?? [];

      let bestDx: number | null = null;
      let guideX: number | null = null;
      for (const mx of [minX, maxX]) {
        for (const tx of targetXs) {
          const d = tx - mx;
          if (Math.abs(d) <= thresholdMm && (bestDx === null || Math.abs(d) < Math.abs(bestDx))) {
            bestDx = d;
            guideX = tx;
          }
        }
      }

      let bestDy: number | null = null;
      let guideY: number | null = null;
      for (const my of [minY, maxY]) {
        for (const ty of targetYs) {
          const d = ty - my;
          if (Math.abs(d) <= thresholdMm && (bestDy === null || Math.abs(d) < Math.abs(bestDy))) {
            bestDy = d;
            guideY = ty;
          }
        }
      }

      const guides: SnapGuide[] = [];
      let finalX = rawX;
      let finalY = rawY;

      if (bestDx !== null && guideX !== null) {
        finalX = rawX + bestDx;
        guides.push({ orientation: 'v', pos: guideX });
      } else {
        finalX = Math.round(rawX / gridSizeMm) * gridSizeMm;
      }

      if (bestDy !== null && guideY !== null) {
        finalY = rawY + bestDy;
        guides.push({ orientation: 'h', pos: guideY });
      } else {
        finalY = Math.round(rawY / gridSizeMm) * gridSizeMm;
      }

      updateSnapGuidesDeduped(guides);
      return { x: Math.round(finalX), y: Math.round(finalY) };
    },
    [
      buildSnapTargetsCache,
      gridSizeMm,
      isAltDown,
      projectItems,
      resolveTemplate,
      scale,
      showClearance,
      snapEnabled,
      updateSnapGuidesDeduped,
    ],
  );

  // Punkt-Snapping für Maßlinien (Ecken & Kantenmittelpunkte aller sichtbaren Objekte + Shift-Ortho + Raster)
  const snapPointForDimension = useCallback(
    (
      rawX: number,
      rawY: number,
      anchorPt: { x: number; y: number } | null,
      shiftKey: boolean,
    ): { x: number; y: number; snappedToObj: boolean } => {
      let x = rawX;
      let y = rawY;

      // Shift sperrt auf 0° / 45° / 90° relativ zum Ankerpunkt
      if (shiftKey && anchorPt) {
        const dx = rawX - anchorPt.x;
        const dy = rawY - anchorPt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.001) {
          const angle = Math.atan2(dy, dx);
          const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
          x = anchorPt.x + Math.cos(snappedAngle) * dist;
          y = anchorPt.y + Math.sin(snappedAngle) * dist;
        }
      }

      if (!snapEnabled || isAltDown) {
        return { x: Math.round(x), y: Math.round(y), snappedToObj: false };
      }

      const thresholdMm = 11 / scale;
      let bestDist = thresholdMm;
      let bestPt: { x: number; y: number } | null = null;

      for (const it of visibleItems) {
        const tpl = resolveTemplate(it.templateId);
        if (!tpl) continue;
        const effParts = getItemEffectiveParts(tpl, it);
        const partsToSnap = showClearance
          ? effParts
          : effParts.filter((p) => p.role === 'body');

        const rad = (it.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        for (const p of partsToSnap) {
          const ptsLocal: [number, number][] = [];
          if (p.kind === 'polygon' && p.points && p.points.length >= 6) {
            const tPts = getPolygonTransformedPoints(p);
            for (let i = 0; i < tPts.length; i += 2) {
              ptsLocal.push([tPts[i], tPts[i + 1]]);
            }
          } else {
            ptsLocal.push(
              [p.x, p.y],
              [p.x + p.width, p.y],
              [p.x + p.width, p.y + p.height],
              [p.x, p.y + p.height],
              [p.x + p.width / 2, p.y],
              [p.x + p.width / 2, p.y + p.height],
              [p.x, p.y + p.height / 2],
              [p.x + p.width, p.y + p.height / 2],
            );
          }
          for (const [lx, ly] of ptsLocal) {
            const wx = it.x + lx * cos - ly * sin;
            const wy = it.y + lx * sin + ly * cos;
            const d = Math.hypot(wx - x, wy - y);
            if (d < bestDist) {
              bestDist = d;
              bestPt = { x: Math.round(wx), y: Math.round(wy) };
            }
          }
        }
      }

      // Auch an Eckpunkten sichtbarer freier Formen (Rechtecke, Kreise, Polygone) einrasten
      for (const poly of visiblePolygons) {
        const m = getFreeShapeMetrics(poly);
        for (const [wx, wy] of m.snapPoints) {
          const d = Math.hypot(wx - x, wy - y);
          if (d < bestDist) {
            bestDist = d;
            bestPt = { x: Math.round(wx), y: Math.round(wy) };
          }
        }
      }

      if (bestPt) {
        return { x: bestPt.x, y: bestPt.y, snappedToObj: true };
      }

      // Falls Shift aktiv: Ortho-Linie beibehalten und nur sanft auf 1 cm runden
      if (shiftKey && anchorPt) {
        return {
          x: Math.round(x / 10) * 10,
          y: Math.round(y / 10) * 10,
          snappedToObj: false,
        };
      }

      // Sonst feines halbes Raster (z. B. 5 cm)
      const step = Math.max(10, Math.round(gridSizeMm / 2));
      return {
        x: Math.round(x / step) * step,
        y: Math.round(y / step) * step,
        snappedToObj: false,
      };
    },
    [
      gridSizeMm,
      isAltDown,
      resolveTemplate,
      scale,
      showClearance,
      snapEnabled,
      visibleItems,
      visiblePolygons,
    ],
  );

  // Spezial-Snap für das freie Polygon-Zeichnen: Objekt-Ecken + magnetischer Winkel-Snap (±4,5° auf 45°/90°)
  const snapPointForPolygon = useCallback(
    (
      rawX: number,
      rawY: number,
      draftPts: number[],
      shiftKey: boolean,
    ): { x: number; y: number; snappedToObj: boolean; angleSnapped: boolean } => {
      const n = draftPts.length;
      const lastPt = n >= 2 ? { x: draftPts[n - 2], y: draftPts[n - 1] } : null;
      const prevPt = n >= 4 ? { x: draftPts[n - 4], y: draftPts[n - 3] } : null;

      // Wenn Shift gehalten oder noch kein Startpunkt existiert: regulärer Snap
      if (!lastPt) {
        const base = snapPointForDimension(rawX, rawY, null, shiftKey);
        return { ...base, angleSnapped: false };
      }

      // 1. Direkter Fang auf bestehende Objekt-/Polygon-Ecken hat Vorrang (solange kein Shift-Lock)
      if (!shiftKey && snapEnabled && !isAltDown) {
        const objTry = snapPointForDimension(rawX, rawY, lastPt, false);
        if (objTry.snappedToObj) {
          return { ...objTry, angleSnapped: false };
        }
      }

      const dx = rawX - lastPt.x;
      const dy = rawY - lastPt.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) {
        return { x: Math.round(rawX), y: Math.round(rawY), snappedToObj: false, angleSnapped: false };
      }

      const rawAngle = Math.atan2(dy, dx);
      let snappedAngle: number | null = null;

      if (shiftKey) {
        // Harter 45°/90°-Lock mit Shift
        snappedAngle = Math.round(rawAngle / (Math.PI / 4)) * (Math.PI / 4);
      } else if (polygonAngleSnap && !isAltDown) {
        // Magnetischer Winkel-Snap innerhalb ±4,5° (sowohl relativ zur letzten Kante als auch absolut!)
        const tolRad = (4.5 * Math.PI) / 180;
        let bestDiff = tolRad;

        // a) Relative Eckwinkel zur vorherigen Kante (45°, 90°, 135°, 180°)
        if (prevPt) {
          const refAngle = Math.atan2(prevPt.y - lastPt.y, prevPt.x - lastPt.x);
          const relSteps = [45, 90, 135, 180, -45, -90, -135];
          for (const deg of relSteps) {
            const cand = refAngle + (deg * Math.PI) / 180;
            const diff = Math.abs(Math.atan2(Math.sin(rawAngle - cand), Math.cos(rawAngle - cand)));
            if (diff < bestDiff) {
              bestDiff = diff;
              snappedAngle = cand;
            }
          }
        }

        // b) Absolute Weltwinkel (0°, 45°, 90°, 135°, 180°, ...)
        const absCand = Math.round(rawAngle / (Math.PI / 4)) * (Math.PI / 4);
        const absDiff = Math.abs(
          Math.atan2(Math.sin(rawAngle - absCand), Math.cos(rawAngle - absCand)),
        );
        if (absDiff < bestDiff) {
          bestDiff = absDiff;
          snappedAngle = absCand;
        }
      }

      if (snappedAngle !== null) {
        const lenStep = snapEnabled && !isAltDown ? Math.max(10, Math.round(gridSizeMm / 2)) : 10;
        const snappedDist = Math.max(10, Math.round(dist / lenStep) * lenStep);
        return {
          x: Math.round(lastPt.x + Math.cos(snappedAngle) * snappedDist),
          y: Math.round(lastPt.y + Math.sin(snappedAngle) * snappedDist),
          snappedToObj: false,
          angleSnapped: true,
        };
      }

      const base = snapPointForDimension(rawX, rawY, lastPt, false);
      return { ...base, angleSnapped: false };
    },
    [gridSizeMm, isAltDown, polygonAngleSnap, snapEnabled, snapPointForDimension],
  );

  return {
    snapGuides,
    snapTargetsCacheRef,
    updateSnapGuidesDeduped,
    buildSnapTargetsCache,
    computeSnappedPosition,
    snapPointForDimension,
    snapPointForPolygon,
  };
}
