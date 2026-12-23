import type { CropRectMm, EquipmentTemplate, Project } from '../../types/layout';
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getPartsBounds,
  getWorldBoundsForParts,
} from '../geometry';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  isLayerEffectivelyVisible,
} from '../layerTree';
import { formatSmartMm } from '../units';
import { computeSingleZoneStats } from '../zoneCanvas';
import { estimateAnnotationBoxHeightMm } from '../../components/AnnotationShape';
import type {
  ExportLegendData,
  ExportOptions,
  LegendEquipmentEntry,
  LegendWorkstationEntry,
  LegendZoneEntry,
  PaperFormat,
  PaperOrientation,
  SheetGeometry,
} from './types';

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
export function pickNiceScaleBar(scaleDenom: number, maxPaperWidthMm: number): {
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
