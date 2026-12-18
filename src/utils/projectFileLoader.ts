import type { EquipmentTemplate, Project, TimeMachineSnapshot } from '../types/layout';
import { readJsonFile } from './storage';
import { isZspFileName } from './zspImport';
import {
  isLayouterArchiveZip,
  isZipBuffer,
  unpackProjectArchive,
} from './projectArchive';

export const TEMPLATE_DRAG_MIME = 'application/x-layouter-template-id';

export type LoadedFilePayload =
  | { kind: 'project'; project: Project; snapshots?: TimeMachineSnapshot[] }
  | { kind: 'zsp'; file: File }
  | { kind: 'library'; templates: EquipmentTemplate[] }
  | { kind: 'floorplan-hint' };

const FLOORPLAN_EXT_RE = /\.(pdf|png|jpe?g|webp|svg)$/i;

/**
 * Prüft, ob ein DragEvent externe Dateien vom Betriebssystem mitführt
 * (und nicht bloß ein internes Objekt- oder Panel-Dragging ist).
 */
export function isExternalFileDrag(
  dataTransfer: Pick<DataTransfer, 'types'> | null | undefined,
  internalMimeTypes: readonly string[] = [],
): boolean {
  if (!dataTransfer) return false;
  const types = Array.from(dataTransfer.types ?? []);
  if (!types.includes('Files')) return false;
  return !internalMimeTypes.some((mime) => types.includes(mime));
}

/**
 * Klassifiziert ein bereits geparstes JSON-Objekt als Stellplan-Projekt oder Bibliothek.
 */
export function classifyParsedJsonPayload(
  parsed: unknown,
): { kind: 'project'; project: Project } | { kind: 'library'; templates: EquipmentTemplate[] } {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Ungültiges Dateiformat');
  }

  const obj = parsed as Omit<Partial<Project>, 'fileType'> & {
    type?: string;
    fileType?: string;
    templates?: unknown;
  };

  if (obj.fileType === 'layouter-library' || obj.type === 'layouter-library') {
    if (!Array.isArray(obj.templates)) {
      throw new Error('Ungültiges Bibliotheksformat');
    }
    return { kind: 'library', templates: obj.templates as EquipmentTemplate[] };
  }

  const isSignedProject = obj.fileType === 'layouter-project';
  const isLegacyProject =
    obj.meta?.name !== undefined &&
    Array.isArray(obj.items) &&
    Array.isArray(obj.layers) &&
    Boolean(obj.floorPlan);

  if (!isSignedProject && !isLegacyProject) {
    throw new Error('Ungültiges Projektformat');
  }

  return { kind: 'project', project: parsed as Project };
}

/**
 * Liest eine ausgewählte oder ins Fenster gezogene Datei und bestimmt deren Import-Typ.
 */
export async function loadOpenedFile(file: File): Promise<LoadedFilePayload> {
  if (FLOORPLAN_EXT_RE.test(file.name)) {
    return { kind: 'floorplan-hint' };
  }

  // Prüfen ob ZIP-Container (.layouter v3+ ODER umbenanntes .zip ODER ZSP-Export-ZIP)
  if (typeof file.arrayBuffer === 'function') {
    const buf = new Uint8Array(await file.arrayBuffer());
    if (isZipBuffer(buf)) {
      if (await isLayouterArchiveZip(buf)) {
        const unpacked = await unpackProjectArchive(buf);
        return {
          kind: 'project',
          project: unpacked.project,
          snapshots: unpacked.snapshots,
        };
      }
      if (isZspFileName(file.name)) {
        return { kind: 'zsp', file };
      }
      throw new Error('Unbekanntes ZIP-Archiv');
    }
  }

  if (isZspFileName(file.name)) {
    return { kind: 'zsp', file };
  }

  const parsed = await readJsonFile<unknown>(file);
  return classifyParsedJsonPayload(parsed);
}
