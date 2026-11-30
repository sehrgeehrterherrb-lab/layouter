import { jsPDF } from 'jspdf';
import type {
  CropRectMm,
  EquipmentTemplate,
  FreePolygon,
  Project,
} from '../types/layout';
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getPartsBounds,
  getPolygonTransformedPoints,
  getWorldBoundsForParts,
} from './geometry';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  getLayerEffectiveOpacity,
  getLayerZOrderMap,
  isLayerEffectivelyVisible,
} from './layerTree';
import { formatLengthMm, formatSmartMm } from './units';
import { computeSingleZoneStats, renderRasterZoneToOffscreenCanvas } from './zoneCanvas';
import {
  estimateAnnotationBoxHeightMm,
  resolveFontFamilyCss,
} from '../components/AnnotationShape';

export type PaperFormat = 'a4' | 'a3';
export type PaperOrientation = 'landscape' | 'portrait';
export type ScaleMode = 'fit' | 50 | 100 | 150 | 200 | 250 | 500;

export interface ExportOptions {
  paperFormat: PaperFormat;
  orientation: PaperOrientation;
  scaleMode: ScaleMode;
  cropMode: 'all' | 'custom';
  cropRect: CropRectMm | null;
  includeFloorPlan: boolean;
  includeZones: boolean;
  includeClearance: boolean;
  includeDimensions: boolean;
  includeGrid: boolean;
  includeTitleBlock: boolean;
  includeLegend: boolean;
  title: string;
  location: string;
  author: string;
  planNote: string;
}

export interface LegendEquipmentEntry {
  templateId: string;
  name: string;
  category: string;
  dimsText: string;
  fill: string;
  stroke: string;
  count: number;
}

export interface LegendZoneEntry {
  id: string;
  name: string;
  layerName: string;
  color: string;
  areaSqm: number;
}

export interface LegendWorkstationEntry {
  id: string;
  name: string;
  layerName: string;
  itemCount: number;
  summary: string;
}

export interface ExportLegendData {
  equipment: LegendEquipmentEntry[];
  zones: LegendZoneEntry[];
  workstations: LegendWorkstationEntry[];
  totalItems: number;
  activeVariantNames: string[];
}

export interface SheetGeometry {
  paperW: number;
  paperH: number;
  margin: number;
  titleBlockH: number;
  legendW: number;
  mapBox: { x: number; y: number; width: number; height: number };
  scaleDenom: number;
  worldViewRect: CropRectMm;
  cropExceedsFixedScale: boolean;
}

export function getPaperSizeMm(format: PaperFormat, orientation: PaperOrientation): { w: number; h: number } {
  const shortSide = format === 'a3' ? 297 : 210;
  const longSide = format === 'a3' ? 420 : 297;
  return orientation === 'landscape'
    ? { w: longSide, h: shortSide }
    : { w: shortSide, h: longSide };
}

/**
 * Ermittelt automatisch den sinnvollen Gesamt-Bereich (in mm) aller sichtbaren Inhalte.
 */
export function computeAutoContentBoundsMm(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  options: Pick<ExportOptions, 'includeFloorPlan' | 'includeZones' | 'includeDimensions'>,
): CropRectMm {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const expand = (x1: number, y1: number, x2: number, y2: number) => {
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return;
    minX = Math.min(minX, x1, x2);
    minY = Math.min(minY, y1, y2);
    maxX = Math.max(maxX, x1, x2);
    maxY = Math.max(maxY, y1, y2);
  };

  // Grundriss-Bild
  const fp = project.floorPlan;
  if (
    options.includeFloorPlan &&
    isLayerEffectivelyVisible(ROOT_FLOORPLAN_LAYER_ID, project.layers) &&
    fp.imageDataUrl &&
    fp.imageWidthPx &&
    fp.imageHeightPx &&
    fp.pxPerMm
  ) {
    const wMm = fp.imageWidthPx / fp.pxPerMm;
    const hMm = fp.imageHeightPx / fp.pxPerMm;
    expand(fp.offsetX, fp.offsetY, fp.offsetX + wMm, fp.offsetY + hMm);
  }

  // Sichtbare Objekte (inkl. skalierter Bauelemente)
  for (const it of project.items) {
    if (!isLayerEffectivelyVisible(it.layerId, project.layers)) continue;
    const tpl = resolveTemplate(it.templateId);
    if (!tpl) continue;
    const effParts = getItemEffectiveParts(tpl, it);
    const b = getWorldBoundsForParts(effParts, it.x, it.y, it.rotation);
    expand(b.minX, b.minY, b.maxX, b.maxY);
  }

  // Sichtbare freie Formen (Rechtecke, Kreise & Polygone)
  for (const poly of project.polygons ?? []) {
    if (!isLayerEffectivelyVisible(poly.layerId, project.layers)) continue;
    const m = getFreeShapeMetrics(poly);
    expand(m.minX, m.minY, m.maxX, m.maxY);
  }

  // Sichtbare Zonen (rein über Ebenen-Sichtbarkeit!)
  if (options.includeZones) {
    const cs = project.zones.cellSizeMm;
    for (const z of project.zones.definitions) {
      if (!isLayerEffectivelyVisible(z.layerId, project.layers)) continue;
      if (z.smoothedPolygons && z.smoothedPolygons.length > 0 && (z.smoothLevel ?? 0) > 0) {
        for (const flat of z.smoothedPolygons) {
          for (let i = 0; i < flat.length; i += 2) {
            expand(flat[i], flat[i + 1], flat[i], flat[i + 1]);
          }
        }
      } else {
        for (const key of z.cells) {
          const comma = key.indexOf(',');
          if (comma === -1) continue;
          const gx = Number(key.slice(0, comma));
          const gy = Number(key.slice(comma + 1));
          expand(gx * cs, gy * cs, (gx + 1) * cs, (gy + 1) * cs);
        }
      }
    }
  }

  // Sichtbare Maßlinien
  if (options.includeDimensions) {
    for (const d of project.dimensions) {
      if (!isLayerEffectivelyVisible(d.layerId, project.layers)) continue;
      expand(d.x1, d.y1, d.x2, d.y2);
    }
  }

  // Sichtbare Beschriftungen / Kommentare
  for (const a of project.annotations ?? []) {
    if (!isLayerEffectivelyVisible(a.layerId, project.layers)) continue;
    const h = estimateAnnotationBoxHeightMm(a);
    expand(a.x - a.width / 2, a.y - h / 2, a.x + a.width / 2, a.y + h / 2);
    if (a.kind === 'callout' && a.pointerX !== undefined && a.pointerY !== undefined) {
      expand(a.pointerX, a.pointerY, a.pointerX, a.pointerY);
    }
  }

  if (!Number.isFinite(minX) || maxX - minX < 100 || maxY - minY < 100) {
    return { x: 0, y: 0, width: 15000, height: 10000 };
  }

  const w = maxX - minX;
  const h = maxY - minY;
  const pad = Math.max(400, Math.round(Math.max(w, h) * 0.04));
  return {
    x: Math.round(minX - pad),
    y: Math.round(minY - pad),
    width: Math.round(w + pad * 2),
    height: Math.round(h + pad * 2),
  };
}

/**
 * Berechnet die automatische Legende & Stückliste für den gewählten Ausschnitt.
 */
export function computeExportLegendData(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  worldRect: CropRectMm,
  options: Pick<ExportOptions, 'includeZones'>,
): ExportLegendData {
  const layerMap = new Map(project.layers.map((l) => [l.id, l]));
  const inRect = (x: number, y: number, pad = 200) =>
    x >= worldRect.x - pad &&
    x <= worldRect.x + worldRect.width + pad &&
    y >= worldRect.y - pad &&
    y <= worldRect.y + worldRect.height + pad;

  // Betriebsmittel im Ausschnitt zählen
  const eqMap = new Map<string, LegendEquipmentEntry>();
  let totalItems = 0;

  for (const it of project.items) {
    if (!isLayerEffectivelyVisible(it.layerId, project.layers)) continue;
    if (!inRect(it.x, it.y, 400)) continue;
    const tpl = resolveTemplate(it.templateId);
    if (!tpl) continue;
    // Bauelemente (Wände, Türen, Fenster, Säulen, Tore) gehören nicht in die Betriebsmittel-Stückliste
    if (tpl.category === 'Bauelemente') continue;
    totalItems += 1;

    const existing = eqMap.get(tpl.id);
    if (existing) {
      existing.count += 1;
    } else {
      const bodyParts = tpl.parts.filter((p) => p.role === 'body');
      const refParts = bodyParts.length > 0 ? bodyParts : tpl.parts;
      const b = getPartsBounds(refParts);
      const firstBody = refParts[0];
      eqMap.set(tpl.id, {
        templateId: tpl.id,
        name: tpl.name,
        category: tpl.category,
        dimsText: `${formatSmartMm(b.width)} × ${formatSmartMm(b.height)}`,
        fill: firstBody?.fill ?? '#cbd5e1',
        stroke: firstBody?.stroke ?? '#334155',
        count: 1,
      });
    }
  }

  const equipment = Array.from(eqMap.values()).sort((a, b) =>
    a.category === b.category ? b.count - a.count : a.category.localeCompare(b.category, 'de'),
  );

  // Sichtbare Zonen im Ausschnitt (rein über Ebenen-Sichtbarkeit)
  const zones: LegendZoneEntry[] = [];
  if (options.includeZones) {
    for (const z of project.zones.definitions) {
      if (!isLayerEffectivelyVisible(z.layerId, project.layers)) continue;
      const stats = computeSingleZoneStats(z, project.zones.cellSizeMm);
      if (stats.areaSqm <= 0.01) continue;
      if (!inRect(stats.centroidXMm, stats.centroidYMm, Math.max(worldRect.width, worldRect.height) * 0.5)) {
        continue;
      }
      zones.push({
        id: z.id,
        name: z.name,
        layerName: layerMap.get(z.layerId)?.name ?? '',
        color: z.color,
        areaSqm: stats.areaSqm,
      });
    }
  }

  // Sichtbare Arbeitsplätze
  const workstations: LegendWorkstationEntry[] = [];
  for (const ws of project.workstations) {
    if (!isLayerEffectivelyVisible(ws.layerId, project.layers)) continue;
    const wsItems = project.items.filter((it) => ws.itemIds.includes(it.id));
    if (wsItems.length === 0) continue;
    const cx = wsItems.reduce((s, i) => s + i.x, 0) / wsItems.length;
    const cy = wsItems.reduce((s, i) => s + i.y, 0) / wsItems.length;
    if (!inRect(cx, cy, 400)) continue;

    const counts = new Map<string, number>();
    for (const it of wsItems) {
      const name = resolveTemplate(it.templateId)?.name ?? 'Objekt';
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const summary = Array.from(counts.entries())
      .map(([n, c]) => `${c}× ${n}`)
      .join(', ');

    workstations.push({
      id: ws.id,
      name: ws.name,
      layerName: layerMap.get(ws.layerId)?.name ?? '',
      itemCount: wsItems.length,
      summary,
    });
  }

  // Aktive sichtbare Top-Level-Varianten für Titelblock
  const activeVariantNames = project.layers
    .filter((l) => l.parentId === ROOT_FLOORPLAN_LAYER_ID && l.visible)
    .sort((a, b) => a.order - b.order)
    .map((l) => l.name);

  return { equipment, zones, workstations, totalItems, activeVariantNames };
}

/**
 * Berechnet exakte Blatt-Aufteilung (in Papier-Millimetern) und Druckmaßstab.
 */
export function computeSheetGeometry(
  options: ExportOptions,
  targetCropRect: CropRectMm,
): SheetGeometry {
  const { w: paperW, h: paperH } = getPaperSizeMm(options.paperFormat, options.orientation);
  const margin = 10;
  const titleBlockH = options.includeTitleBlock ? 22 : 0;
  const legendW = options.includeLegend ? (options.paperFormat === 'a3' ? 68 : 54) : 0;

  const innerW = paperW - margin * 2;
  const innerH = paperH - margin * 2;

  const mapBox = {
    x: margin,
    y: margin,
    width: innerW - (legendW > 0 ? legendW + 3 : 0),
    height: innerH - (titleBlockH > 0 ? titleBlockH + 3 : 0),
  };

  const fitDenom = Math.max(
    targetCropRect.width / mapBox.width,
    targetCropRect.height / mapBox.height,
  );

  let scaleDenom: number;
  let cropExceedsFixedScale = false;

  if (options.scaleMode === 'fit') {
    scaleDenom = Math.max(1, fitDenom);
  } else {
    scaleDenom = options.scaleMode;
    cropExceedsFixedScale = fitDenom > scaleDenom * 1.01;
  }

  // Exakter realer Welt-Ausschnitt, der in mapBox bei scaleDenom sichtbar ist (zentriert auf targetCropRect)
  const viewWorldW = mapBox.width * scaleDenom;
  const viewWorldH = mapBox.height * scaleDenom;
  const cx = targetCropRect.x + targetCropRect.width / 2;
  const cy = targetCropRect.y + targetCropRect.height / 2;

  const worldViewRect: CropRectMm = {
    x: cx - viewWorldW / 2,
    y: cy - viewWorldH / 2,
    width: viewWorldW,
    height: viewWorldH,
  };

  return {
    paperW,
    paperH,
    margin,
    titleBlockH,
    legendW,
    mapBox,
    scaleDenom,
    worldViewRect,
    cropExceedsFixedScale,
  };
}

/**
 * Wählt eine hübsche runde Länge für den grafischen Maßstabsbalken (z. B. 1 m, 2 m, 5 m, 10 m).
 */
function pickNiceScaleBar(scaleDenom: number, maxPaperWidthMm: number): {
  realMeters: number;
  paperWidthMm: number;
  segments: number;
} {
  const candidatesM = [0.5, 1, 2, 4, 5, 10, 20, 25, 50, 100];
  let chosen = candidatesM[0];
  for (const m of candidatesM) {
    const paperMm = (m * 1000) / scaleDenom;
    if (paperMm <= maxPaperWidthMm && paperMm >= 18) {
      chosen = m;
    } else if (paperMm < 18) {
      chosen = m;
    }
  }
  const paperWidthMm = (chosen * 1000) / scaleDenom;
  const segments = chosen === 5 || chosen === 25 ? 5 : 4;
  return { realMeters: chosen, paperWidthMm, segments };
}

/**
 * Lädt das Grundriss-DataURL-Bild asynchron in ein HTMLImageElement.
 */
export function loadImageAsync(dataUrl: string | undefined): Promise<HTMLImageElement | null> {
  if (!dataUrl) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Hochauflösender Millimeter-zu-Canvas2D-Renderer für den eigentlichen Stellplan-Ausschnitt.
 * Wird sowohl für PDF (300 DPI), PNG als auch die Live-Vorschau verwendet.
 */
export function renderPlanViewportToCanvas(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  floorPlanImg: HTMLImageElement | null,
  worldViewRect: CropRectMm,
  pixelW: number,
  pixelH: number,
  options: ExportOptions,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(100, Math.round(pixelW));
  canvas.height = Math.max(100, Math.round(pixelH));
  const ctx = canvas.getContext('2d')!;

  // Weißes Zeichenpapier
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const pxPerMm = canvas.width / worldViewRect.width;
  const toX = (xMm: number) => (xMm - worldViewRect.x) * pxPerMm;
  const toY = (yMm: number) => (yMm - worldViewRect.y) * pxPerMm;
  // Basisfaktor für Strichstärken & Schriften relativ zur Bildbreite (skaliert sauber von Vorschau bis 300-DPI-A3)
  const uiUnit = canvas.width / 1000;

  // 1. Optionales dezentes Meterraster
  if (options.includeGrid) {
    let stepMm = 1000;
    if (worldViewRect.width > 60000) stepMm = 5000;
    else if (worldViewRect.width > 30000) stepMm = 2000;

    ctx.save();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = Math.max(0.6, uiUnit * 0.7);
    const startX = Math.floor(worldViewRect.x / stepMm) * stepMm;
    const endX = worldViewRect.x + worldViewRect.width;
    const startY = Math.floor(worldViewRect.y / stepMm) * stepMm;
    const endY = worldViewRect.y + worldViewRect.height;

    ctx.beginPath();
    for (let x = startX; x <= endX; x += stepMm) {
      const px = toX(x);
      ctx.moveTo(px, 0);
      ctx.lineTo(px, canvas.height);
    }
    for (let y = startY; y <= endY; y += stepMm) {
      const py = toY(y);
      ctx.moveTo(0, py);
      ctx.lineTo(canvas.width, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 2. Grundriss (Bild & skizzierte Räume)
  const fp = project.floorPlan;
  const fpLayerVisible =
    options.includeFloorPlan &&
    isLayerEffectivelyVisible(ROOT_FLOORPLAN_LAYER_ID, project.layers);

  if (
    fpLayerVisible &&
    floorPlanImg &&
    fp.imageWidthPx &&
    fp.imageHeightPx &&
    fp.pxPerMm
  ) {
    const fpWMm = fp.imageWidthPx / fp.pxPerMm;
    const fpHMm = fp.imageHeightPx / fp.pxPerMm;
    ctx.save();
    ctx.globalAlpha = fp.opacity;
    ctx.drawImage(
      floorPlanImg,
      toX(fp.offsetX),
      toY(fp.offsetY),
      fpWMm * pxPerMm,
      fpHMm * pxPerMm,
    );
    ctx.restore();
  }

  const layerZOrder = getLayerZOrderMap(project.layers);

  const drawFreePolygon = (poly: FreePolygon) => {
    const kind = poly.kind ?? 'polygon';
    const layerOp = getLayerEffectiveOpacity(poly.layerId, project.layers);
    const strokePx = Math.max(1.2, poly.strokeWidthMm * pxPerMm);

    if (kind === 'rect' || kind === 'circle') {
      const cx = poly.x ?? 0;
      const cy = poly.y ?? 0;
      const w = Math.max(10, poly.width ?? 1000);
      const h = Math.max(10, poly.height ?? 1000);
      const rot = poly.rotation ?? 0;
      const wPx = w * pxPerMm;
      const hPx = h * pxPerMm;

      ctx.save();
      ctx.translate(toX(cx), toY(cy));
      if (rot) ctx.rotate((rot * Math.PI) / 180);

      ctx.beginPath();
      if (kind === 'circle') {
        ctx.ellipse(0, 0, Math.max(0.5, wPx / 2), Math.max(0.5, hPx / 2), 0, 0, Math.PI * 2);
      } else {
        ctx.rect(-wPx / 2, -hPx / 2, wPx, hPx);
      }

      if (poly.fill) {
        ctx.globalAlpha = poly.fillOpacity * layerOp;
        ctx.fillStyle = poly.fill;
        ctx.fill();
      }

      if (poly.hatched) {
        ctx.save();
        ctx.clip();
        const stepPx = Math.max(6, 250 * pxPerMm);
        const span = wPx + hPx;
        ctx.beginPath();
        for (let d = -span; d <= span; d += stepPx) {
          ctx.moveTo(-wPx / 2 + d, -hPx / 2);
          ctx.lineTo(-wPx / 2 + d - hPx, hPx / 2);
        }
        ctx.strokeStyle = poly.stroke;
        ctx.globalAlpha = 0.32 * layerOp;
        ctx.lineWidth = Math.max(1, uiUnit * 1.1);
        ctx.stroke();
        ctx.restore();
      }

      ctx.globalAlpha = layerOp;
      ctx.strokeStyle = poly.stroke;
      ctx.lineWidth = strokePx;
      ctx.lineJoin = 'round';
      if (poly.dashed) {
        ctx.setLineDash([Math.max(5, uiUnit * 6), Math.max(3, uiUnit * 4)]);
      }
      ctx.stroke();

      if (poly.label && poly.label.trim()) {
        if (rot) ctx.rotate((-rot * Math.PI) / 180);
        ctx.setLineDash([]);
        const fontSize = Math.max(9, uiUnit * 12);
        ctx.font = `700 ${fontSize}px "Segoe UI", Roboto, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(2, uiUnit * 2.8);
        ctx.strokeStyle = '#ffffff';
        ctx.strokeText(poly.label, 0, 0);
        ctx.fillStyle = poly.labelColor || poly.stroke;
        ctx.fillText(poly.label, 0, 0);
      }
      ctx.restore();
      return;
    }

    const pts = poly.points;
    if (pts.length < 4) return;
    const m = getFreeShapeMetrics(poly);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(toX(pts[0]), toY(pts[1]));
    for (let i = 2; i < pts.length; i += 2) {
      ctx.lineTo(toX(pts[i]), toY(pts[i + 1]));
    }
    if (poly.closed) ctx.closePath();

    if (poly.closed && poly.fill) {
      ctx.globalAlpha = poly.fillOpacity * layerOp;
      ctx.fillStyle = poly.fill;
      ctx.fill();
    }

    if (poly.closed && poly.hatched && pts.length >= 6) {
      ctx.save();
      ctx.clip();
      const stepMm = Math.max(250, 14 / pxPerMm);
      const span = m.maxX - m.minX + (m.maxY - m.minY);
      ctx.beginPath();
      for (let d = -span; d <= span; d += stepMm) {
        const x1 = m.minX + d;
        const y1 = m.minY;
        const x2 = x1 - (m.maxY - m.minY);
        const y2 = m.maxY;
        ctx.moveTo(toX(x1), toY(y1));
        ctx.lineTo(toX(x2), toY(y2));
      }
      ctx.strokeStyle = poly.stroke;
      ctx.globalAlpha = 0.32 * layerOp;
      ctx.lineWidth = Math.max(1, uiUnit * 1.1);
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalAlpha = layerOp;
    ctx.strokeStyle = poly.stroke;
    ctx.lineWidth = strokePx;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (poly.dashed) {
      ctx.setLineDash([Math.max(5, uiUnit * 6), Math.max(3, uiUnit * 4)]);
    }
    ctx.stroke();

    if (poly.label && poly.label.trim()) {
      ctx.setLineDash([]);
      const fontSize = Math.max(9, uiUnit * 12);
      ctx.font = `700 ${fontSize}px "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, uiUnit * 2.8);
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(poly.label, toX(m.centerX), toY(m.centerY));
      ctx.fillStyle = poly.labelColor || poly.stroke;
      ctx.fillText(poly.label, toX(m.centerX), toY(m.centerY));
    }
    ctx.restore();
  };

  const visiblePolygons = (project.polygons ?? [])
    .filter(
      (p) =>
        isLayerEffectivelyVisible(p.layerId, project.layers) &&
        (p.role !== 'clearance' || options.includeClearance),
    )
    .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0));

  // Grundriss-Polygone hinter Zonen & Betriebsmitteln rendern
  for (const poly of visiblePolygons) {
    if (poly.layerId === ROOT_FLOORPLAN_LAYER_ID) {
      drawFreePolygon(poly);
    }
  }

  // 3. Ebenen-gebundene Zonen (rein über Ebenen-Sichtbarkeit!)
  const visibleZones = options.includeZones
    ? project.zones.definitions
        .filter((z) => isLayerEffectivelyVisible(z.layerId, project.layers))
        .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0))
    : [];

  const zonesOpacity = project.zones.opacity ?? 0.38;
  for (const z of visibleZones) {
    const layerOp = getLayerEffectiveOpacity(z.layerId, project.layers);
    const isSmoothed =
      Boolean(z.smoothedPolygons && z.smoothedPolygons.length > 0) && (z.smoothLevel ?? 0) > 0;

    if (isSmoothed && z.smoothedPolygons) {
      ctx.save();
      ctx.beginPath();
      for (const flat of z.smoothedPolygons) {
        if (flat.length < 6) continue;
        ctx.moveTo(toX(flat[0]), toY(flat[1]));
        for (let i = 2; i < flat.length; i += 2) {
          ctx.lineTo(toX(flat[i]), toY(flat[i + 1]));
        }
        ctx.closePath();
      }
      ctx.globalAlpha = zonesOpacity * layerOp;
      ctx.fillStyle = z.color;
      ctx.fill('evenodd');

      ctx.globalAlpha = Math.min(1, (zonesOpacity + 0.45) * layerOp);
      ctx.strokeStyle = z.color;
      ctx.lineWidth = Math.max(1.2, uiUnit * 1.8);
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    } else {
      const raster = renderRasterZoneToOffscreenCanvas(z, project.zones.cellSizeMm);
      if (raster) {
        ctx.save();
        ctx.globalAlpha = zonesOpacity * layerOp;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          raster.canvas,
          toX(raster.originXMm),
          toY(raster.originYMm),
          raster.widthMm * pxPerMm,
          raster.heightMm * pxPerMm,
        );
        ctx.restore();
      }
    }
  }

  // 4. Sichtbare Arbeitsplatz-Umrandungen
  const visibleItems = project.items
    .filter((it) => isLayerEffectivelyVisible(it.layerId, project.layers))
    .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0));

  const visibleWorkstations = project.workstations
    .filter((ws) => isLayerEffectivelyVisible(ws.layerId, project.layers))
    .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0))
    .map((ws) => {
      const wsItems = visibleItems.filter((it) => ws.itemIds.includes(it.id));
      if (wsItems.length === 0) return null;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const it of wsItems) {
        const tpl = resolveTemplate(it.templateId);
        if (!tpl) continue;
        const effParts = getItemEffectiveParts(tpl, it);
        const body = effParts.filter((p) => p.role === 'body');
        const b = getWorldBoundsForParts(body.length > 0 ? body : effParts, it.x, it.y, it.rotation);
        minX = Math.min(minX, b.minX);
        minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
      }
      if (!Number.isFinite(minX)) return null;
      return {
        ws,
        minX,
        minY,
        maxX,
        maxY,
        centerX: (minX + maxX) / 2,
        centerY: (minY + maxY) / 2,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  for (const w of visibleWorkstations) {
    if (!w.ws.showBorder) continue;
    const pad = 120;
    ctx.save();
    ctx.fillStyle = 'rgba(100, 116, 139, 0.04)';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = Math.max(0.9, uiUnit * 1.0);
    ctx.setLineDash([uiUnit * 6, uiUnit * 4]);
    const rx = toX(w.minX - pad);
    const ry = toY(w.minY - pad);
    const rw = (w.maxX - w.minX + pad * 2) * pxPerMm;
    const rh = (w.maxY - w.minY + pad * 2) * pxPerMm;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
  }

  // 5. Platzierte Betriebsmittel & Bauelemente (in exakter Z-Reihenfolge)
  for (const it of visibleItems) {
    const tpl = resolveTemplate(it.templateId);
    if (!tpl) continue;
    const layerOp = getLayerEffectiveOpacity(it.layerId, project.layers);

    const effParts = getItemEffectiveParts(tpl, it);
    const sortedParts = [...effParts].sort((a, b) =>
      a.role === 'clearance' && b.role === 'body' ? -1 : 1,
    );

    ctx.save();
    ctx.translate(toX(it.x), toY(it.y));
    ctx.rotate((it.rotation * Math.PI) / 180);

    for (const p of sortedParts) {
      const isClear = p.role === 'clearance';
      if (isClear && !options.includeClearance) continue;

      if (p.kind === 'polygon' && p.points && p.points.length >= 6) {
        const polyPts = getPolygonTransformedPoints(p);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(polyPts[0] * pxPerMm, polyPts[1] * pxPerMm);
        for (let i = 2; i < polyPts.length; i += 2) {
          ctx.lineTo(polyPts[i] * pxPerMm, polyPts[i + 1] * pxPerMm);
        }
        ctx.closePath();
        ctx.globalAlpha = (isClear ? 0.22 : 0.94) * layerOp;
        ctx.fillStyle = p.fill;
        ctx.fill();
        ctx.globalAlpha = (isClear ? 0.75 : 1) * layerOp;
        ctx.strokeStyle = p.stroke;
        ctx.lineWidth = Math.max(0.8, uiUnit * 1.1);
        if (isClear) ctx.setLineDash([uiUnit * 4.5, uiUnit * 3]);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const cx = (p.x + p.width / 2) * pxPerMm;
      const cy = (p.y + p.height / 2) * pxPerMm;
      const wPx = p.width * pxPerMm;
      const hPx = p.height * pxPerMm;

      ctx.save();
      ctx.translate(cx, cy);
      if (p.rotation) ctx.rotate((p.rotation * Math.PI) / 180);

      ctx.beginPath();
      if (p.kind === 'circle') {
        ctx.ellipse(0, 0, Math.max(0.5, wPx / 2), Math.max(0.5, hPx / 2), 0, 0, Math.PI * 2);
      } else {
        ctx.rect(-wPx / 2, -hPx / 2, wPx, hPx);
      }

      ctx.globalAlpha = (isClear ? 0.22 : 0.94) * layerOp;
      ctx.fillStyle = p.fill;
      ctx.fill();

      ctx.globalAlpha = (isClear ? 0.75 : 1) * layerOp;
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = Math.max(0.8, uiUnit * 1.1);
      if (isClear) ctx.setLineDash([uiUnit * 4.5, uiUnit * 3]);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // 5b. Freie Polygone auf Arbeits-/Varianten-Ebenen (z. B. Fluchtwege, Sperrflächen, Sonderformen)
  for (const poly of visiblePolygons) {
    if (poly.layerId !== ROOT_FLOORPLAN_LAYER_ID) {
      drawFreePolygon(poly);
    }
  }

  // Hilfsfunktion: Kästchenloser Text mit feinem weißem Halo
  const drawHaloText = (
    text: string,
    xPx: number,
    yPx: number,
    fontPx: number,
    color: string,
    fontFamily = 'system-ui, -apple-system, sans-serif',
    angleRad = 0,
  ) => {
    ctx.save();
    ctx.translate(xPx, yPx);
    if (angleRad) ctx.rotate(angleRad);
    ctx.font = `700 ${fontPx}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(2, fontPx * 0.28);
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };

  // 6. Zonen-Beschriftungen (reiner Text + m²)
  for (const z of visibleZones) {
    const stats = computeSingleZoneStats(z, project.zones.cellSizeMm);
    if (stats.areaSqm <= 0.01) continue;
    const offset = z.labelOffset ?? { x: 0, y: 0 };
    const lx = toX(stats.centroidXMm + offset.x);
    const ly = toY(stats.centroidYMm + offset.y);
    const titlePx = Math.max(10, uiUnit * 14);
    const subPx = Math.max(8, uiUnit * 10.5);
    drawHaloText(z.name, lx, ly - titlePx * 0.45, titlePx, '#1e293b');
    drawHaloText(
      `${stats.areaSqm.toFixed(1).replace('.', ',')} m²`,
      lx,
      ly + subPx * 0.65,
      subPx,
      '#334155',
      'ui-monospace, Consolas, monospace',
    );
  }

  // 7. Arbeitsplatz-Beschriftungen (kästchenlos!) + Einzel-Item-Beschriftungen (nur wenn ungruppiert!)
  for (const it of visibleItems) {
    if (it.groupId || !it.label || !it.label.trim()) continue;
    const fontPx = Math.max(8.5, uiUnit * 10.5);
    drawHaloText(it.label.trim(), toX(it.x), toY(it.y), fontPx, '#0f172a');
  }

  for (const w of visibleWorkstations) {
    const lx = toX(w.centerX + w.ws.labelOffset.x);
    const ly = toY(w.centerY + w.ws.labelOffset.y);
    const fontPx = Math.max(9.5, uiUnit * 12);
    drawHaloText(w.ws.name, lx, ly, fontPx, '#0f172a');
  }

  // 8. Technische Maßlinien für Handwerker (rein ebenengesteuert)
  if (options.includeDimensions) {
    for (const d of project.dimensions) {
      if (!isLayerEffectivelyVisible(d.layerId, project.layers)) continue;
      const x1 = toX(d.x1);
      const y1 = toY(d.y1);
      const x2 = toX(d.x2);
      const y2 = toY(d.y2);
      const lenPx = Math.hypot(x2 - x1, y2 - y1);
      const lenMm = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
      if (lenPx < 2 || lenMm < 10) continue;

      const ux = (x2 - x1) / lenPx;
      const uy = (y2 - y1) / lenPx;
      const nx = -uy;
      const ny = ux;

      const tickHalf = Math.max(4, uiUnit * 6.5);
      const slashHalf = Math.max(2.5, uiUnit * 4.2);
      const sx = (ux + nx) * 0.7071 * slashHalf;
      const sy = (uy + ny) * 0.7071 * slashHalf;

      const dimColor = d.color || '#0369a1';
      const dimOpacity = getLayerEffectiveOpacity(d.layerId, project.layers);
      ctx.save();
      ctx.globalAlpha = dimOpacity;
      ctx.strokeStyle = dimColor;
      ctx.lineWidth = Math.max(1, uiUnit * 1.4);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      // End-Ticks
      ctx.moveTo(x1 - nx * tickHalf, y1 - ny * tickHalf);
      ctx.lineTo(x1 + nx * tickHalf, y1 + ny * tickHalf);
      ctx.moveTo(x2 - nx * tickHalf, y2 - ny * tickHalf);
      ctx.lineTo(x2 + nx * tickHalf, y2 + ny * tickHalf);
      ctx.stroke();

      // 45°-Architektur-Schrägstriche
      ctx.lineWidth = Math.max(1.3, uiUnit * 1.8);
      ctx.beginPath();
      ctx.moveTo(x1 - sx, y1 - sy);
      ctx.lineTo(x1 + sx, y1 + sy);
      ctx.moveTo(x2 - sx, y2 - sy);
      ctx.lineTo(x2 + sx, y2 + sy);
      ctx.stroke();
      ctx.restore();

      let angleRad = Math.atan2(y2 - y1, x2 - x1);
      let flipNormal = 1;
      if (angleRad > Math.PI / 2 || angleRad <= -Math.PI / 2) {
        angleRad += Math.PI;
        flipNormal = -1;
      }
      const textOff = Math.max(8, uiUnit * 10);
      const tx = (x1 + x2) / 2 - nx * flipNormal * textOff;
      const ty = (y1 + y2) / 2 - ny * flipNormal * textOff;
      const labelTxt = d.label
        ? `${d.label}: ${formatSmartMm(lenMm)}`
        : formatSmartMm(lenMm);
      drawHaloText(
        labelTxt,
        tx,
        ty,
        Math.max(9, uiUnit * 11.5),
        dimColor,
        'ui-monospace, Consolas, monospace',
        angleRad,
      );
    }
  }

  // 9. Freie Beschriftungen, Kommentare & Sprechblasen (rein ebenengesteuert)
  const visibleAnnotations = (project.annotations ?? [])
    .filter((a) => isLayerEffectivelyVisible(a.layerId, project.layers))
    .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0));

  for (const ann of visibleAnnotations) {
    const layerOp = getLayerEffectiveOpacity(ann.layerId, project.layers);
    const boxHMm = estimateAnnotationBoxHeightMm(ann);
    const wPx = ann.width * pxPerMm;
    const hPx = boxHMm * pxPerMm;
    const cxPx = toX(ann.x);
    const cyPx = toY(ann.y);
    const hasBox = Boolean(ann.backgroundColor || (ann.borderColor && ann.borderWidth > 0));
    const fontPx = Math.max(8, ann.fontSizeMm * pxPerMm);
    const strokeW = ann.borderWidth > 0 ? Math.max(1, ann.borderWidth * uiUnit * 0.9) : 0;

    ctx.save();
    ctx.globalAlpha = layerOp;

    // Sprechblasen-Zeiger
    if (ann.kind === 'callout') {
      const pX = toX(ann.pointerX ?? ann.x - ann.width * 0.4);
      const pY = toY(ann.pointerY ?? ann.y + boxHMm * 0.8);
      const dx = pX - cxPx;
      const dy = pY - cyPx;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const nx = -dy / dist;
        const ny = dx / dist;
        const baseHalf = Math.min(wPx * 0.18, hPx * 0.35, fontPx * 0.85);
        ctx.beginPath();
        ctx.moveTo(cxPx + nx * baseHalf, cyPx + ny * baseHalf);
        ctx.lineTo(pX, pY);
        ctx.lineTo(cxPx - nx * baseHalf, cyPx - ny * baseHalf);
        ctx.closePath();
        ctx.fillStyle = ann.backgroundColor ?? '#ffffff';
        ctx.fill();
        ctx.strokeStyle = ann.borderColor ?? '#334155';
        ctx.lineWidth = Math.max(1, strokeW);
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    }

    // Box & Text
    ctx.translate(cxPx, cyPx);
    if (ann.rotation) ctx.rotate((ann.rotation * Math.PI) / 180);

    if (hasBox) {
      const r = Math.min(fontPx * 0.35, 10 * uiUnit);
      const bx = -wPx / 2;
      const by = -hPx / 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, wPx, hPx, r);
      if (ann.backgroundColor) {
        ctx.fillStyle = ann.backgroundColor;
        ctx.fill();
      }
      if (ann.borderColor && ann.borderWidth > 0) {
        ctx.strokeStyle = ann.borderColor;
        ctx.lineWidth = strokeW;
        ctx.stroke();
      }
    }

    const padX = hasBox ? fontPx * 0.5 : 0;
    const padY = hasBox ? fontPx * 0.4 : 0;
    const innerW = Math.max(fontPx * 2, wPx - padX * 2);
    const weight = ann.bold ? '700' : '400';
    const style = ann.italic ? 'italic' : 'normal';
    ctx.font = `${style} ${weight} ${fontPx}px ${resolveFontFamilyCss(ann.fontFamily)}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = ann.align;

    // Wortumbruch pro Absatz
    const wrappedLines: string[] = [];
    for (const para of (ann.text || '').split('\n')) {
      const words = para.split(' ');
      let current = '';
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width > innerW && current) {
          wrappedLines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      wrappedLines.push(current);
    }

    const lineH = fontPx * 1.25;
    const textX =
      ann.align === 'left'
        ? -wPx / 2 + padX
        : ann.align === 'right'
          ? wPx / 2 - padX
          : 0;
    const vAlign = ann.verticalAlign ?? 'middle';
    const totalTextH = Math.max(lineH, wrappedLines.length * lineH);
    const innerH = Math.max(lineH, hPx - padY * 2);
    let textY =
      vAlign === 'top'
        ? -hPx / 2 + padY
        : vAlign === 'bottom'
          ? hPx / 2 - padY - totalTextH
          : -hPx / 2 + padY + (innerH - totalTextH) / 2;

    for (const line of wrappedLines) {
      if (!ann.backgroundColor) {
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = Math.max(2, fontPx * 0.22);
        ctx.strokeText(line, textX, textY);
      }
      ctx.fillStyle = ann.textColor;
      ctx.fillText(line, textX, textY);
      textY += lineH;
    }

    ctx.restore();
  }

  return canvas;
}

/**
 * Rendert den KOMPLETTEN Druckbogen (Plan + Rahmen + Titelblock + Maßstabsbalken + Legende)
 * auf ein Canvas – ideal für die Live-Vorschau im Modal UND für hochauflösenden PNG-Export!
 */
export function renderCompleteSheetToCanvas(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  floorPlanImg: HTMLImageElement | null,
  options: ExportOptions,
  sheetPxWidth: number,
): { canvas: HTMLCanvasElement; geometry: SheetGeometry; legend: ExportLegendData } {
  const targetCrop =
    options.cropMode === 'custom' && options.cropRect
      ? options.cropRect
      : computeAutoContentBoundsMm(project, resolveTemplate, options);

  const geometry = computeSheetGeometry(options, targetCrop);
  const legend = computeExportLegendData(project, resolveTemplate, geometry.worldViewRect, options);

  const pxPerPaperMm = sheetPxWidth / geometry.paperW;
  const sheetPxH = Math.round(geometry.paperH * pxPerPaperMm);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sheetPxWidth);
  canvas.height = sheetPxH;
  const ctx = canvas.getContext('2d')!;

  const mm = (v: number) => v * pxPerPaperMm;

  // Papierhintergrund
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Plan-Ausschnitt rendern & einzeichnen
  const mapCanvas = renderPlanViewportToCanvas(
    project,
    resolveTemplate,
    floorPlanImg,
    geometry.worldViewRect,
    Math.round(mm(geometry.mapBox.width)),
    Math.round(mm(geometry.mapBox.height)),
    options,
  );
  ctx.drawImage(mapCanvas, mm(geometry.mapBox.x), mm(geometry.mapBox.y));

  // Rahmen um Plan-Zeichenfläche
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(1, mm(0.45));
  ctx.strokeRect(
    mm(geometry.mapBox.x),
    mm(geometry.mapBox.y),
    mm(geometry.mapBox.width),
    mm(geometry.mapBox.height),
  );

  // --- Rechte Legenden-Spalte ---
  if (options.includeLegend && geometry.legendW > 0) {
    const lx = geometry.mapBox.x + geometry.mapBox.width + 3;
    const ly = geometry.margin;
    const lw = geometry.legendW;
    const lh = geometry.mapBox.height;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(mm(lx), mm(ly), mm(lw), mm(lh));
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(1, mm(0.35));
    ctx.strokeRect(mm(lx), mm(ly), mm(lw), mm(lh));

    ctx.save();
    ctx.beginPath();
    ctx.rect(mm(lx), mm(ly), mm(lw), mm(lh));
    ctx.clip();

    // Legenden-Header
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(mm(lx), mm(ly), mm(lw), mm(7.5));
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${mm(3.2)}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText('LEGENDE', mm(lx + 2.5), mm(ly + 3.9));

    let curY = ly + 11;

    // Zonen in Legende
    if (legend.zones.length > 0) {
      ctx.fillStyle = '#475569';
      ctx.font = `700 ${mm(2.5)}px system-ui, sans-serif`;
      ctx.fillText('BEREICHE / ZONEN', mm(lx + 2.5), mm(curY));
      curY += 4.2;

      for (const z of legend.zones) {
        if (curY > ly + lh - 4) break;
        ctx.fillStyle = z.color;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(mm(lx + 2.5), mm(curY - 1.8), mm(4), mm(3.2));
        ctx.globalAlpha = 1;
        ctx.strokeStyle = z.color;
        ctx.lineWidth = Math.max(0.8, mm(0.3));
        ctx.strokeRect(mm(lx + 2.5), mm(curY - 1.8), mm(4), mm(3.2));

        ctx.fillStyle = '#0f172a';
        ctx.font = `600 ${mm(2.5)}px system-ui, sans-serif`;
        ctx.fillText(z.name.slice(0, 22), mm(lx + 8), mm(curY));

        ctx.fillStyle = '#475569';
        ctx.font = `600 ${mm(2.3)}px ui-monospace, monospace`;
        ctx.textAlign = 'right';
        ctx.fillText(`${z.areaSqm.toFixed(1).replace('.', ',')} m²`, mm(lx + lw - 2.2), mm(curY));
        ctx.textAlign = 'left';
        curY += 4.5;
      }
      curY += 2.5;
    }

    // Betriebsmittel in Legende
    if (legend.equipment.length > 0 && curY < ly + lh - 6) {
      ctx.fillStyle = '#475569';
      ctx.font = `700 ${mm(2.5)}px system-ui, sans-serif`;
      ctx.fillText(`BETRIEBSMITTEL (${legend.totalItems})`, mm(lx + 2.5), mm(curY));
      curY += 4.2;

      for (const eq of legend.equipment) {
        if (curY > ly + lh - 4) break;
        ctx.fillStyle = eq.fill;
        ctx.fillRect(mm(lx + 2.5), mm(curY - 1.8), mm(4), mm(3.2));
        ctx.strokeStyle = eq.stroke;
        ctx.lineWidth = Math.max(0.7, mm(0.28));
        ctx.strokeRect(mm(lx + 2.5), mm(curY - 1.8), mm(4), mm(3.2));

        ctx.fillStyle = '#0f172a';
        ctx.font = `600 ${mm(2.4)}px system-ui, sans-serif`;
        ctx.fillText(eq.name.slice(0, 20), mm(lx + 8), mm(curY - 0.5));
        ctx.fillStyle = '#64748b';
        ctx.font = `400 ${mm(2.0)}px ui-monospace, monospace`;
        ctx.fillText(eq.dimsText, mm(lx + 8), mm(curY + 2.0));

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 ${mm(2.5)}px ui-monospace, monospace`;
        ctx.textAlign = 'right';
        ctx.fillText(`${eq.count}×`, mm(lx + lw - 2.2), mm(curY));
        ctx.textAlign = 'left';
        curY += 5.8;
      }
      curY += 1.5;
    }

    // Arbeitsbereich-Hinweis in Legende
    if (options.includeClearance && curY < ly + lh - 5) {
      ctx.strokeStyle = '#d97706';
      ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
      ctx.lineWidth = Math.max(0.7, mm(0.25));
      ctx.setLineDash([mm(1), mm(0.7)]);
      ctx.fillRect(mm(lx + 2.5), mm(curY - 1.5), mm(4), mm(3));
      ctx.strokeRect(mm(lx + 2.5), mm(curY - 1.5), mm(4), mm(3));
      ctx.setLineDash([]);
      ctx.fillStyle = '#475569';
      ctx.font = `500 ${mm(2.2)}px system-ui, sans-serif`;
      ctx.fillText('Arbeits-/Bewegungsbereich', mm(lx + 8), mm(curY));
    }

    ctx.restore();
  }

  // --- Unterer Titelblock + Grafischer Maßstabsbalken ---
  if (options.includeTitleBlock && geometry.titleBlockH > 0) {
    const tx = geometry.margin;
    const ty = geometry.paperH - geometry.margin - geometry.titleBlockH;
    const tw = geometry.paperW - geometry.margin * 2;
    const th = geometry.titleBlockH;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(mm(tx), mm(ty), mm(tw), mm(th));
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(1, mm(0.45));
    ctx.strokeRect(mm(tx), mm(ty), mm(tw), mm(th));

    // Vertikale Trenner im Titelblock
    const col1W = tw * 0.44;
    const col2W = tw * 0.28;
    const col3X = tx + col1W + col2W;

    ctx.beginPath();
    ctx.moveTo(mm(tx + col1W), mm(ty));
    ctx.lineTo(mm(tx + col1W), mm(ty + th));
    ctx.moveTo(mm(col3X), mm(ty));
    ctx.lineTo(mm(col3X), mm(ty + th));
    ctx.stroke();

    // Spalte 1: Projektname, Standort, Notiz
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#64748b';
    ctx.font = `700 ${mm(2.1)}px system-ui, sans-serif`;
    ctx.fillText('STELLPLAN / BETRIEBS-LAYOUT', mm(tx + 3), mm(ty + 2.2));

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 ${mm(4.5)}px system-ui, sans-serif`;
    ctx.fillText((options.title || project.meta.name).slice(0, 42), mm(tx + 3), mm(ty + 5.8));

    const subLine = [
      options.location,
      legend.activeVariantNames.length > 0
        ? `Variante: ${legend.activeVariantNames.join(', ')}`
        : '',
      options.planNote,
    ]
      .filter(Boolean)
      .join('  ·  ');

    ctx.fillStyle = '#475569';
    ctx.font = `500 ${mm(2.5)}px system-ui, sans-serif`;
    ctx.fillText(subLine.slice(0, 68), mm(tx + 3), mm(ty + 13.8));

    // Spalte 2: Grafischer Maßstabsbalken
    const bar = pickNiceScaleBar(geometry.scaleDenom, col2W - 12);
    const barX = tx + col1W + (col2W - bar.paperWidthMm) / 2;
    const barY = ty + 11.2;
    const barH = 2.8;

    ctx.fillStyle = '#64748b';
    ctx.font = `700 ${mm(2.1)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `Maßstab  1 : ${Math.round(geometry.scaleDenom)}`,
      mm(tx + col1W + col2W / 2),
      mm(ty + 3.2),
    );

    const segW = bar.paperWidthMm / bar.segments;
    for (let i = 0; i < bar.segments; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#0f172a' : '#ffffff';
      ctx.fillRect(mm(barX + i * segW), mm(barY), mm(segW), mm(barH));
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = Math.max(0.6, mm(0.25));
      ctx.strokeRect(mm(barX + i * segW), mm(barY), mm(segW), mm(barH));
    }

    ctx.fillStyle = '#334155';
    ctx.font = `600 ${mm(2.2)}px ui-monospace, monospace`;
    ctx.textAlign = 'left';
    ctx.fillText('0', mm(barX), mm(barY + barH + 1.2));
    ctx.textAlign = 'right';
    const maxLabel =
      bar.realMeters < 1
        ? `${Math.round(bar.realMeters * 100)} cm`
        : `${bar.realMeters} m`;
    ctx.fillText(maxLabel, mm(barX + bar.paperWidthMm), mm(barY + barH + 1.2));

    // Spalte 3: Datum, Ersteller, Format
    const dateStr = new Date().toLocaleDateString('de-DE');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `500 ${mm(2.4)}px system-ui, sans-serif`;
    ctx.fillText(`Datum: ${dateStr}`, mm(col3X + 3), mm(ty + 3.2));
    ctx.fillText(
      `Format: DIN ${options.paperFormat.toUpperCase()} ${options.orientation === 'landscape' ? 'Quer' : 'Hoch'}`,
      mm(col3X + 3),
      mm(ty + 8.5),
    );
    if (options.author.trim()) {
      ctx.fillText(`Planer: ${options.author.trim().slice(0, 26)}`, mm(col3X + 3), mm(ty + 13.8));
    } else {
      ctx.fillText(
        `Ausschnitt: ${formatLengthMm(geometry.worldViewRect.width, 'm')} × ${formatLengthMm(geometry.worldViewRect.height, 'm')}`,
        mm(col3X + 3),
        mm(ty + 13.8),
      );
    }
  }

  return { canvas, geometry, legend };
}

function makeSafeFilename(base: string, ext: string): string {
  const clean =
    base
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9äöüß_-]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'stellplan';
  return `${clean}.${ext}`;
}

/**
 * Erzeugt ein maßstabsgetreues, druckfertiges PDF (DIN A4 / A3) mit Vektor-Titelblock,
 * grafischem Maßstabsbalken, automatischer Legende und hochauflösendem Planbild.
 */
export async function exportPlanToPdf(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  options: ExportOptions,
): Promise<void> {
  const floorPlanImg = await loadImageAsync(project.floorPlan.imageDataUrl);
  const targetCrop =
    options.cropMode === 'custom' && options.cropRect
      ? options.cropRect
      : computeAutoContentBoundsMm(project, resolveTemplate, options);

  const geometry = computeSheetGeometry(options, targetCrop);
  const legend = computeExportLegendData(project, resolveTemplate, geometry.worldViewRect, options);

  const pdf = new jsPDF({
    orientation: options.orientation,
    unit: 'mm',
    format: options.paperFormat,
    compress: true,
  });

  // Plan-Bild in ca. 240 DPI rendern (gestochen scharf, dabei schnelle Dateigröße)
  const dpi = options.paperFormat === 'a3' ? 210 : 250;
  const mapPxW = Math.round((geometry.mapBox.width / 25.4) * dpi);
  const mapPxH = Math.round((geometry.mapBox.height / 25.4) * dpi);

  const mapCanvas = renderPlanViewportToCanvas(
    project,
    resolveTemplate,
    floorPlanImg,
    geometry.worldViewRect,
    mapPxW,
    mapPxH,
    options,
  );
  const mapDataUrl = mapCanvas.toDataURL('image/png');
  pdf.addImage(
    mapDataUrl,
    'PNG',
    geometry.mapBox.x,
    geometry.mapBox.y,
    geometry.mapBox.width,
    geometry.mapBox.height,
    undefined,
    'FAST',
  );

  // Vektor-Rahmen um Plan
  pdf.setDrawColor(51, 65, 85);
  pdf.setLineWidth(0.45);
  pdf.rect(
    geometry.mapBox.x,
    geometry.mapBox.y,
    geometry.mapBox.width,
    geometry.mapBox.height,
  );

  // --- Vektor-Legende rechts ---
  if (options.includeLegend && geometry.legendW > 0) {
    const lx = geometry.mapBox.x + geometry.mapBox.width + 3;
    const ly = geometry.margin;
    const lw = geometry.legendW;
    const lh = geometry.mapBox.height;

    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(71, 85, 105);
    pdf.setLineWidth(0.35);
    pdf.rect(lx, ly, lw, lh, 'FD');

    pdf.setFillColor(30, 41, 59);
    pdf.rect(lx, ly, lw, 7.5, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.text('LEGENDE', lx + 2.5, ly + 5);

    let curY = ly + 12;

    if (legend.zones.length > 0) {
      pdf.setTextColor(71, 85, 105);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.text('BEREICHE / ZONEN', lx + 2.5, curY);
      curY += 4.2;

      for (const z of legend.zones) {
        if (curY > ly + lh - 4) break;
        const rgb = hexToRgb(z.color);
        pdf.setFillColor(rgb.r, rgb.g, rgb.b);
        pdf.setDrawColor(rgb.r, rgb.g, rgb.b);
        pdf.setLineWidth(0.25);
        pdf.rect(lx + 2.5, curY - 2.6, 3.8, 3, 'FD');

        pdf.setTextColor(15, 23, 42);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7);
        pdf.text(z.name.slice(0, 22), lx + 7.5, curY);

        pdf.setTextColor(71, 85, 105);
        pdf.setFont('courier', 'bold');
        pdf.setFontSize(6.8);
        pdf.text(`${z.areaSqm.toFixed(1).replace('.', ',')} m²`, lx + lw - 2.2, curY, {
          align: 'right',
        });
        curY += 4.6;
      }
      curY += 2.5;
    }

    if (legend.equipment.length > 0 && curY < ly + lh - 6) {
      pdf.setTextColor(71, 85, 105);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.text(`BETRIEBSMITTEL (${legend.totalItems})`, lx + 2.5, curY);
      curY += 4.4;

      for (const eq of legend.equipment) {
        if (curY > ly + lh - 4) break;
        const fRgb = hexToRgb(eq.fill);
        const sRgb = hexToRgb(eq.stroke);
        pdf.setFillColor(fRgb.r, fRgb.g, fRgb.b);
        pdf.setDrawColor(sRgb.r, sRgb.g, sRgb.b);
        pdf.setLineWidth(0.25);
        pdf.rect(lx + 2.5, curY - 2.6, 3.8, 3, 'FD');

        pdf.setTextColor(15, 23, 42);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7);
        pdf.text(eq.name.slice(0, 20), lx + 7.5, curY - 0.5);

        pdf.setTextColor(100, 116, 139);
        pdf.setFont('courier', 'normal');
        pdf.setFontSize(5.8);
        pdf.text(eq.dimsText, lx + 7.5, curY + 2.1);

        pdf.setTextColor(15, 23, 42);
        pdf.setFont('courier', 'bold');
        pdf.setFontSize(7.2);
        pdf.text(`${eq.count}x`, lx + lw - 2.2, curY, { align: 'right' });
        curY += 5.8;
      }
      curY += 1.5;
    }

    if (options.includeClearance && curY < ly + lh - 5) {
      pdf.setFillColor(254, 243, 199);
      pdf.setDrawColor(217, 119, 6);
      pdf.setLineWidth(0.25);
      pdf.rect(lx + 2.5, curY - 2.4, 3.8, 2.8, 'FD');
      pdf.setTextColor(71, 85, 105);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.text('Arbeits-/Bewegungsbereich', lx + 7.5, curY);
    }
  }

  // --- Vektor-Titelblock & grafischer Maßstabsbalken ---
  if (options.includeTitleBlock && geometry.titleBlockH > 0) {
    const tx = geometry.margin;
    const ty = geometry.paperH - geometry.margin - geometry.titleBlockH;
    const tw = geometry.paperW - geometry.margin * 2;
    const th = geometry.titleBlockH;

    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(51, 65, 85);
    pdf.setLineWidth(0.45);
    pdf.rect(tx, ty, tw, th, 'FD');

    const col1W = tw * 0.44;
    const col2W = tw * 0.28;
    const col3X = tx + col1W + col2W;

    pdf.line(tx + col1W, ty, tx + col1W, ty + th);
    pdf.line(col3X, ty, col3X, ty + th);

    // Spalte 1
    pdf.setTextColor(100, 116, 139);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.2);
    pdf.text('STELLPLAN / BETRIEBS-LAYOUT', tx + 3, ty + 4.5);

    pdf.setTextColor(15, 23, 42);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text((options.title || project.meta.name).slice(0, 42), tx + 3, ty + 10.5);

    const subLine = [
      options.location,
      legend.activeVariantNames.length > 0
        ? `Variante: ${legend.activeVariantNames.join(', ')}`
        : '',
      options.planNote,
    ]
      .filter(Boolean)
      .join('  |  ');

    pdf.setTextColor(71, 85, 105);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.text(subLine.slice(0, 68), tx + 3, ty + 17.2);

    // Spalte 2: Maßstab & grafischer Balken
    const bar = pickNiceScaleBar(geometry.scaleDenom, col2W - 12);
    const barX = tx + col1W + (col2W - bar.paperWidthMm) / 2;
    const barY = ty + 11;
    const barH = 2.8;

    pdf.setTextColor(71, 85, 105);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.text(`Maßstab  1 : ${Math.round(geometry.scaleDenom)}`, tx + col1W + col2W / 2, ty + 6, {
      align: 'center',
    });

    const segW = bar.paperWidthMm / bar.segments;
    pdf.setDrawColor(15, 23, 42);
    pdf.setLineWidth(0.25);
    for (let i = 0; i < bar.segments; i++) {
      if (i % 2 === 0) {
        pdf.setFillColor(15, 23, 42);
      } else {
        pdf.setFillColor(255, 255, 255);
      }
      pdf.rect(barX + i * segW, barY, segW, barH, 'FD');
    }

    pdf.setTextColor(51, 65, 85);
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(6.8);
    pdf.text('0', barX, barY + barH + 3.5);
    const maxLabel =
      bar.realMeters < 1
        ? `${Math.round(bar.realMeters * 100)} cm`
        : `${bar.realMeters} m`;
    pdf.text(maxLabel, barX + bar.paperWidthMm, barY + barH + 3.5, { align: 'right' });

    // Spalte 3: Metadaten
    const dateStr = new Date().toLocaleDateString('de-DE');
    pdf.setTextColor(71, 85, 105);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.text(`Datum: ${dateStr}`, col3X + 3, ty + 5.8);
    pdf.text(
      `Format: DIN ${options.paperFormat.toUpperCase()} ${options.orientation === 'landscape' ? 'Quer' : 'Hoch'}`,
      col3X + 3,
      ty + 11.2,
    );
    if (options.author.trim()) {
      pdf.text(`Planer: ${options.author.trim().slice(0, 26)}`, col3X + 3, ty + 16.6);
    } else {
      pdf.text(
        `Ausschnitt: ${formatLengthMm(geometry.worldViewRect.width, 'm')} x ${formatLengthMm(geometry.worldViewRect.height, 'm')}`,
        col3X + 3,
        ty + 16.6,
      );
    }
  }

  pdf.save(makeSafeFilename(options.title || project.meta.name, 'pdf'));
}

/**
 * Exportiert den kompletten Planbogen (oder reinen Plan) als hochauflösendes PNG.
 */
export async function exportPlanToPng(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  options: ExportOptions,
): Promise<void> {
  const floorPlanImg = await loadImageAsync(project.floorPlan.imageDataUrl);
  const targetPxW = options.paperFormat === 'a3' ? 3500 : 2600;
  const { canvas } = renderCompleteSheetToCanvas(
    project,
    resolveTemplate,
    floorPlanImg,
    options,
    targetPxW,
  );

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = makeSafeFilename(options.title || project.meta.name, 'png');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Exportiert eine Excel-fertige Stückliste (UTF-8 BOM, Semikolon-getrennt) für den gewählten Ausschnitt.
 */
export function exportBillOfMaterialsCsv(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  options: ExportOptions,
): void {
  const targetCrop =
    options.cropMode === 'custom' && options.cropRect
      ? options.cropRect
      : computeAutoContentBoundsMm(project, resolveTemplate, options);
  const geometry = computeSheetGeometry(options, targetCrop);
  const legend = computeExportLegendData(project, resolveTemplate, geometry.worldViewRect, options);

  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows: string[] = [];

  rows.push([esc('Stellplan'), esc(options.title || project.meta.name)].join(';'));
  rows.push([esc('Datum'), esc(new Date().toLocaleDateString('de-DE'))].join(';'));
  if (options.location) rows.push([esc('Standort'), esc(options.location)].join(';'));
  if (legend.activeVariantNames.length > 0) {
    rows.push([esc('Sichtbare Varianten'), esc(legend.activeVariantNames.join(', '))].join(';'));
  }
  rows.push('');

  rows.push(['Kategorie', 'Betriebsmittel', 'Maße (B × T)', 'Anzahl'].map(esc).join(';'));
  for (const eq of legend.equipment) {
    rows.push([eq.category, eq.name, eq.dimsText, eq.count].map(esc).join(';'));
  }
  rows.push(['', 'GESAMT', '', legend.totalItems].map(esc).join(';'));

  if (legend.workstations.length > 0) {
    rows.push('');
    rows.push(['Arbeitsplatz', 'Ebene', 'Teile', 'Bestandteile'].map(esc).join(';'));
    for (const ws of legend.workstations) {
      rows.push([ws.name, ws.layerName, ws.itemCount, ws.summary].map(esc).join(';'));
    }
  }

  if (legend.zones.length > 0) {
    rows.push('');
    rows.push(['Bereich / Zone', 'Ebene', 'Fläche (m²)'].map(esc).join(';'));
    for (const z of legend.zones) {
      rows.push(
        [z.name, z.layerName, z.areaSqm.toFixed(2).replace('.', ',')].map(esc).join(';'),
      );
    }
  }

  const blob = new Blob(['\uFEFF' + rows.join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = makeSafeFilename(`${options.title || project.meta.name}-stueckliste`, 'csv');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16) || 100,
      g: parseInt(cleaned[1] + cleaned[1], 16) || 116,
      b: parseInt(cleaned[2] + cleaned[2], 16) || 139,
    };
  }
  if (cleaned.length === 6) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16) || 0,
      g: parseInt(cleaned.slice(2, 4), 16) || 0,
      b: parseInt(cleaned.slice(4, 6), 16) || 0,
    };
  }
  return { r: 100, g: 116, b: 139 };
}
