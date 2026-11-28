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
 * Lädt eine JSON-basierte Datei (.layouter / .layouter-bib) als Download im Browser herunter.
 * `application/octet-stream` verhindert, dass Browser automatisch `.json` anhängen.
 */
export function downloadJsonFile(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/octet-stream' });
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
