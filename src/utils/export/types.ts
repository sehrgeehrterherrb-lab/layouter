import type { CropRectMm } from '../../types/layout';
import type { ExportLabelScale } from '../exportTypography';

export type PaperFormat = 'a4' | 'a3';
export type PaperOrientation = 'landscape' | 'portrait';
export type ScaleMode = 'fit' | 50 | 100 | 150 | 200 | 250 | 500;
export type ExportStyle = 'color' | 'bw' | 'blueprint';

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

export interface SheetPalette {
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
