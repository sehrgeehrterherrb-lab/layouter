import type { ExportStyle, SheetPalette } from './types';

export const BLUEPRINT_FONT_CSS = '"Consolas", "Courier New", ui-monospace, monospace';

export function convertCanvasToGrayscale(canvas: HTMLCanvasElement): void {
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

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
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

export function hexToGrayscaleHex(hex: string): string {
  const rgb = hexToRgb(hex);
  const lum = Math.round(0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b);
  const h = lum.toString(16).padStart(2, '0');
  return `#${h}${h}${h}`;
}

export function getSheetPalette(style: ExportStyle): SheetPalette {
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
