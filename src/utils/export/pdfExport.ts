import { jsPDF } from "jspdf";
import type { EquipmentTemplate, Project } from "../../types/layout";
import { formatLengthMm } from "../units";
import type { ExportOptions, ExportStyle } from "./types";
import { getSheetPalette, hexToGrayscaleHex, hexToRgb } from "./palette";
import {
  computeAutoContentBoundsMm,
  computeExportLegendData,
  computeSheetGeometry,
  pickNiceScaleBar,
} from "./layout";
import { loadImageAsync, loadPhotoImagesAsync, makeSafeFilename } from "./assets";
import { renderPlanViewportToCanvas } from "./viewportRenderer";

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
