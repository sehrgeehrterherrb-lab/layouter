import type { EquipmentTemplate, ShapePart } from '../types/layout';
import { centerPartsOnBody } from '../utils/geometry';

const NOW = '2026-01-01T00:00:00.000Z';

/**
 * Version der Standard-Bibliothek. Bei Erhöhung werden alte Demo-Vorlagen
 * beim Start automatisch durch das neue Standard-Repertoire ersetzt,
 * während selbst erstellte Vorlagen des Nutzers erhalten bleiben.
 */
export const DEFAULT_LIBRARY_VERSION = 2;

export const LEGACY_DEMO_TEMPLATE_IDS = new Set([
  'tpl-schreibtisch-160x80',
  'tpl-eckschreibtisch-160x120',
  'tpl-regal-100x40',
  'tpl-rollwagen-80x60',
  'tpl-besprechungstisch-120',
]);

// Einheitliche Farbkodierung je Kategorie
const COLORS = {
  regalBody: { fill: '#fde68a', stroke: '#92400e' },
  regalClearance: { fill: '#fbbf24', stroke: '#d97706' },
  transportBody: { fill: '#bbf7d0', stroke: '#166534' },
  tischBody: { fill: '#cbd5e1', stroke: '#334155' },
};

const REGAL_CLEARANCE_DEPTH_MM = 1200; // 120 cm Bewegungsbereich vor jedem Regal

function makeRegal(id: string, name: string, widthMm: number, depthMm: number): EquipmentTemplate {
  const parts: ShapePart[] = [
    {
      id: `${id}-body`,
      kind: 'rect',
      role: 'body',
      x: 0,
      y: 0,
      width: widthMm,
      height: depthMm,
      rotation: 0,
      fill: COLORS.regalBody.fill,
      stroke: COLORS.regalBody.stroke,
    },
    {
      id: `${id}-clearance`,
      kind: 'rect',
      role: 'clearance',
      x: 0,
      y: depthMm,
      width: widthMm,
      height: REGAL_CLEARANCE_DEPTH_MM,
      rotation: 0,
      fill: COLORS.regalClearance.fill,
      stroke: COLORS.regalClearance.stroke,
    },
  ];
  return {
    id,
    name,
    category: 'Regale',
    createdAt: NOW,
    parts: centerPartsOnBody(parts),
  };
}

function makeSimpleRect(
  id: string,
  name: string,
  category: 'Transportmittel' | 'Tische',
  widthMm: number,
  depthMm: number,
  color: { fill: string; stroke: string },
): EquipmentTemplate {
  const parts: ShapePart[] = [
    {
      id: `${id}-body`,
      kind: 'rect',
      role: 'body',
      x: 0,
      y: 0,
      width: widthMm,
      height: depthMm,
      rotation: 0,
      fill: color.fill,
      stroke: color.stroke,
    },
  ];
  return {
    id,
    name,
    category,
    createdAt: NOW,
    parts: centerPartsOnBody(parts),
  };
}

/**
 * Standard-Repertoire der Betriebsmittel-Bibliothek.
 * Alle Maße in Millimetern (mm), Ursprung (0, 0) = Mitte des physischen body.
 */
export const DEFAULT_TEMPLATES: EquipmentTemplate[] = [
  // --- Regale (mit je 120 cm tiefem Bewegungsbereich auf voller Breite) ---
  makeRegal('tpl-regal-30', '30er Regal', 300, 350),
  makeRegal('tpl-regal-45', '45er Regal', 450, 350),
  makeRegal('tpl-regal-60', '60er Regal', 600, 350),
  makeRegal('tpl-regal-80', '80er Regal', 800, 350),
  makeRegal('tpl-fos-regal-120', 'FOS-Regal 120er', 1200, 500),
  makeRegal('tpl-fos-regal-150', 'FOS-Regal 150er', 1500, 500),

  // --- Transportmittel (ohne Bewegungsbereich) ---
  makeSimpleRect('tpl-buegelwagen', 'Bügelwagen', 'Transportmittel', 1220, 530, COLORS.transportBody),
  makeSimpleRect('tpl-rollbehaelter', 'Rollbehälter', 'Transportmittel', 1200, 800, COLORS.transportBody),

  // --- Tische (ohne Bewegungsbereich) ---
  makeSimpleRect('tpl-tisch-80', 'Tisch 80', 'Tische', 800, 800, COLORS.tischBody),
  makeSimpleRect('tpl-tisch-120', 'Tisch 120', 'Tische', 1200, 800, COLORS.tischBody),
  makeSimpleRect('tpl-tisch-160', 'Tisch 160', 'Tische', 1600, 800, COLORS.tischBody),
];
