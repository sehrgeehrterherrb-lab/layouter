import type {
  CropRectMm,
  EquipmentTemplate,
  FreePolygon,
  Project,
} from "../../types/layout";
import {
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getPolygonTransformedPoints,
  getWorldBoundsForParts,
} from "../geometry";
import {
  ROOT_FLOORPLAN_LAYER_ID,
  getLayerEffectiveOpacity,
  getLayerZOrderMap,
  isLayerEffectivelyVisible,
} from "../layerTree";
import { formatSmartMm } from "../units";
import { computeSingleZoneStats, renderRasterZoneToOffscreenCanvas } from "../zoneCanvas";
import {
  estimateAnnotationBoxHeightMm,
  resolveFontFamilyCss,
} from "../../components/AnnotationShape";
import {
  buildProcessedFloorPlanSource,
  DEFAULT_FLOORPLAN_BW_THRESHOLD,
  type FloorPlanRenderMode,
} from "../floorPlanFilter";
import { computeExportTypographyMetrics } from "../exportTypography";
import type { ExportOptions, ExportStyle } from "./types";
import {
  BLUEPRINT_FONT_CSS,
  convertCanvasToGrayscale,
  getSheetPalette,
} from "./palette";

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
