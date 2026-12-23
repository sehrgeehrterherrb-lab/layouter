import type { EquipmentTemplate, Project } from '../../types/layout';
import type { ExportOptions } from './types';
import {
  computeAutoContentBoundsMm,
  computeExportLegendData,
  computeSheetGeometry,
} from './layout';
import { makeSafeFilename } from './assets';

/**
 * Exportiert eine Excel-fertige Stückliste (UTF-8 BOM, Semikolon-getrennt) für den gewählten Ausschnitt.
 */
export function exportBillOfMaterialsCsv(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  options: ExportOptions,
): void {
  const targetCrop =
    options.cropMode === 'custom' && options.cropRect
      ? options.cropRect
      : computeAutoContentBoundsMm(project, resolveTemplate, options);
  const geometry = computeSheetGeometry(options, targetCrop);
  const legend = computeExportLegendData(project, resolveTemplate, geometry.worldViewRect, options);

  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows: string[] = [];

  rows.push([esc('Stellplan'), esc(options.title || project.meta.name)].join(';'));
  rows.push([esc('Datum'), esc(new Date().toLocaleDateString('de-DE'))].join(';'));
  if (options.location) rows.push([esc('Standort'), esc(options.location)].join(';'));
  if (legend.activeVariantNames.length > 0) {
    rows.push([esc('Sichtbare Varianten'), esc(legend.activeVariantNames.join(', '))].join(';'));
  }
  rows.push('');

  rows.push(['Kategorie', 'Betriebsmittel', 'Maße (B × T)', 'Anzahl'].map(esc).join(';'));
  for (const eq of legend.equipment) {
    rows.push([eq.category, eq.name, eq.dimsText, eq.count].map(esc).join(';'));
  }
  rows.push(['', 'GESAMT', '', legend.totalItems].map(esc).join(';'));

  if (legend.workstations.length > 0) {
    rows.push('');
    rows.push(['Arbeitsplatz', 'Ebene', 'Teile', 'Bestandteile'].map(esc).join(';'));
    for (const ws of legend.workstations) {
      rows.push([ws.name, ws.layerName, ws.itemCount, ws.summary].map(esc).join(';'));
    }
  }

  if (legend.zones.length > 0) {
    rows.push('');
    rows.push(['Bereich / Zone', 'Ebene', 'Fläche (m²)'].map(esc).join(';'));
    for (const z of legend.zones) {
      rows.push(
        [z.name, z.layerName, z.areaSqm.toFixed(2).replace('.', ',')].map(esc).join(';'),
      );
    }
  }

  const blob = new Blob(['\uFEFF' + rows.join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = makeSafeFilename(`${options.title || project.meta.name}-stueckliste`, 'csv');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
