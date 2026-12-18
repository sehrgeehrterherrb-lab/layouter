import { describe, expect, it } from 'vitest';
import {
  computeExportTypographyMetrics,
  parseExportLabelPercentInput,
} from '../exportTypography';

describe('computeExportTypographyMetrics', () => {
  it('erzeugt identische physische Schrift- und Maßliniengrößen auf DIN A4 und DIN A3 bei gleicher DPI', () => {
    const dpi = 240;
    const pxPerMm = dpi / 25.4;

    const a4PaperW = 277;
    const a3PaperW = 400;
    const a4 = computeExportTypographyMetrics(Math.round(a4PaperW * pxPerMm), a4PaperW, 1);
    const a3 = computeExportTypographyMetrics(Math.round(a3PaperW * pxPerMm), a3PaperW, 1);

    expect(a3.zoneTitlePx).toBeCloseTo(a4.zoneTitlePx, 1);
    expect(a3.workstationPx).toBeCloseTo(a4.workstationPx, 1);
    expect(a3.itemBasePx).toBeCloseTo(a4.itemBasePx, 1);
    expect(a3.dimFontPx).toBeCloseTo(a4.dimFontPx, 1);
    expect(a3.dimLineWidthPx).toBeCloseTo(a4.dimLineWidthPx, 1);
  });

  it('blendet Plan-Beschriftungen bei labelScale = 0 sauber aus, behält aber lesbare Maßlinien', () => {
    const off = computeExportTypographyMetrics(3200, 400, 0);
    const normal = computeExportTypographyMetrics(3200, 400, 1);

    expect(off.showLabels).toBe(false);
    expect(off.zoneTitlePx).toBe(0);
    expect(off.workstationPx).toBe(0);
    expect(off.itemBasePx).toBe(0);
    expect(off.polygonPx).toBe(0);
    expect(off.dimFontPx).toBeCloseTo(normal.dimFontPx, 3);
  });

  it('skaliert Beschriftungen und Maßlinien-Texte proportional für 75 %, 100 %, 125 % und 150 %', () => {
    const s75 = computeExportTypographyMetrics(3200, 400, 0.75);
    const s100 = computeExportTypographyMetrics(3200, 400, 1);
    const s125 = computeExportTypographyMetrics(3200, 400, 1.25);
    const s150 = computeExportTypographyMetrics(3200, 400, 1.5);

    expect(s75.zoneTitlePx).toBeLessThan(s100.zoneTitlePx);
    expect(s100.zoneTitlePx).toBeLessThan(s125.zoneTitlePx);
    expect(s125.zoneTitlePx).toBeLessThan(s150.zoneTitlePx);

    expect(s150.workstationPx / s100.workstationPx).toBeCloseTo(1.5, 2);
    expect(s75.dimFontPx / s100.dimFontPx).toBeCloseTo(0.75, 2);
    // Strichstärke der Maßlinien bleibt konstant fein
    expect(s150.dimLineWidthPx).toBeCloseTo(s100.dimLineWidthPx, 3);
  });
});

describe('parseExportLabelPercentInput', () => {
  it('parst freie Prozentwerte, "Aus" und begrenzt auf 0..250 %', () => {
    expect(parseExportLabelPercentInput('Aus')).toBe(0);
    expect(parseExportLabelPercentInput(' 0 % ')).toBe(0);
    expect(parseExportLabelPercentInput('85')).toBe(85);
    expect(parseExportLabelPercentInput('135%')).toBe(135);
    expect(parseExportLabelPercentInput('400')).toBe(250);
    expect(parseExportLabelPercentInput('')).toBeNull();
    expect(parseExportLabelPercentInput('abc')).toBeNull();
  });
});
