import type { EquipmentTemplate, ShapePart } from '../types/layout';
import { centerPartsOnBody } from '../utils/geometry';
import rawStandardItems from './standardLibrary.json';

const NOW = '2026-01-01T00:00:00.000Z';

export const LEGACY_DEMO_TEMPLATE_IDS = new Set([
  'tpl-schreibtisch-160x80',
  'tpl-eckschreibtisch-160x120',
  'tpl-regal-100x40',
  'tpl-rollwagen-80x60',
  'tpl-besprechungstisch-120',
]);

interface StandardLibraryJsonEntry {
  id: string;
  name: string;
  category: string;
  /** Entweder kompakte Rechteck-Angaben (widthMm/depthMm) oder vollständige parts[] */
  widthMm?: number;
  depthMm?: number;
  clearanceDepthMm?: number;
  resizable?: boolean;
  clearanceScalesWithWidth?: boolean;
  fill?: string;
  stroke?: string;
  clearanceFill?: string;
  clearanceStroke?: string;
  parts?: ShapePart[];
}

function buildTemplateFromEntry(entry: StandardLibraryJsonEntry): EquipmentTemplate {
  if (entry.parts && entry.parts.length > 0) {
    return {
      id: entry.id,
      name: entry.name,
      category: entry.category,
      scope: 'global',
      resizable: entry.resizable,
      clearanceScalesWithWidth: entry.clearanceScalesWithWidth,
      createdAt: NOW,
      parts: centerPartsOnBody(entry.parts),
    };
  }

  const w = entry.widthMm ?? 1000;
  const d = entry.depthMm ?? 600;
  const parts: ShapePart[] = [
    {
      id: `${entry.id}-body`,
      kind: 'rect',
      role: 'body',
      x: 0,
      y: 0,
      width: w,
      height: d,
      rotation: 0,
      fill: entry.fill ?? '#cbd5e1',
      stroke: entry.stroke ?? '#334155',
    },
  ];

  if (entry.clearanceDepthMm && entry.clearanceDepthMm > 0) {
    parts.push({
      id: `${entry.id}-clearance`,
      kind: 'rect',
      role: 'clearance',
      x: 0,
      y: d,
      width: w,
      height: entry.clearanceDepthMm,
      rotation: 0,
      fill: entry.clearanceFill ?? '#fbbf24',
      stroke: entry.clearanceStroke ?? '#d97706',
    });
  }

  return {
    id: entry.id,
    name: entry.name,
    category: entry.category,
    scope: 'global',
    resizable: entry.resizable,
    clearanceScalesWithWidth: entry.clearanceScalesWithWidth,
    createdAt: NOW,
    parts: centerPartsOnBody(parts),
  };
}

/**
 * Zentrale, schreibgeschützte Standard-Bibliothek (gespeist aus src/data/standardLibrary.json).
 * Wird bei jedem Start frisch geladen – Änderungen im Repo erreichen sofort alle Nutzer,
 * während lokale Vorlagen ("Eigene") im Browser unberührt bleiben.
 */
export const STANDARD_TEMPLATES: EquipmentTemplate[] = (
  rawStandardItems as StandardLibraryJsonEntry[]
).map(buildTemplateFromEntry);

export const STANDARD_TEMPLATE_IDS = new Set(STANDARD_TEMPLATES.map((t) => t.id));
