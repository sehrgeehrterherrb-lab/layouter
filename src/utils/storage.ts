import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { EquipmentTemplate, Project, TimeMachineSnapshot } from '../types/layout';

interface LayouterDB extends DBSchema {
  state: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = 'betriebs-layout-planer-db';
const DB_VERSION = 1;
const STORE_NAME = 'state';

let dbPromise: Promise<IDBPDatabase<LayouterDB>> | null = null;

function getDb(): Promise<IDBPDatabase<LayouterDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LayouterDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }
  return dbPromise;
}

export async function saveProjectToDb(project: Project): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_NAME, project, 'currentProject');
  } catch (err) {
    console.warn('IndexedDB Projekt-Speicherung fehlgeschlagen:', err);
  }
}

export async function loadProjectFromDb(): Promise<Project | null> {
  try {
    const db = await getDb();
    const data = await db.get(STORE_NAME, 'currentProject');
    return (data as Project) ?? null;
  } catch (err) {
    console.warn('IndexedDB Projekt-Laden fehlgeschlagen:', err);
    return null;
  }
}

export async function saveTimeMachineToDb(snapshots: TimeMachineSnapshot[]): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_NAME, snapshots, 'timeMachineSnapshots');
  } catch (err) {
    console.warn('IndexedDB Zeitreise-Speicherung fehlgeschlagen:', err);
  }
}

export async function loadTimeMachineFromDb(): Promise<TimeMachineSnapshot[]> {
  try {
    const db = await getDb();
    const data = await db.get(STORE_NAME, 'timeMachineSnapshots');
    return Array.isArray(data) ? (data as TimeMachineSnapshot[]) : [];
  } catch (err) {
    console.warn('IndexedDB Zeitreise-Laden fehlgeschlagen:', err);
    return [];
  }
}

export async function saveLocalLibraryToDb(templates: EquipmentTemplate[]): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_NAME, templates, 'localLibrary');
  } catch (err) {
    console.warn('IndexedDB lokale Bibliothek-Speicherung fehlgeschlagen:', err);
  }
}

export async function loadLocalLibraryFromDb(): Promise<EquipmentTemplate[] | null> {
  try {
    const db = await getDb();
    const localData = await db.get(STORE_NAME, 'localLibrary');
    if (Array.isArray(localData)) {
      return localData as EquipmentTemplate[];
    }
    // Fallback-Migration aus älterem 'globalLibrary'-Key
    const legacy = await db.get(STORE_NAME, 'globalLibrary');
    return Array.isArray(legacy) ? (legacy as EquipmentTemplate[]) : null;
  } catch (err) {
    console.warn('IndexedDB lokale Bibliothek-Laden fehlgeschlagen:', err);
    return null;
  }
}

/**
 * Minimale Typisierung für die Browser File System Access API (Chrome/Edge/WebView2),
 * damit „Speichern“ (Strg+S) eine bestehende `.layouter`-Datei direkt überschreiben kann.
 */
interface FileSystemWritableFileStreamLike {
  write(data: Blob | string): Promise<void>;
  close(): Promise<void>;
}

interface FileSystemFileHandleLike {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FileSystemWritableFileStreamLike>;
}

interface FilePickerWindow extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandleLike[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandleLike>;
}

let currentProjectFileHandle: FileSystemFileHandleLike | null = null;

export function hasFileSystemAccessApi(): boolean {
  const w = window as FilePickerWindow;
  return typeof w.showSaveFilePicker === 'function' && typeof w.showOpenFilePicker === 'function';
}

export function getCurrentProjectFileName(): string | null {
  return currentProjectFileHandle?.name ?? null;
}

export function clearCurrentProjectFileHandle(): void {
  currentProjectFileHandle = null;
}

/**
 * Öffnet eine `.layouter`-Projektdatei über die File System Access API (falls unterstützt)
 * und merkt sich das Handle, damit „Speichern“ danach direkt überschreiben kann.
 * Gibt `null` zurück, wenn der Nutzer abgebrochen hat, oder `'unsupported'` für `<input>`-Fallback.
 */
export async function openProjectFileNative(): Promise<
  { status: 'ok'; file: File; filename: string } | { status: 'cancelled' } | { status: 'unsupported' }
> {
  const w = window as FilePickerWindow;
  if (typeof w.showOpenFilePicker !== 'function') {
    return { status: 'unsupported' };
  }
  try {
    const [handle] = await w.showOpenFilePicker({
      multiple: false,
      types: [
        {
          description: 'Stellplan- oder ZSP-Projekt (.layouter, .zsplayout, .zip)',
          accept: {
            'application/octet-stream': ['.layouter', '.zsplayout'],
            'application/zip': ['.zip'],
          },
        },
        {
          description: 'Stellplan-Projekt (.layouter)',
          accept: { 'application/octet-stream': ['.layouter'] },
        },
        {
          description: 'ZSP-Layout / Export-ZIP (.zsplayout, .zip)',
          accept: {
            'application/octet-stream': ['.zsplayout'],
            'application/zip': ['.zip'],
          },
        },
      ],
    });
    if (!handle) return { status: 'cancelled' };
    const file = await handle.getFile();
    // Nur bei nativen .layouter-Dateien das Handle für Strg+S-Überschreiben merken
    if (/\.layouter$/i.test(handle.name)) {
      currentProjectFileHandle = handle;
    } else {
      currentProjectFileHandle = null;
    }
    return { status: 'ok', file, filename: handle.name };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'cancelled' };
    }
    return { status: 'unsupported' };
  }
}

/**
 * Speichert das Projekt entweder direkt in das aktuelle File-Handle (`saveAs = false`)
 * oder über „Speichern unter…“ (`saveAs = true`).
 * Fällt in Browsern ohne File System Access API sauber auf den klassischen Download zurück.
 */
export async function saveProjectFileNative(
  suggestedFilename: string,
  payload: unknown,
  saveAs = false,
): Promise<{ status: 'saved'; filename: string; overwritten: boolean } | { status: 'cancelled' }> {
  const blob =
    payload instanceof Blob
      ? payload
      : payload instanceof Uint8Array
        ? new Blob([payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength) as ArrayBuffer], {
            type: 'application/octet-stream',
          })
        : new Blob([JSON.stringify(payload, null, 2)], { type: 'application/octet-stream' });
  const w = window as FilePickerWindow;

  if (typeof w.showSaveFilePicker === 'function') {
    try {
      let handle = saveAs ? null : currentProjectFileHandle;
      let overwritten = Boolean(handle);

      if (!handle) {
        handle = await w.showSaveFilePicker({
          suggestedName: suggestedFilename,
          types: [
            {
              description: 'Stellplan-Projekt (.layouter)',
              accept: { 'application/octet-stream': ['.layouter'] },
            },
          ],
        });
        overwritten = false;
      }

      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      currentProjectFileHandle = handle;
      return { status: 'saved', filename: handle.name, overwritten };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { status: 'cancelled' };
      }
      // Falls Schreibrechte verloren gingen oder API blockiert: auf Download zurückfallen
    }
  }

  downloadBlobFile(suggestedFilename, blob);
  return { status: 'saved', filename: suggestedFilename, overwritten: false };
}

export function downloadBlobFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Lädt eine JSON-basierte Datei (.layouter / .layouter-bib) als Download im Browser herunter.
 * `application/octet-stream` verhindert, dass Browser automatisch `.json` anhängen.
 */
export function downloadJsonFile(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  downloadBlobFile(filename, new Blob([json], { type: 'application/octet-stream' }));
}

/**
 * Liest eine JSON-Datei vom Nutzer ein.
 */
export async function readJsonFile<T>(file: File): Promise<T> {
  const text = await file.text();
  return JSON.parse(text) as T;
}
