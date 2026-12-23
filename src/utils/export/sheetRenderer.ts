import type { EquipmentTemplate, Project } from "../../types/layout";
import { formatLengthMm } from "../units";
import type {
  ExportLegendData,
  ExportOptions,
  ExportStyle,
  SheetGeometry,
} from "./types";
import { getSheetPalette, hexToGrayscaleHex } from "./palette";
import {
  computeAutoContentBoundsMm,
  computeExportLegendData,
  computeSheetGeometry,
  pickNiceScaleBar,
} from "./layout";
import { renderPlanViewportToCanvas } from "./viewportRenderer";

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
