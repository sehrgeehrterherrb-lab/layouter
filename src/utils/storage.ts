import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { EquipmentTemplate, Project } from '../types/layout';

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

export async function saveLibraryToDb(templates: EquipmentTemplate[]): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_NAME, templates, 'globalLibrary');
  } catch (err) {
    console.warn('IndexedDB Bibliothek-Speicherung fehlgeschlagen:', err);
  }
}

export async function loadLibraryFromDb(): Promise<EquipmentTemplate[] | null> {
  try {
    const db = await getDb();
    const data = await db.get(STORE_NAME, 'globalLibrary');
    return (data as EquipmentTemplate[]) ?? null;
  } catch (err) {
    console.warn('IndexedDB Bibliothek-Laden fehlgeschlagen:', err);
    return null;
  }
}

export async function loadLibraryDefaultsVersion(): Promise<number> {
  try {
    const db = await getDb();
    const v = await db.get(STORE_NAME, 'libraryDefaultsVersion');
    return typeof v === 'number' ? v : 1;
  } catch {
    return 1;
  }
}

export async function saveLibraryDefaultsVersion(version: number): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_NAME, version, 'libraryDefaultsVersion');
  } catch (err) {
    console.warn('IndexedDB Versions-Speicherung fehlgeschlagen:', err);
  }
}

/**
 * Lädt eine JSON-Datei als Download im Browser herunter.
 */
export function downloadJsonFile(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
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
 * Liest eine JSON-Datei vom Nutzer ein.
 */
export async function readJsonFile<T>(file: File): Promise<T> {
  const text = await file.text();
  return JSON.parse(text) as T;
}
