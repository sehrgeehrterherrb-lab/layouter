import type { EquipmentTemplate, FreePolygon, PlacedItem, ShapePart } from '../types/layout';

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

/**
 * Liefert die effektiven ShapeParts eines platzierten Items inkl. Exemplar-Skalierung
 * (z. B. bei Bauelementen wie Wand, Säule, Tür oder Hallentor) und Spiegelung (flipX / flipY).
 */
export function getItemEffectiveParts(
  template: EquipmentTemplate,
  item: Pick<PlacedItem, 'customWidthMm' | 'customHeightMm' | 'flipX' | 'flipY'>,
): ShapePart[] {
  const hasScale = item.customWidthMm !== undefined || item.customHeightMm !== undefined;
  const hasFlip = Boolean(item.flipX) || Boolean(item.flipY);

  if (!hasScale && !hasFlip) {
    return template.parts;
  }

  let result: ShapePart[] = template.parts;

  if (hasScale) {
    const bodyParts = template.parts.filter((p) => p.role === 'body');
    const bodyBounds = getPartsBounds(bodyParts.length > 0 ? bodyParts : template.parts);
    const baseW = Math.max(1, bodyBounds.width);
    const baseH = Math.max(1, bodyBounds.height);

    const sx = item.customWidthMm !== undefined ? Math.max(10, item.customWidthMm) / baseW : 1;
    const sy = item.customHeightMm !== undefined ? Math.max(10, item.customHeightMm) / baseH : 1;

    if (Math.abs(sx - 1) >= 1e-4 || Math.abs(sy - 1) >= 1e-4) {
      const scaledBodyMaxY = bodyBounds.maxY * sy;

      result = result.map((p) => {
        if ((p.kind === 'polygon' || p.kind === 'line') && p.points) {
          const isWidthClearance = p.role === 'clearance' && Boolean(template.clearanceScalesWithWidth);
          const pyScale = isWidthClearance ? sx : sy;
          const pts: number[] = [];
          for (let i = 0; i < p.points.length; i += 2) {
            const worldOrigY = p.y + p.points[i + 1];
            const mappedY = isWidthClearance
              ? scaledBodyMaxY + (worldOrigY - bodyBounds.maxY) * sx
              : worldOrigY * pyScale;
            pts.push((p.x + p.points[i]) * sx, mappedY);
          }
          return {
            ...p,
            x: 0,
            y: 0,
            points: pts,
          };
        }

        // Bei Türen wächst der Schwenkbereich-Radius (clearance) automatisch mit der Türbreite (sx),
        // während die Türrahmen-Dicke (sy) unabhängig bleibt!
        if (p.role === 'clearance' && template.clearanceScalesWithWidth) {
          const gapFromBody = p.y - bodyBounds.maxY;
          return {
            ...p,
            x: p.x * sx,
            y: scaledBodyMaxY + gapFromBody * sx,
            width: p.width * sx,
            height: p.height * sx,
          };
        }

        return {
          ...p,
          x: p.x * sx,
          y: p.y * sy,
          width: p.width * sx,
          height: p.height * sy,
        };
      });
    }
  }

  if (hasFlip) {
    const fx = item.flipX ? -1 : 1;
    const fy = item.flipY ? -1 : 1;
    const negateRot = fx * fy < 0;

    result = result.map((p) => {
      if ((p.kind === 'polygon' || p.kind === 'line') && p.points && p.points.length >= 4) {
        const tPts = getPolygonTransformedPoints(p);
        const mirrored: number[] = [];
        for (let i = 0; i < tPts.length; i += 2) {
          mirrored.push(tPts[i] * fx, tPts[i + 1] * fy);
        }
        return {
          ...p,
          x: 0,
          y: 0,
          rotation: 0,
          points: mirrored,
        };
      }

      const cx = p.x + p.width / 2;
      const cy = p.y + p.height / 2;
      const ncx = cx * fx;
      const ncy = cy * fy;
      return {
        ...p,
        x: ncx - p.width / 2,
        y: ncy - p.height / 2,
        rotation: negateRot ? -p.rotation : p.rotation,
      };
    });
  }

  return result;
}

/**
 * Spiegelt ausgewählte ShapeParts im Baukasten gemeinsam um ihren gemeinsamen Mittelpunkt.
 */
export function mirrorShapeParts(
  parts: ShapePart[],
  selectedIds: Set<string>,
  axis: 'x' | 'y',
): ShapePart[] {
  const targets = parts.filter((p) => selectedIds.has(p.id));
  if (targets.length === 0) return parts;

  const bounds = getPartsBounds(targets);
  const cx = bounds.centerX;
  const cy = bounds.centerY;

  return parts.map((p) => {
    if (!selectedIds.has(p.id)) return p;

    if ((p.kind === 'polygon' || p.kind === 'line') && p.points && p.points.length >= 4) {
      const tPts = getPolygonTransformedPoints(p);
      const mirrored: number[] = [];
      for (let i = 0; i < tPts.length; i += 2) {
        const vx = tPts[i];
        const vy = tPts[i + 1];
        mirrored.push(
          axis === 'x' ? Math.round((2 * cx - vx) * 10) / 10 : Math.round(vx * 10) / 10,
          axis === 'y' ? Math.round((2 * cy - vy) * 10) / 10 : Math.round(vy * 10) / 10,
        );
      }
      return {
        ...p,
        x: 0,
        y: 0,
        rotation: 0,
        points: mirrored,
      };
    }

    const pcx = p.x + p.width / 2;
    const pcy = p.y + p.height / 2;
    const ncx = axis === 'x' ? 2 * cx - pcx : pcx;
    const ncy = axis === 'y' ? 2 * cy - pcy : pcy;
    const nextRot = ((-p.rotation) % 360 + 360) % 360;

    return {
      ...p,
      x: Math.round((ncx - p.width / 2) * 10) / 10,
      y: Math.round((ncy - p.height / 2) * 10) / 10,
      rotation: nextRot === 360 ? 0 : nextRot,
    };
  });
}

/**
 * Prüft ob ein Template als skalierbares Bauelement bearbeitet werden darf.
 */
export function isTemplateResizable(template: EquipmentTemplate | undefined): boolean {
  if (!template) return false;
  return Boolean(template.resizable) || template.category === 'Bauelemente';
}

/**
 * Berechnet Fläche (m²), Umfang (mm) und Bounding-Box eines freien Polygons (in Welt-mm).
 */
export function getFreePolygonMetrics(points: number[], closed: boolean): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  centerX: number;
  centerY: number;
  areaSqm: number;
  perimeterMm: number;
} {
  const n = Math.floor(points.length / 2);
  if (n === 0) {
    return {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      centerX: 0,
      centerY: 0,
      areaSqm: 0,
      perimeterMm: 0,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;
  let area2 = 0;
  let perimeterMm = 0;

  for (let i = 0; i < n; i++) {
    const x1 = points[i * 2];
    const y1 = points[i * 2 + 1];
    minX = Math.min(minX, x1);
    maxX = Math.max(maxX, x1);
    minY = Math.min(minY, y1);
    maxY = Math.max(maxY, y1);
    sumX += x1;
    sumY += y1;

    if (i < n - 1 || (closed && n >= 2)) {
      const next = (i + 1) % n;
      const x2 = points[next * 2];
      const y2 = points[next * 2 + 1];
      perimeterMm += Math.hypot(x2 - x1, y2 - y1);
      if (closed && n >= 3) {
        area2 += x1 * y2 - x2 * y1;
      }
    }
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    centerX: sumX / n,
    centerY: sumY / n,
    areaSqm: closed && n >= 3 ? Math.abs(area2) / 2_000_000 : 0,
    perimeterMm,
  };
}

/**
 * Liefert einheitliche Metriken & Welt-Eckpunkte (für Bounds & Snapping) für Rechteck, Kreis oder Polygon.
 */
export function getFreeShapeMetrics(shape: FreePolygon): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  centerX: number;
  centerY: number;
  areaSqm: number;
  perimeterMm: number;
  snapPoints: [number, number][];
} {
  const kind = shape.kind ?? 'polygon';
  if (kind === 'rect' || kind === 'circle') {
    const cx = shape.x ?? 0;
    const cy = shape.y ?? 0;
    const w = Math.max(10, shape.width ?? 1000);
    const h = Math.max(10, shape.height ?? 1000);
    const hw = w / 2;
    const hh = h / 2;
    const rad = ((shape.rotation ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const localPts: [number, number][] =
      kind === 'circle'
        ? [
            [0, 0],
            [hw, 0],
            [-hw, 0],
            [0, hh],
            [0, -hh],
          ]
        : [
            [-hw, -hh],
            [hw, -hh],
            [hw, hh],
            [-hw, hh],
            [0, -hh],
            [0, hh],
            [-hw, 0],
            [hw, 0],
          ];

    const snapPoints: [number, number][] = localPts.map(([lx, ly]) => [
      cx + lx * cos - ly * sin,
      cy + lx * sin + ly * cos,
    ]);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [wx, wy] of snapPoints) {
      minX = Math.min(minX, wx);
      maxX = Math.max(maxX, wx);
      minY = Math.min(minY, wy);
      maxY = Math.max(maxY, wy);
    }

    const areaSqm =
      kind === 'circle' ? (Math.PI * hw * hh) / 1_000_000 : (w * h) / 1_000_000;
    // Ramanujan-Näherung für Ellipsenumfang bzw. exakter Rechteckumfang
    const perimeterMm =
      kind === 'circle'
        ? Math.PI * (3 * (hw + hh) - Math.sqrt((3 * hw + hh) * (hw + 3 * hh)))
        : 2 * (w + h);

    return {
      minX,
      minY,
      maxX,
      maxY,
      centerX: cx,
      centerY: cy,
      areaSqm,
      perimeterMm,
      snapPoints,
    };
  }

  const m = getFreePolygonMetrics(shape.points, shape.closed);
  const snapPoints: [number, number][] = [];
  for (let i = 0; i < shape.points.length; i += 2) {
    snapPoints.push([shape.points[i], shape.points[i + 1]]);
  }
  return { ...m, snapPoints };
}

/**
 * Konvertiert eine frei auf dem Plan gezeichnete Form (Welt-mm) in einen ShapePart (Welt-mm)
 * zum Speichern in der Bibliothek.
 */
export function convertFreeShapeToShapePart(shape: FreePolygon): ShapePart {
  const kind = shape.kind ?? 'polygon';
  const role = shape.role ?? 'body';
  const fill = shape.fill ?? (role === 'clearance' ? '#38bdf8' : '#e2e8f0');
  const stroke = shape.stroke || (role === 'clearance' ? '#0284c7' : '#334155');

  if (kind === 'rect' || kind === 'circle') {
    const w = Math.max(20, Math.round(shape.width ?? 1000));
    const h = Math.max(20, Math.round(shape.height ?? 1000));
    const cx = shape.x ?? 0;
    const cy = shape.y ?? 0;
    return {
      id: `part-${Math.random().toString(36).slice(2, 8)}`,
      kind,
      role,
      x: Math.round((cx - w / 2) * 10) / 10,
      y: Math.round((cy - h / 2) * 10) / 10,
      width: w,
      height: h,
      rotation: shape.rotation ?? 0,
      fill,
      stroke,
    };
  }

  return {
    id: `part-${Math.random().toString(36).slice(2, 8)}`,
    kind: 'polygon',
    role,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    points: shape.points.map((v) => Math.round(v * 10) / 10),
    rotation: 0,
    fill,
    stroke,
  };
}

/**
 * Konvertiert ein platziertes Betriebsmittel (inkl. Skalierung, Spiegelung, Position & Drehung)
 * in Welt-Koordinaten-ShapeParts (für Kombinationen beim Speichern in die Bibliothek).
 */
export function convertPlacedItemToWorldShapeParts(
  template: EquipmentTemplate,
  item: PlacedItem,
): ShapePart[] {
  const effParts = getItemEffectiveParts(template, item);
  const rad = (item.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  return effParts.map((p) => {
    if ((p.kind === 'polygon' || p.kind === 'line') && p.points && p.points.length >= 4) {
      const tPts = getPolygonTransformedPoints(p);
      const worldPts: number[] = [];
      for (let i = 0; i < tPts.length; i += 2) {
        const lx = tPts[i];
        const ly = tPts[i + 1];
        worldPts.push(
          Math.round((item.x + lx * cos - ly * sin) * 10) / 10,
          Math.round((item.y + lx * sin + ly * cos) * 10) / 10,
        );
      }
      return {
        ...p,
        id: `part-${Math.random().toString(36).slice(2, 8)}`,
        x: 0,
        y: 0,
        rotation: 0,
        points: worldPts,
      };
    }

    const lcx = p.x + p.width / 2;
    const lcy = p.y + p.height / 2;
    const wcx = item.x + lcx * cos - lcy * sin;
    const wcy = item.y + lcx * sin + lcy * cos;
    const totalRot = (((p.rotation ?? 0) + item.rotation) % 360 + 360) % 360;

    return {
      ...p,
      id: `part-${Math.random().toString(36).slice(2, 8)}`,
      x: Math.round((wcx - p.width / 2) * 10) / 10,
      y: Math.round((wcy - p.height / 2) * 10) / 10,
      rotation: totalRot,
    };
  });
}

/**
 * Zerlegt einen Welt-ShapePart in eine frei bearbeitbare Form (FreePolygon) auf dem Plan.
 */
export function convertWorldShapePartToFreePolygon(
  part: ShapePart,
  layerId: string,
  id: string,
): FreePolygon {
  const isClear = part.role === 'clearance';
  if ((part.kind === 'polygon' || part.kind === 'line') && part.points && part.points.length >= 4) {
    const tPts = getPolygonTransformedPoints(part);
    return {
      id,
      layerId,
      kind: 'polygon',
      role: part.role,
      points: tPts.map((v) => Math.round(v)),
      closed: true,
      fill: part.fill,
      fillOpacity: isClear ? 0.22 : 0.92,
      stroke: part.stroke,
      strokeWidthMm: 35,
      dashed: isClear,
      hatched: false,
    };
  }

  return {
    id,
    layerId,
    kind: part.kind === 'circle' ? 'circle' : 'rect',
    role: part.role,
    points: [],
    x: Math.round(part.x + part.width / 2),
    y: Math.round(part.y + part.height / 2),
    width: Math.max(50, Math.round(part.width)),
    height: Math.max(50, Math.round(part.height)),
    rotation: part.rotation ?? 0,
    closed: true,
    fill: part.fill,
    fillOpacity: isClear ? 0.22 : 0.92,
    stroke: part.stroke,
    strokeWidthMm: 35,
    dashed: isClear,
    hatched: false,
  };
}
