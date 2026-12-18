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
import {
  buildProcessedFloorPlanSource,
  DEFAULT_FLOORPLAN_BW_THRESHOLD,
  type FloorPlanRenderMode,
} from './floorPlanFilter';
import {
  computeExportTypographyMetrics,
  type ExportLabelScale,
  type ExportTypographyMetrics,
} from './exportTypography';

export { computeExportTypographyMetrics, type ExportLabelScale, type ExportTypographyMetrics };

export type PaperFormat = 'a4' | 'a3';
export type PaperOrientation = 'landscape' | 'portrait';
export type ScaleMode = 'fit' | 50 | 100 | 150 | 200 | 250 | 500;
export type ExportStyle = 'color' | 'bw' | 'blueprint';

const BLUEPRINT_FONT_CSS = '"Consolas", "Courier New", ui-monospace, monospace';

export interface ExportOptions {
  paperFormat: PaperFormat;
  orientation: PaperOrientation;
  scaleMode: ScaleMode;
  exportStyle?: ExportStyle;
  /** Skalierungsfaktor für Plan-Beschriftungen (0 = Aus, 0.75, 1 = Standard, 1.25, 1.5) */
  labelScale?: ExportLabelScale;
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

  // Sichtbare Referenzfotos
  for (const ph of project.photos ?? []) {
    if (!isLayerEffectivelyVisible(ph.layerId, project.layers)) continue;
    expand(ph.x - ph.width / 2, ph.y - ph.height / 2, ph.x + ph.width / 2, ph.y + ph.height / 2);
    if (ph.hasPointer && ph.pointerX !== undefined && ph.pointerY !== undefined) {
      expand(ph.pointerX, ph.pointerY, ph.pointerX, ph.pointerY);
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
function convertCanvasToGrayscale(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    data[i] = lum;
    data[i + 1] = lum;
    data[i + 2] = lum;
  }
  ctx.putImageData(imgData, 0, 0);
}

function hexToGrayscaleHex(hex: string): string {
  const rgb = hexToRgb(hex);
  const lum = Math.round(0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b);
  const h = lum.toString(16).padStart(2, '0');
  return `#${h}${h}${h}`;
}

interface SheetPalette {
  isBlueprint: boolean;
  isBw: boolean;
  paperBg: string;
  mapBg: string;
  gridColor: string;
  boxBg: string;
  headerBg: string;
  headerText: string;
  border: string;
  frameBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  clearanceFill: string;
  clearanceStroke: string;
  barDark: string;
  barLight: string;
  canvasFontSans: string;
  canvasFontMono: string;
  pdfFontSans: 'helvetica' | 'courier';
  pdfFontMono: 'courier';
}

function getSheetPalette(style: ExportStyle): SheetPalette {
  if (style === 'blueprint') {
    return {
      isBlueprint: true,
      isBw: false,
      paperBg: '#0b254a',
      mapBg: '#0f2d5c',
      gridColor: 'rgba(186, 230, 253, 0.16)',
      boxBg: '#102f5e',
      headerBg: '#1b4785',
      headerText: '#ffffff',
      border: '#93c5fd',
      frameBorder: '#bae6fd',
      textPrimary: '#f0f9ff',
      textSecondary: '#bae6fd',
      textMuted: '#7dd3fc',
      clearanceFill: '#173f78',
      clearanceStroke: '#7dd3fc',
      barDark: '#e0f2fe',
      barLight: '#0f2d5c',
      canvasFontSans: BLUEPRINT_FONT_CSS,
      canvasFontMono: BLUEPRINT_FONT_CSS,
      pdfFontSans: 'courier',
      pdfFontMono: 'courier',
    };
  }
  if (style === 'bw') {
    return {
      isBlueprint: false,
      isBw: true,
      paperBg: '#ffffff',
      mapBg: '#ffffff',
      gridColor: '#e5e7eb',
      boxBg: '#f9fafb',
      headerBg: '#111827',
      headerText: '#ffffff',
      border: '#374151',
      frameBorder: '#111827',
      textPrimary: '#111827',
      textSecondary: '#374151',
      textMuted: '#6b7280',
      clearanceFill: '#f3f4f6',
      clearanceStroke: '#4b5563',
      barDark: '#111827',
      barLight: '#ffffff',
      canvasFontSans: 'system-ui, sans-serif',
      canvasFontMono: 'ui-monospace, monospace',
      pdfFontSans: 'helvetica',
      pdfFontMono: 'courier',
    };
  }
  return {
    isBlueprint: false,
    isBw: false,
    paperBg: '#ffffff',
    mapBg: '#ffffff',
    gridColor: '#e2e8f0',
    boxBg: '#f8fafc',
    headerBg: '#1e293b',
    headerText: '#ffffff',
    border: '#475569',
    frameBorder: '#334155',
    textPrimary: '#0f172a',
    textSecondary: '#475569',
    textMuted: '#64748b',
    clearanceFill: '#fef3c7',
    clearanceStroke: '#d97706',
    barDark: '#0f172a',
    barLight: '#ffffff',
    canvasFontSans: 'system-ui, sans-serif',
    canvasFontMono: 'ui-monospace, monospace',
    pdfFontSans: 'helvetica',
    pdfFontMono: 'courier',
  };
}

export async function loadPhotoImagesAsync(
  project: Project,
): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  const assets = project.photoAssets ?? {};
  const neededIds = new Set<string>();
  for (const ph of project.photos ?? []) {
    if (isLayerEffectivelyVisible(ph.layerId, project.layers) && ph.assetId) {
      neededIds.add(ph.assetId);
    }
  }
  await Promise.all(
    Array.from(neededIds).map(async (assetId) => {
      const dataUrl = assets[assetId];
      if (!dataUrl) return;
      const img = await loadImageAsync(dataUrl);
      if (img) map.set(assetId, img);
    }),
  );
  return map;
}

export function renderPlanViewportToCanvas(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  floorPlanImg: HTMLImageElement | null,
  worldViewRect: CropRectMm,
  pixelW: number,
  pixelH: number,
  options: ExportOptions,
  mapBoxWidthPaperMm?: number,
  photoImages?: Map<string, HTMLImageElement>,
): HTMLCanvasElement {
  const exportStyle: ExportStyle = options.exportStyle ?? 'color';
  const palette = getSheetPalette(exportStyle);
  const isBlueprint = palette.isBlueprint;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(100, Math.round(pixelW));
  canvas.height = Math.max(100, Math.round(pixelH));
  const ctx = canvas.getContext('2d')!;

  // Zeichenpapier / Blaupausen-Hintergrund
  ctx.fillStyle = palette.mapBg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const pxPerMm = canvas.width / worldViewRect.width;
  const toX = (xMm: number) => (xMm - worldViewRect.x) * pxPerMm;
  const toY = (yMm: number) => (yMm - worldViewRect.y) * pxPerMm;
  // Reale Papier-Millimeter -> Canvas-Pixel (identische physische Schrift-/Strichgrößen auf A4 & A3!)
  const effectivePaperW =
    mapBoxWidthPaperMm && mapBoxWidthPaperMm > 20
      ? mapBoxWidthPaperMm
      : options.paperFormat === 'a3'
        ? 400
        : 277;
  const paperMm = (mmVal: number) => mmVal * (canvas.width / effectivePaperW);
  // Dezenter Basisfaktor für Strichstärken (entspricht ~0.28 mm auf Papier, unabhängig von A4/A3)
  const uiUnit = paperMm(0.28);
  const typo = computeExportTypographyMetrics(
    canvas.width,
    effectivePaperW,
    options.labelScale ?? 1,
  );

  // 1. Optionales dezentes Meterraster
  if (options.includeGrid) {
    let stepMm = 1000;
    if (worldViewRect.width > 60000) stepMm = 5000;
    else if (worldViewRect.width > 30000) stepMm = 2000;

    ctx.save();
    ctx.strokeStyle = palette.gridColor;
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

  // 2. Grundriss (Bild & skizzierte Räume – inkl. S/W-Filter & Radierungen)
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
    const fpMode: FloorPlanRenderMode = isBlueprint
      ? 'blueprint'
      : exportStyle === 'bw'
        ? 'bw'
        : (fp.displayMode ?? 'color');
    const processedFp = buildProcessedFloorPlanSource(floorPlanImg, {
      mode: fpMode,
      bwThreshold: fp.bwThreshold ?? DEFAULT_FLOORPLAN_BW_THRESHOLD,
      eraserOps: fp.eraserOps,
    });
    const fpWMm = fp.imageWidthPx / fp.pxPerMm;
    const fpHMm = fp.imageHeightPx / fp.pxPerMm;
    ctx.save();
    ctx.globalAlpha = isBlueprint ? Math.max(0.85, fp.opacity) : fp.opacity;
    ctx.drawImage(
      processedFp,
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

      const buildRectOrCirclePath = () => {
        ctx.beginPath();
        if (kind === 'circle') {
          ctx.ellipse(0, 0, Math.max(0.5, wPx / 2), Math.max(0.5, hPx / 2), 0, 0, Math.PI * 2);
        } else {
          ctx.rect(-wPx / 2, -hPx / 2, wPx, hPx);
        }
      };

      buildRectOrCirclePath();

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
        ctx.strokeStyle = isBlueprint ? '#bae6fd' : poly.stroke;
        ctx.globalAlpha = 0.32 * layerOp;
        ctx.lineWidth = Math.max(1, uiUnit * 1.1);
        ctx.stroke();
        ctx.restore();
        // Canvas restore() stellt den Pfad nicht wieder her -> Kontur-Pfad für Umriss neu aufbauen
        buildRectOrCirclePath();
      }

      ctx.globalAlpha = layerOp;
      ctx.strokeStyle = isBlueprint ? '#e0f2fe' : poly.stroke;
      ctx.lineWidth = strokePx;
      ctx.lineJoin = 'round';
      if (poly.dashed) {
        ctx.setLineDash([Math.max(5, uiUnit * 6), Math.max(3, uiUnit * 4)]);
      }
      ctx.stroke();

      if (typo.showLabels && poly.label && poly.label.trim()) {
        if (rot) ctx.rotate((-rot * Math.PI) / 180);
        ctx.setLineDash([]);
        const fontSize = typo.polygonPx;
        ctx.font = `600 ${fontSize}px ${isBlueprint ? BLUEPRINT_FONT_CSS : '"Segoe UI", Roboto, sans-serif'}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(1.2, fontSize * 0.2);
        ctx.strokeStyle = isBlueprint ? 'rgba(15, 45, 92, 0.9)' : 'rgba(255, 255, 255, 0.85)';
        ctx.strokeText(poly.label, 0, 0);
        ctx.fillStyle = isBlueprint ? '#f0f9ff' : poly.labelColor || poly.stroke;
        ctx.fillText(poly.label, 0, 0);
      }
      ctx.restore();
      return;
    }

    const pts = poly.points;
    if (pts.length < 4) return;
    const m = getFreeShapeMetrics(poly);

    const buildPolygonPath = () => {
      ctx.beginPath();
      ctx.moveTo(toX(pts[0]), toY(pts[1]));
      for (let i = 2; i < pts.length; i += 2) {
        ctx.lineTo(toX(pts[i]), toY(pts[i + 1]));
      }
      if (poly.closed) ctx.closePath();
    };

    ctx.save();
    buildPolygonPath();

    if (poly.closed && poly.fill) {
      ctx.globalAlpha = (isBlueprint ? Math.min(0.2, poly.fillOpacity) : poly.fillOpacity) * layerOp;
      ctx.fillStyle = isBlueprint ? '#7dd3fc' : poly.fill;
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
      ctx.strokeStyle = isBlueprint ? '#bae6fd' : poly.stroke;
      ctx.globalAlpha = 0.32 * layerOp;
      ctx.lineWidth = Math.max(1, uiUnit * 1.1);
      ctx.stroke();
      ctx.restore();
      // Canvas restore() stellt den Pfad nicht wieder her -> Polygon-Pfad für Umriss neu aufbauen
      buildPolygonPath();
    }

    ctx.globalAlpha = layerOp;
    ctx.strokeStyle = isBlueprint ? '#e0f2fe' : poly.stroke;
    ctx.lineWidth = strokePx;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (poly.dashed) {
      ctx.setLineDash([Math.max(5, uiUnit * 6), Math.max(3, uiUnit * 4)]);
    }
    ctx.stroke();

    if (typo.showLabels && poly.label && poly.label.trim()) {
      ctx.setLineDash([]);
      const fontSize = typo.polygonPx;
      ctx.font = `600 ${fontSize}px ${isBlueprint ? BLUEPRINT_FONT_CSS : '"Segoe UI", Roboto, sans-serif'}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1.2, fontSize * 0.2);
      ctx.strokeStyle = isBlueprint ? 'rgba(15, 45, 92, 0.9)' : 'rgba(255, 255, 255, 0.85)';
      ctx.strokeText(poly.label, toX(m.centerX), toY(m.centerY));
      ctx.fillStyle = isBlueprint ? '#f0f9ff' : poly.labelColor || poly.stroke;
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
    ctx.strokeStyle = isBlueprint ? '#7dd3fc' : '#64748b';
    ctx.lineWidth = Math.max(0.9, uiUnit * 1.0);
    ctx.setLineDash([uiUnit * 6, uiUnit * 4]);
    const rx = toX(w.minX - pad);
    const ry = toY(w.minY - pad);
    const rw = (w.maxX - w.minX + pad * 2) * pxPerMm;
    const rh = (w.maxY - w.minY + pad * 2) * pxPerMm;
    if (isBlueprint) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.08)';
    }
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
        ctx.globalAlpha = (isClear ? (isBlueprint ? 0.1 : 0.22) : isBlueprint ? 0.16 : 0.94) * layerOp;
        ctx.fillStyle = isBlueprint ? (isClear ? '#7dd3fc' : '#bae6fd') : p.fill;
        ctx.fill();
        ctx.globalAlpha = (isClear ? 0.78 : 1) * layerOp;
        ctx.strokeStyle = isBlueprint ? (isClear ? '#7dd3fc' : '#e0f2fe') : p.stroke;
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

      ctx.globalAlpha = (isClear ? (isBlueprint ? 0.1 : 0.22) : isBlueprint ? 0.16 : 0.94) * layerOp;
      ctx.fillStyle = isBlueprint ? (isClear ? '#7dd3fc' : '#bae6fd') : p.fill;
      ctx.fill();

      ctx.globalAlpha = (isClear ? 0.78 : 1) * layerOp;
      ctx.strokeStyle = isBlueprint ? (isClear ? '#7dd3fc' : '#e0f2fe') : p.stroke;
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

  // Hilfsfunktion: Kästchenloser Text mit feinem, dezentem Halo
  const drawHaloText = (
    text: string,
    xPx: number,
    yPx: number,
    fontPx: number,
    color: string,
    fontFamily = 'system-ui, -apple-system, sans-serif',
    angleRad = 0,
    fontWeight: number = 600,
  ) => {
    ctx.save();
    ctx.translate(xPx, yPx);
    if (angleRad) ctx.rotate(angleRad);
    ctx.font = `${fontWeight} ${fontPx}px ${isBlueprint ? BLUEPRINT_FONT_CSS : fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = isBlueprint ? 'rgba(15, 45, 92, 0.9)' : 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = Math.max(1.2, fontPx * 0.2);
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = isBlueprint ? '#f0f9ff' : color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };

  // 6. Zonen-Beschriftungen (dezent nach DIN-Planbeschriftung, unabhängig von A4/A3)
  if (typo.showLabels) {
    for (const z of visibleZones) {
      const stats = computeSingleZoneStats(z, project.zones.cellSizeMm);
      if (stats.areaSqm <= 0.01) continue;
      const offset = z.labelOffset ?? { x: 0, y: 0 };
      const lx = toX(stats.centroidXMm + offset.x);
      const ly = toY(stats.centroidYMm + offset.y);
      const titlePx = typo.zoneTitlePx;
      const subPx = typo.zoneAreaPx;
      drawHaloText(z.name, lx, ly - titlePx * 0.48, titlePx, '#1e293b', undefined, 0, 600);
      drawHaloText(
        `${stats.areaSqm.toFixed(1).replace('.', ',')} m²`,
        lx,
        ly + subPx * 0.68,
        subPx,
        '#475569',
        'ui-monospace, Consolas, monospace',
        0,
        500,
      );
    }

    // 7. Arbeitsplatz-Beschriftungen (kästchenlos!) + Einzel-Item-Beschriftungen (nur wenn ungruppiert!)
    for (const it of visibleItems) {
      if (it.groupId || !it.label || !it.label.trim()) continue;
      const labelText = it.label.trim();
      let fontPx = typo.itemBasePx;
      const tpl = resolveTemplate(it.templateId);
      if (tpl) {
        const effParts = getItemEffectiveParts(tpl, it);
        const bodyParts = effParts.filter((p) => p.role === 'body');
        const b = getWorldBoundsForParts(
          bodyParts.length > 0 ? bodyParts : effParts,
          it.x,
          it.y,
          it.rotation,
        );
        const itemWpx = (b.maxX - b.minX) * pxPerMm;
        if (itemWpx > 4) {
          ctx.save();
          ctx.font = `500 ${fontPx}px ${isBlueprint ? BLUEPRINT_FONT_CSS : 'system-ui, -apple-system, sans-serif'}`;
          const measured = ctx.measureText(labelText).width;
          ctx.restore();
          const maxLabelW = itemWpx * 0.94 * Math.max(1, typo.labelScale);
          if (measured > maxLabelW && measured > 0) {
            fontPx = Math.max(typo.itemMinPx, fontPx * (maxLabelW / measured));
          }
        }
      }
      drawHaloText(labelText, toX(it.x), toY(it.y), fontPx, '#1e293b', undefined, 0, 500);
    }

    for (const w of visibleWorkstations) {
      const lx = toX(w.centerX + w.ws.labelOffset.x);
      const ly = toY(w.centerY + w.ws.labelOffset.y);
      drawHaloText(w.ws.name, lx, ly, typo.workstationPx, '#1e293b', undefined, 0, 600);
    }
  }

  // 8. Technische Maßlinien für Handwerker (feine CAD-Strichstärken in realen Papier-mm)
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

      const tickHalf = typo.dimTickHalfPx;
      const slashHalf = typo.dimSlashHalfPx;
      const sx = (ux + nx) * 0.7071 * slashHalf;
      const sy = (uy + ny) * 0.7071 * slashHalf;

      const dimColor = isBlueprint ? '#7dd3fc' : d.color || '#0369a1';
      const dimOpacity = getLayerEffectiveOpacity(d.layerId, project.layers);
      ctx.save();
      ctx.globalAlpha = dimOpacity;
      ctx.strokeStyle = dimColor;
      ctx.lineWidth = typo.dimLineWidthPx;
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
      ctx.lineWidth = typo.dimSlashWidthPx;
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
      const textOff = typo.dimTextOffsetPx;
      const tx = (x1 + x2) / 2 - nx * flipNormal * textOff;
      const ty = (y1 + y2) / 2 - ny * flipNormal * textOff;
      const labelTxt = d.label
        ? `${d.label}: ${formatSmartMm(lenMm)}`
        : formatSmartMm(lenMm);
      drawHaloText(
        labelTxt,
        tx,
        ty,
        typo.dimFontPx,
        dimColor,
        'ui-monospace, Consolas, monospace',
        angleRad,
        500,
      );
    }
  }

  // 9. Freie Beschriftungen, Kommentare & Sprechblasen (rein ebenengesteuert; bei Beschriftungen=Aus ausgeblendet)
  const visibleAnnotations = typo.showLabels
    ? (project.annotations ?? [])
        .filter((a) => isLayerEffectivelyVisible(a.layerId, project.layers))
        .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0))
    : [];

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
        ctx.fillStyle = isBlueprint ? '#102f5e' : ann.backgroundColor ?? '#ffffff';
        ctx.fill();
        ctx.strokeStyle = isBlueprint ? '#bae6fd' : ann.borderColor ?? '#334155';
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
        ctx.fillStyle = isBlueprint ? '#102f5e' : ann.backgroundColor;
        ctx.fill();
      }
      if (ann.borderColor && ann.borderWidth > 0) {
        ctx.strokeStyle = isBlueprint ? '#bae6fd' : ann.borderColor;
        ctx.lineWidth = strokeW;
        ctx.stroke();
      }
    }

    const padX = hasBox ? fontPx * 0.5 : 0;
    const padY = hasBox ? fontPx * 0.4 : 0;
    const innerW = Math.max(fontPx * 2, wPx - padX * 2);
    const weight = ann.bold ? '700' : '400';
    const style = ann.italic ? 'italic' : 'normal';
    ctx.font = `${style} ${weight} ${fontPx}px ${isBlueprint ? BLUEPRINT_FONT_CSS : resolveFontFamilyCss(ann.fontFamily)}`;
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
        ctx.strokeStyle = isBlueprint ? 'rgba(15, 45, 92, 0.92)' : 'rgba(255,255,255,0.9)';
        ctx.lineWidth = Math.max(2, fontPx * 0.22);
        ctx.strokeText(line, textX, textY);
      }
      ctx.fillStyle = isBlueprint ? '#f0f9ff' : ann.textColor;
      ctx.fillText(line, textX, textY);
      textY += lineH;
    }

    ctx.restore();
  }

  // 10. Referenzfotos auf Ebenen (rein ebenengesteuert, inkl. Zuschnitt, Zeiger & Bildunterschrift)
  const visiblePhotos = (project.photos ?? [])
    .filter((ph) => isLayerEffectivelyVisible(ph.layerId, project.layers))
    .sort((a, b) => (layerZOrder.get(a.layerId) ?? 0) - (layerZOrder.get(b.layerId) ?? 0));

  for (const ph of visiblePhotos) {
    const img = photoImages?.get(ph.assetId);
    if (!img) continue;
    const layerOp = getLayerEffectiveOpacity(ph.layerId, project.layers);
    const effOp = (ph.opacity ?? 1) * layerOp;
    const cxPx = toX(ph.x);
    const cyPx = toY(ph.y);
    const wPx = ph.width * pxPerMm;
    const hPx = ph.height * pxPerMm;
    const caption = ph.caption?.trim() || '';
    const captionFontPx = Math.max(5.5, Math.min(paperMm(2.6), wPx * 0.068));
    const captionHpx = caption ? captionFontPx * 1.75 : 0;
    const strokeW = (ph.borderWidth ?? 2) > 0 ? Math.max(0.8, paperMm(0.32)) : 0;

    ctx.save();
    ctx.globalAlpha = effOp;

    // Optionaler Zeiger-Pfeil (hinter dem Foto)
    if (ph.hasPointer) {
      const pX = toX(ph.pointerX ?? ph.x - ph.width * 0.4);
      const pY = toY(ph.pointerY ?? ph.y + ph.height * 0.7);
      ctx.beginPath();
      ctx.moveTo(cxPx, cyPx);
      ctx.lineTo(pX, pY);
      ctx.strokeStyle = isBlueprint ? '#bae6fd' : ph.borderColor || '#334155';
      ctx.lineWidth = Math.max(1, paperMm(0.38));
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pX, pY, Math.max(2, paperMm(0.85)), 0, Math.PI * 2);
      ctx.fillStyle = isBlueprint ? '#7dd3fc' : palette.isBw ? '#111827' : '#D40511';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(0.6, paperMm(0.25));
      ctx.stroke();
    }

    ctx.translate(cxPx, cyPx);
    if (ph.rotation) ctx.rotate((ph.rotation * Math.PI) / 180);

    // Weißer Kartenhintergrund
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-wPx / 2, -hPx / 2, wPx, hPx + captionHpx);

    // Foto (mit zerstörungsfreiem Zuschnitt)
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    const sx = ph.crop ? Math.max(0, ph.crop.x * nw) : 0;
    const sy = ph.crop ? Math.max(0, ph.crop.y * nh) : 0;
    const sw = ph.crop ? Math.max(1, ph.crop.width * nw) : nw;
    const sh = ph.crop ? Math.max(1, ph.crop.height * nh) : nh;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, -wPx / 2, -hPx / 2, wPx, hPx);

    // Optionale Bildunterschrift
    if (caption) {
      ctx.fillStyle = isBlueprint ? '#102f5e' : '#f8fafc';
      ctx.fillRect(-wPx / 2, hPx / 2, wPx, captionHpx);
      ctx.font = `600 ${captionFontPx}px ${isBlueprint ? BLUEPRINT_FONT_CSS : 'system-ui, -apple-system, sans-serif'}`;
      ctx.fillStyle = isBlueprint ? '#f0f9ff' : '#1e293b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(caption, 0, hPx / 2 + captionHpx / 2, Math.max(10, wPx - captionFontPx * 0.8));
    }

    // Rahmen
    if (ph.borderColor && strokeW > 0) {
      ctx.strokeStyle = isBlueprint ? '#bae6fd' : palette.isBw ? '#334155' : ph.borderColor;
      ctx.lineWidth = strokeW;
      ctx.strokeRect(-wPx / 2, -hPx / 2, wPx, hPx + captionHpx);
    }

    ctx.restore();
  }

  if (exportStyle === 'bw') {
    convertCanvasToGrayscale(canvas);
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
  photoImages?: Map<string, HTMLImageElement>,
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
  const exportStyle: ExportStyle = options.exportStyle ?? 'color';
  const pal = getSheetPalette(exportStyle);
  const fSans = pal.canvasFontSans;
  const fMono = pal.canvasFontMono;

  // Papierhintergrund
  ctx.fillStyle = pal.paperBg;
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
    geometry.mapBox.width,
    photoImages,
  );
  ctx.drawImage(mapCanvas, mm(geometry.mapBox.x), mm(geometry.mapBox.y));

  // Rahmen um Plan-Zeichenfläche
  ctx.strokeStyle = pal.frameBorder;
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

    ctx.fillStyle = pal.boxBg;
    ctx.fillRect(mm(lx), mm(ly), mm(lw), mm(lh));
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = Math.max(1, mm(0.35));
    ctx.strokeRect(mm(lx), mm(ly), mm(lw), mm(lh));

    ctx.save();
    ctx.beginPath();
    ctx.rect(mm(lx), mm(ly), mm(lw), mm(lh));
    ctx.clip();

    // Legenden-Header
    ctx.fillStyle = pal.headerBg;
    ctx.fillRect(mm(lx), mm(ly), mm(lw), mm(7.5));
    ctx.fillStyle = pal.headerText;
    ctx.font = `700 ${mm(3.2)}px ${fSans}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('LEGENDE', mm(lx + 2.5), mm(ly + 3.9));

    let curY = ly + 11;

    // Zonen in Legende
    if (legend.zones.length > 0) {
      ctx.fillStyle = pal.textSecondary;
      ctx.font = `700 ${mm(2.5)}px ${fSans}`;
      ctx.fillText('BEREICHE / ZONEN', mm(lx + 2.5), mm(curY));
      curY += 4.2;

      for (const z of legend.zones) {
        if (curY > ly + lh - 4) break;
        const zColor = pal.isBlueprint
          ? '#7dd3fc'
          : pal.isBw
            ? hexToGrayscaleHex(z.color)
            : z.color;
        ctx.fillStyle = zColor;
        ctx.globalAlpha = pal.isBlueprint ? 0.25 : 0.5;
        ctx.fillRect(mm(lx + 2.5), mm(curY - 1.8), mm(4), mm(3.2));
        ctx.globalAlpha = 1;
        ctx.strokeStyle = pal.isBlueprint ? '#bae6fd' : zColor;
        ctx.lineWidth = Math.max(0.8, mm(0.3));
        ctx.strokeRect(mm(lx + 2.5), mm(curY - 1.8), mm(4), mm(3.2));

        ctx.fillStyle = pal.textPrimary;
        ctx.font = `600 ${mm(2.5)}px ${fSans}`;
        ctx.fillText(z.name.slice(0, 22), mm(lx + 8), mm(curY));

        ctx.fillStyle = pal.textSecondary;
        ctx.font = `600 ${mm(2.3)}px ${fMono}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${z.areaSqm.toFixed(1).replace('.', ',')} m²`, mm(lx + lw - 2.2), mm(curY));
        ctx.textAlign = 'left';
        curY += 4.5;
      }
      curY += 2.5;
    }

    // Betriebsmittel in Legende
    if (legend.equipment.length > 0 && curY < ly + lh - 6) {
      ctx.fillStyle = pal.textSecondary;
      ctx.font = `700 ${mm(2.5)}px ${fSans}`;
      ctx.fillText(`BETRIEBSMITTEL (${legend.totalItems})`, mm(lx + 2.5), mm(curY));
      curY += 4.2;

      for (const eq of legend.equipment) {
        if (curY > ly + lh - 4) break;
        ctx.fillStyle = pal.isBlueprint
          ? 'rgba(186, 230, 253, 0.2)'
          : pal.isBw
            ? hexToGrayscaleHex(eq.fill)
            : eq.fill;
        ctx.fillRect(mm(lx + 2.5), mm(curY - 1.8), mm(4), mm(3.2));
        ctx.strokeStyle = pal.isBlueprint
          ? '#e0f2fe'
          : pal.isBw
            ? hexToGrayscaleHex(eq.stroke)
            : eq.stroke;
        ctx.lineWidth = Math.max(0.7, mm(0.28));
        ctx.strokeRect(mm(lx + 2.5), mm(curY - 1.8), mm(4), mm(3.2));

        ctx.fillStyle = pal.textPrimary;
        ctx.font = `600 ${mm(2.4)}px ${fSans}`;
        ctx.fillText(eq.name.slice(0, 20), mm(lx + 8), mm(curY - 0.5));
        ctx.fillStyle = pal.textMuted;
        ctx.font = `400 ${mm(2.0)}px ${fMono}`;
        ctx.fillText(eq.dimsText, mm(lx + 8), mm(curY + 2.0));

        ctx.fillStyle = pal.textPrimary;
        ctx.font = `700 ${mm(2.5)}px ${fMono}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${eq.count}×`, mm(lx + lw - 2.2), mm(curY));
        ctx.textAlign = 'left';
        curY += 5.8;
      }
      curY += 1.5;
    }

    // Arbeitsbereich-Hinweis in Legende
    if (options.includeClearance && curY < ly + lh - 5) {
      ctx.strokeStyle = pal.clearanceStroke;
      ctx.fillStyle = pal.isBlueprint
        ? 'rgba(125, 211, 252, 0.16)'
        : pal.isBw
          ? 'rgba(156, 163, 175, 0.25)'
          : 'rgba(251, 191, 36, 0.25)';
      ctx.lineWidth = Math.max(0.7, mm(0.25));
      ctx.setLineDash([mm(1), mm(0.7)]);
      ctx.fillRect(mm(lx + 2.5), mm(curY - 1.5), mm(4), mm(3));
      ctx.strokeRect(mm(lx + 2.5), mm(curY - 1.5), mm(4), mm(3));
      ctx.setLineDash([]);
      ctx.fillStyle = pal.textSecondary;
      ctx.font = `500 ${mm(2.2)}px ${fSans}`;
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

    ctx.fillStyle = pal.boxBg;
    ctx.fillRect(mm(tx), mm(ty), mm(tw), mm(th));
    ctx.strokeStyle = pal.frameBorder;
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
    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 ${mm(2.1)}px ${fSans}`;
    ctx.fillText('STELLPLAN / BETRIEBS-LAYOUT', mm(tx + 3), mm(ty + 2.2));

    ctx.fillStyle = pal.textPrimary;
    ctx.font = `700 ${mm(4.5)}px ${fSans}`;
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

    ctx.fillStyle = pal.textSecondary;
    ctx.font = `500 ${mm(2.5)}px ${fSans}`;
    ctx.fillText(subLine.slice(0, 68), mm(tx + 3), mm(ty + 13.8));

    // Spalte 2: Grafischer Maßstabsbalken
    const bar = pickNiceScaleBar(geometry.scaleDenom, col2W - 12);
    const barX = tx + col1W + (col2W - bar.paperWidthMm) / 2;
    const barY = ty + 11.2;
    const barH = 2.8;

    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 ${mm(2.1)}px ${fSans}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `Maßstab  1 : ${Math.round(geometry.scaleDenom)}`,
      mm(tx + col1W + col2W / 2),
      mm(ty + 3.2),
    );

    const segW = bar.paperWidthMm / bar.segments;
    for (let i = 0; i < bar.segments; i++) {
      ctx.fillStyle = i % 2 === 0 ? pal.barDark : pal.barLight;
      ctx.fillRect(mm(barX + i * segW), mm(barY), mm(segW), mm(barH));
      ctx.strokeStyle = pal.barDark;
      ctx.lineWidth = Math.max(0.6, mm(0.25));
      ctx.strokeRect(mm(barX + i * segW), mm(barY), mm(segW), mm(barH));
    }

    ctx.fillStyle = pal.textSecondary;
    ctx.font = `600 ${mm(2.2)}px ${fMono}`;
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
    ctx.fillStyle = pal.textSecondary;
    ctx.font = `500 ${mm(2.4)}px ${fSans}`;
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
  const [floorPlanImg, photoImages] = await Promise.all([
    loadImageAsync(project.floorPlan.imageDataUrl),
    loadPhotoImagesAsync(project),
  ]);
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

  const exportStyle: ExportStyle = options.exportStyle ?? 'color';
  const pal = getSheetPalette(exportStyle);
  const setPdfFill = (hex: string) => {
    const c = hexToRgb(hex);
    pdf.setFillColor(c.r, c.g, c.b);
  };
  const setPdfDraw = (hex: string) => {
    const c = hexToRgb(hex);
    pdf.setDrawColor(c.r, c.g, c.b);
  };
  const setPdfText = (hex: string) => {
    const c = hexToRgb(hex);
    pdf.setTextColor(c.r, c.g, c.b);
  };

  // Seitenhintergrund (bei Blaupause tiefes Blaupausen-Blau)
  if (pal.isBlueprint) {
    setPdfFill(pal.paperBg);
    pdf.rect(0, 0, geometry.paperW, geometry.paperH, 'F');
  }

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
    geometry.mapBox.width,
    photoImages,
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
  setPdfDraw(pal.frameBorder);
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

    setPdfFill(pal.boxBg);
    setPdfDraw(pal.border);
    pdf.setLineWidth(0.35);
    pdf.rect(lx, ly, lw, lh, 'FD');

    setPdfFill(pal.headerBg);
    pdf.rect(lx, ly, lw, 7.5, 'F');
    setPdfText(pal.headerText);
    pdf.setFont(pal.pdfFontSans, 'bold');
    pdf.setFontSize(8.5);
    pdf.text('LEGENDE', lx + 2.5, ly + 5);

    let curY = ly + 12;

    if (legend.zones.length > 0) {
      setPdfText(pal.textSecondary);
      pdf.setFont(pal.pdfFontSans, 'bold');
      pdf.setFontSize(7);
      pdf.text('BEREICHE / ZONEN', lx + 2.5, curY);
      curY += 4.2;

      for (const z of legend.zones) {
        if (curY > ly + lh - 4) break;
        const zFillHex = pal.isBlueprint
          ? '#1e4b8f'
          : pal.isBw
            ? hexToGrayscaleHex(z.color)
            : z.color;
        const zStrokeHex = pal.isBlueprint ? '#bae6fd' : zFillHex;
        setPdfFill(zFillHex);
        setPdfDraw(zStrokeHex);
        pdf.setLineWidth(0.25);
        pdf.rect(lx + 2.5, curY - 2.6, 3.8, 3, 'FD');

        setPdfText(pal.textPrimary);
        pdf.setFont(pal.pdfFontSans, 'bold');
        pdf.setFontSize(7);
        pdf.text(z.name.slice(0, 22), lx + 7.5, curY);

        setPdfText(pal.textSecondary);
        pdf.setFont(pal.pdfFontMono, 'bold');
        pdf.setFontSize(6.8);
        pdf.text(`${z.areaSqm.toFixed(1).replace('.', ',')} m²`, lx + lw - 2.2, curY, {
          align: 'right',
        });
        curY += 4.6;
      }
      curY += 2.5;
    }

    if (legend.equipment.length > 0 && curY < ly + lh - 6) {
      setPdfText(pal.textSecondary);
      pdf.setFont(pal.pdfFontSans, 'bold');
      pdf.setFontSize(7);
      pdf.text(`BETRIEBSMITTEL (${legend.totalItems})`, lx + 2.5, curY);
      curY += 4.4;

      for (const eq of legend.equipment) {
        if (curY > ly + lh - 4) break;
        const fHex = pal.isBlueprint
          ? '#1e4b8f'
          : pal.isBw
            ? hexToGrayscaleHex(eq.fill)
            : eq.fill;
        const sHex = pal.isBlueprint
          ? '#e0f2fe'
          : pal.isBw
            ? hexToGrayscaleHex(eq.stroke)
            : eq.stroke;
        setPdfFill(fHex);
        setPdfDraw(sHex);
        pdf.setLineWidth(0.25);
        pdf.rect(lx + 2.5, curY - 2.6, 3.8, 3, 'FD');

        setPdfText(pal.textPrimary);
        pdf.setFont(pal.pdfFontSans, 'bold');
        pdf.setFontSize(7);
        pdf.text(eq.name.slice(0, 20), lx + 7.5, curY - 0.5);

        setPdfText(pal.textMuted);
        pdf.setFont(pal.pdfFontMono, 'normal');
        pdf.setFontSize(5.8);
        pdf.text(eq.dimsText, lx + 7.5, curY + 2.1);

        setPdfText(pal.textPrimary);
        pdf.setFont(pal.pdfFontMono, 'bold');
        pdf.setFontSize(7.2);
        pdf.text(`${eq.count}x`, lx + lw - 2.2, curY, { align: 'right' });
        curY += 5.8;
      }
      curY += 1.5;
    }

    if (options.includeClearance && curY < ly + lh - 5) {
      setPdfFill(pal.clearanceFill);
      setPdfDraw(pal.clearanceStroke);
      pdf.setLineWidth(0.25);
      pdf.rect(lx + 2.5, curY - 2.4, 3.8, 2.8, 'FD');
      setPdfText(pal.textSecondary);
      pdf.setFont(pal.pdfFontSans, 'normal');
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

    setPdfFill(pal.boxBg);
    setPdfDraw(pal.frameBorder);
    pdf.setLineWidth(0.45);
    pdf.rect(tx, ty, tw, th, 'FD');

    const col1W = tw * 0.44;
    const col2W = tw * 0.28;
    const col3X = tx + col1W + col2W;

    pdf.line(tx + col1W, ty, tx + col1W, ty + th);
    pdf.line(col3X, ty, col3X, ty + th);

    // Spalte 1
    setPdfText(pal.textMuted);
    pdf.setFont(pal.pdfFontSans, 'bold');
    pdf.setFontSize(6.2);
    pdf.text('STELLPLAN / BETRIEBS-LAYOUT', tx + 3, ty + 4.5);

    setPdfText(pal.textPrimary);
    pdf.setFont(pal.pdfFontSans, 'bold');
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

    setPdfText(pal.textSecondary);
    pdf.setFont(pal.pdfFontSans, 'normal');
    pdf.setFontSize(7.2);
    pdf.text(subLine.slice(0, 68), tx + 3, ty + 17.2);

    // Spalte 2: Maßstab & grafischer Balken
    const bar = pickNiceScaleBar(geometry.scaleDenom, col2W - 12);
    const barX = tx + col1W + (col2W - bar.paperWidthMm) / 2;
    const barY = ty + 11;
    const barH = 2.8;

    setPdfText(pal.textSecondary);
    pdf.setFont(pal.pdfFontSans, 'bold');
    pdf.setFontSize(7);
    pdf.text(`Maßstab  1 : ${Math.round(geometry.scaleDenom)}`, tx + col1W + col2W / 2, ty + 6, {
      align: 'center',
    });

    const segW = bar.paperWidthMm / bar.segments;
    setPdfDraw(pal.barDark);
    pdf.setLineWidth(0.25);
    for (let i = 0; i < bar.segments; i++) {
      setPdfFill(i % 2 === 0 ? pal.barDark : pal.barLight);
      pdf.rect(barX + i * segW, barY, segW, barH, 'FD');
    }

    setPdfText(pal.textSecondary);
    pdf.setFont(pal.pdfFontMono, 'bold');
    pdf.setFontSize(6.8);
    pdf.text('0', barX, barY + barH + 3.5);
    const maxLabel =
      bar.realMeters < 1
        ? `${Math.round(bar.realMeters * 100)} cm`
        : `${bar.realMeters} m`;
    pdf.text(maxLabel, barX + bar.paperWidthMm, barY + barH + 3.5, { align: 'right' });

    // Spalte 3: Metadaten
    const dateStr = new Date().toLocaleDateString('de-DE');
    setPdfText(pal.textSecondary);
    pdf.setFont(pal.pdfFontSans, 'normal');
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
  const [floorPlanImg, photoImages] = await Promise.all([
    loadImageAsync(project.floorPlan.imageDataUrl),
    loadPhotoImagesAsync(project),
  ]);
  const targetPxW = options.paperFormat === 'a3' ? 3500 : 2600;
  const { canvas } = renderCompleteSheetToCanvas(
    project,
    resolveTemplate,
    floorPlanImg,
    options,
    targetPxW,
    photoImages,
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
