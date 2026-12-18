import JSZip from 'jszip';
import type { Project, TimeMachineSnapshot } from '../types/layout';
import { APP_VERSION } from '../data/changelog';

export const LAYOUTER_ARCHIVE_FILE_TYPE = 'layouter-archive';
export const LAYOUTER_ARCHIVE_VERSION = 1;

interface ArchiveManifest {
  fileType: typeof LAYOUTER_ARCHIVE_FILE_TYPE;
  archiveVersion: number;
  appVersion: string;
  savedAt: string;
  floorPlanAsset?: string;
  photoAssetPaths?: Record<string, string>;
  historyCount: number;
}

interface HistoryIndexEntry {
  id: string;
  createdAt: string;
  pinned: boolean;
  label?: string;
  summary: string;
  file: string;
}

/**
 * Prüft anhand der Magic-Bytes (`PK\x03\x04` oder `PK\x05\x06`), ob ein Puffer ein ZIP-Archiv ist.
 */
export function isZipBuffer(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05);
}

/**
 * Extrahiert MIME-Typ und Rohbytes aus einer Base64-Data-URL (ohne externe APIs, auch in Node/Vitest nutzbar).
 */
export function dataUrlToBytes(dataUrl: string): { mime: string; ext: string; bytes: Uint8Array } | null {
  const match = /^data:([^;,]+);base64,(.+)$/s.exec(dataUrl);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const base64 = match[2];

  let ext = 'bin';
  if (mime.includes('png')) ext = 'png';
  else if (mime.includes('jpeg') || mime.includes('jpg')) ext = 'jpg';
  else if (mime.includes('webp')) ext = 'webp';
  else if (mime.includes('svg')) ext = 'svg';
  else if (mime.includes('gif')) ext = 'gif';

  const binStr = globalThis.atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return { mime, ext, bytes };
}

export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  // Chunked conversion avoids call stack overflow for multi-MB floor plans
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return `data:${mime};base64,${globalThis.btoa(parts.join(''))}`;
}

function mimeFromExtension(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'application/octet-stream';
}

/**
 * Entfernt schwere Binär-Data-URLs aus einem Projekt-Objekt für schlankes JSON im Archiv/Snapshot.
 */
export function stripBinaryAssetsFromProject(project: Project): Project {
  const { photoAssets: _omitAssets, ...rest } = project;
  return {
    ...rest,
    floorPlan: {
      ...project.floorPlan,
      imageDataUrl: undefined,
    },
  };
}

/**
 * Sammelt alle `assetId`s, die im aktuellen Projekt ODER in einem Zeitreise-Stand noch referenziert werden.
 */
export function collectReferencedPhotoAssetIds(
  project: Project,
  snapshots: readonly TimeMachineSnapshot[] = [],
): Set<string> {
  const used = new Set<string>();
  for (const ph of project.photos ?? []) {
    if (ph.assetId) used.add(ph.assetId);
  }
  for (const snap of snapshots) {
    for (const ph of snap.project.photos ?? []) {
      if (ph.assetId) used.add(ph.assetId);
    }
  }
  return used;
}

/**
 * Verpackt ein Projekt samt dedupliziertem Grundriss, Referenzfotos und Zeitreise-Ständen
 * in einen kompakten `.layouter`-ZIP-Container (v3.0+).
 */
export async function packProjectArchive(
  project: Project,
  snapshots: readonly TimeMachineSnapshot[] = [],
): Promise<Uint8Array> {
  const zip = new JSZip();

  let floorPlanAsset: string | undefined;
  if (project.floorPlan.imageDataUrl) {
    const parsed = dataUrlToBytes(project.floorPlan.imageDataUrl);
    if (parsed) {
      floorPlanAsset = `assets/floorplan.${parsed.ext}`;
      zip.file(floorPlanAsset, parsed.bytes, { compression: 'STORE' });
    }
  }

  // Nur tatsächlich im Projekt oder in der Zeitreise genutzte Foto-Assets ins Archiv schreiben
  const referencedIds = collectReferencedPhotoAssetIds(project, snapshots);
  const photoAssetPaths: Record<string, string> = {};
  const assetsMap = project.photoAssets ?? {};
  for (const assetId of referencedIds) {
    const dataUrl = assetsMap[assetId];
    if (!dataUrl) continue;
    const parsed = dataUrlToBytes(dataUrl);
    if (!parsed) continue;
    const safeId = assetId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const assetPath = `assets/photo-${safeId}.${parsed.ext}`;
    zip.file(assetPath, parsed.bytes, { compression: 'STORE' });
    photoAssetPaths[assetId] = assetPath;
  }

  // Haupt-Projekt-JSON ohne große Base64-Blobs
  const leanProject: Project = {
    ...stripBinaryAssetsFromProject(project),
    fileType: 'layouter-project',
    version: APP_VERSION,
  };
  // Fallback falls imageDataUrl keine Base64-Data-URL war (z. B. SVG-String o. ä.)
  if (project.floorPlan.imageDataUrl && !floorPlanAsset) {
    leanProject.floorPlan.imageDataUrl = project.floorPlan.imageDataUrl;
  }
  zip.file('project.json', JSON.stringify(leanProject), { compression: 'DEFLATE' });

  // Zeitreise-Stände (kompakt ohne Bild-Duplikate!)
  const historyIndex: HistoryIndexEntry[] = [];
  for (let i = 0; i < snapshots.length; i++) {
    const snap = snapshots[i];
    const safeSnapId = snap.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const file = `history/${String(i).padStart(3, '0')}-${safeSnapId}.json`;
    historyIndex.push({
      id: snap.id,
      createdAt: snap.createdAt,
      pinned: snap.pinned,
      label: snap.label,
      summary: snap.summary,
      file,
    });
    const leanSnapProject = stripBinaryAssetsFromProject(snap.project);
    zip.file(file, JSON.stringify(leanSnapProject), { compression: 'DEFLATE' });
  }

  if (historyIndex.length > 0) {
    zip.file('history/index.json', JSON.stringify(historyIndex), { compression: 'DEFLATE' });
  }

  const manifest: ArchiveManifest = {
    fileType: LAYOUTER_ARCHIVE_FILE_TYPE,
    archiveVersion: LAYOUTER_ARCHIVE_VERSION,
    appVersion: APP_VERSION,
    savedAt: new Date().toISOString(),
    floorPlanAsset,
    photoAssetPaths: Object.keys(photoAssetPaths).length > 0 ? photoAssetPaths : undefined,
    historyCount: historyIndex.length,
  };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2), { compression: 'DEFLATE' });

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export interface UnpackedProjectArchive {
  project: Project;
  snapshots: TimeMachineSnapshot[];
}

/**
 * Prüft ob ein ZIP-Puffer ein natives `.layouter`-Archiv ist (vs. z. B. ein ZSP-Export-ZIP).
 */
export async function isLayouterArchiveZip(bytes: Uint8Array): Promise<boolean> {
  if (!isZipBuffer(bytes)) return false;
  try {
    const zip = await JSZip.loadAsync(bytes);
    const manifestEntry = zip.file('manifest.json');
    if (!manifestEntry) return false;
    const manifest = JSON.parse(await manifestEntry.async('string')) as Partial<ArchiveManifest>;
    return manifest.fileType === LAYOUTER_ARCHIVE_FILE_TYPE;
  } catch {
    return false;
  }
}

/**
 * Entpackt ein `.layouter`-ZIP-Archiv zurück in ein vollständiges `Project` (inkl. Grundriss & Foto-Assets)
 * sowie alle gespeicherten Zeitreise-Stände.
 */
export async function unpackProjectArchive(bytes: Uint8Array): Promise<UnpackedProjectArchive> {
  const zip = await JSZip.loadAsync(bytes);

  const manifestEntry = zip.file('manifest.json');
  const projectEntry = zip.file('project.json');
  if (!manifestEntry || !projectEntry) {
    throw new Error('Ungültiges .layouter-Archiv (manifest.json oder project.json fehlt)');
  }

  const manifest = JSON.parse(await manifestEntry.async('string')) as Partial<ArchiveManifest>;
  if (manifest.fileType !== LAYOUTER_ARCHIVE_FILE_TYPE) {
    throw new Error('ZIP-Datei ist kein natives .layouter-Projektarchiv');
  }

  const project = JSON.parse(await projectEntry.async('string')) as Project;

  // Grundriss-Asset wieder einbinden
  if (manifest.floorPlanAsset) {
    const fpFile = zip.file(manifest.floorPlanAsset);
    if (fpFile) {
      const fpBytes = await fpFile.async('uint8array');
      project.floorPlan = {
        ...project.floorPlan,
        imageDataUrl: bytesToDataUrl(fpBytes, mimeFromExtension(manifest.floorPlanAsset)),
      };
    }
  }

  // Foto-Assets wieder einbinden
  const photoAssets: Record<string, string> = {};
  if (manifest.photoAssetPaths) {
    for (const [assetId, assetPath] of Object.entries(manifest.photoAssetPaths)) {
      const phFile = zip.file(assetPath);
      if (!phFile) continue;
      const phBytes = await phFile.async('uint8array');
      photoAssets[assetId] = bytesToDataUrl(phBytes, mimeFromExtension(assetPath));
    }
  }
  if (Object.keys(photoAssets).length > 0) {
    project.photoAssets = photoAssets;
  }

  // Zeitreise-Verlauf wiederherstellen
  const snapshots: TimeMachineSnapshot[] = [];
  const histIndexEntry = zip.file('history/index.json');
  if (histIndexEntry) {
    try {
      const entries = JSON.parse(await histIndexEntry.async('string')) as HistoryIndexEntry[];
      for (const entry of entries) {
        const snapFile = zip.file(entry.file);
        if (!snapFile) continue;
        const snapProject = JSON.parse(await snapFile.async('string')) as Project;
        snapshots.push({
          id: entry.id,
          createdAt: entry.createdAt,
          pinned: Boolean(entry.pinned),
          label: entry.label,
          summary: entry.summary,
          project: snapProject,
        });
      }
    } catch (err) {
      console.warn('Zeitreise-Verlauf im Archiv konnte nicht vollständig gelesen werden:', err);
    }
  }

  return { project, snapshots };
}
