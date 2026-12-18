export type ExportLabelScale = 0 | 0.75 | 1 | 1.25 | 1.5;

export interface ExportTypographyMetrics {
  showLabels: boolean;
  labelScale: number;
  zoneTitlePx: number;
  zoneAreaPx: number;
  workstationPx: number;
  itemBasePx: number;
  itemMinPx: number;
  polygonPx: number;
  dimFontPx: number;
  dimLineWidthPx: number;
  dimSlashWidthPx: number;
  dimTickHalfPx: number;
  dimSlashHalfPx: number;
  dimTextOffsetPx: number;
}

/**
 * Berechnet einheitliche, DIN-orientierte Schrift- & Maßliniengrößen in Canvas-Pixeln
 * aus realen Papier-Millimetern (identische physische Druckgröße auf DIN A4 und DIN A3).
 */
export function computeExportTypographyMetrics(
  canvasWidthPx: number,
  mapBoxWidthPaperMm: number,
  labelScale: number = 1,
): ExportTypographyMetrics {
  const safePaperW = Math.max(20, mapBoxWidthPaperMm);
  const paperMm = (mmVal: number) => mmVal * (canvasWidthPx / safePaperW);
  const safeScale = Math.max(0, labelScale);
  const showLabels = safeScale > 0;
  const dimTextScale = showLabels ? safeScale : 1;

  return {
    showLabels,
    labelScale: safeScale,
    zoneTitlePx: showLabels ? Math.max(6.5, paperMm(2.75 * safeScale)) : 0,
    zoneAreaPx: showLabels ? Math.max(5.5, paperMm(1.95 * safeScale)) : 0,
    workstationPx: showLabels ? Math.max(6, paperMm(2.25 * safeScale)) : 0,
    itemBasePx: showLabels ? Math.max(5.5, paperMm(1.85 * safeScale)) : 0,
    itemMinPx: showLabels ? Math.max(4.5, paperMm(1.25 * safeScale)) : 0,
    polygonPx: showLabels ? Math.max(6, paperMm(2.25 * safeScale)) : 0,
    dimFontPx: Math.max(5.5, paperMm(1.95 * dimTextScale)),
    dimLineWidthPx: Math.max(0.75, paperMm(0.22)),
    dimSlashWidthPx: Math.max(1.0, paperMm(0.34)),
    dimTickHalfPx: Math.max(2.5, paperMm(1.25)),
    dimSlashHalfPx: Math.max(1.8, paperMm(0.8)),
    dimTextOffsetPx: Math.max(3.8, paperMm(1.65 * Math.max(0.85, dimTextScale))),
  };
}
