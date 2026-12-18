export type ExportLabelScale = number;

export const MIN_EXPORT_LABEL_PERCENT = 0;
export const MAX_EXPORT_LABEL_PERCENT = 250;

/**
 * Parst eine freie Nutzer-Eingabe für die Export-Beschriftungsskalierung
 * (z. B. "Aus", "0", "85", "125 %") in einen bereinigten Prozentwert (0..250).
 * Gibt `null` zurück, wenn die Eingabe nicht interpretierbar ist.
 */
export function parseExportLabelPercentInput(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned === 'aus' || cleaned === 'off' || cleaned === 'keine') return 0;
  const numeric = cleaned.replace(/%/g, '').replace(',', '.').trim();
  if (!/^\d+(\.\d+)?$/.test(numeric)) return null;
  const val = Number(numeric);
  if (!Number.isFinite(val)) return null;
  return Math.max(MIN_EXPORT_LABEL_PERCENT, Math.min(MAX_EXPORT_LABEL_PERCENT, Math.round(val)));
}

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
