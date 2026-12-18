import type { Project, TimeMachineSnapshot } from '../types/layout';
import { ROOT_FLOORPLAN_LAYER_ID } from './layerTree';
import { stripBinaryAssetsFromProject } from './projectArchive';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const AUTO_SNAPSHOT_MIN_ELAPSED_MS = 10 * MINUTE_MS;
export const AUTO_SNAPSHOT_BURST_ELAPSED_MS = 3 * MINUTE_MS;
export const AUTO_SNAPSHOT_BURST_SCORE = 25;
export const AUTO_SNAPSHOT_MIN_SCORE = 3;
export const SAVE_COALESCE_WINDOW_MS = 5 * MINUTE_MS;
export const MAX_AUTO_SNAPSHOTS = 40;

function makeSnapshotId(nowMs: number): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return `tm-${nowMs.toString(36)}-${rand}`;
}

function countProjectStats(project: Project) {
  const variants = project.layers.filter((l) => l.parentId === ROOT_FLOORPLAN_LAYER_ID).length;
  return {
    items: project.items.length,
    variants,
    zones: project.zones.definitions.length,
    dimensions: project.dimensions.length,
    photos: (project.photos ?? []).length,
  };
}

/**
 * Erstellt eine kompakte, menschlich lesbare Kurz-Zusammenfassung für einen Zeitreise-Stand.
 * Wenn ein Vorgängerstand bekannt ist, werden Deltas (+12 Obj., -2 …) hervorgehoben.
 */
export function buildSnapshotSummary(project: Project, previousProject?: Project | null): string {
  const cur = countProjectStats(project);
  if (!previousProject) {
    const parts = [`${cur.items} Obj.`, `${cur.variants} Var.`];
    if (cur.zones > 0) parts.push(`${cur.zones} Zonen`);
    if (cur.photos > 0) parts.push(`${cur.photos} Fotos`);
    return parts.join(' · ');
  }

  const prev = countProjectStats(previousProject);
  const deltas: string[] = [];
  const fmtDelta = (d: number, unit: string) => `${d > 0 ? '+' : ''}${d} ${unit}`;

  if (cur.items !== prev.items) deltas.push(fmtDelta(cur.items - prev.items, 'Obj.'));
  if (cur.variants !== prev.variants) deltas.push(fmtDelta(cur.variants - prev.variants, 'Var.'));
  if (cur.zones !== prev.zones) deltas.push(fmtDelta(cur.zones - prev.zones, 'Zonen'));
  if (cur.dimensions !== prev.dimensions) deltas.push(fmtDelta(cur.dimensions - prev.dimensions, 'Maße'));
  if (cur.photos !== prev.photos) deltas.push(fmtDelta(cur.photos - prev.photos, 'Fotos'));

  if (deltas.length > 0) {
    return deltas.slice(0, 3).join(', ');
  }
  return `Bearbeitet (${cur.items} Obj.)`;
}

/**
 * Erzeugt einen speicherschonenden Zeitreise-Snapshot (ohne Grundriss- & Foto-Binärdaten).
 */
export function createTimeMachineSnapshot(
  project: Project,
  options: {
    pinned?: boolean;
    label?: string;
    previousProject?: Project | null;
    nowMs?: number;
  } = {},
): TimeMachineSnapshot {
  const nowMs = options.nowMs ?? Date.now();
  const lean = structuredClone(stripBinaryAssetsFromProject(project));
  return {
    id: makeSnapshotId(nowMs),
    createdAt: new Date(nowMs).toISOString(),
    pinned: Boolean(options.pinned),
    label: options.label?.trim() || undefined,
    summary: buildSnapshotSummary(lean, options.previousProject),
    project: lean,
  };
}

/**
 * Rehydriert einen schlanken Zeitreise-Snapshot mit Grundrissbild & Foto-Assets des Live-Projekts,
 * damit er vollständig auf dem Canvas gerendert (und daraus kopiert) werden kann.
 */
export function hydrateSnapshotForPreview(
  snapshot: TimeMachineSnapshot,
  liveProject: Project,
): Project {
  const snap = snapshot.project;
  return {
    ...snap,
    floorPlan: {
      ...snap.floorPlan,
      imageDataUrl:
        snap.floorPlan.imageDataUrl ??
        (snap.floorPlan.mode === 'import' ? liveProject.floorPlan.imageDataUrl : undefined),
    },
    photoAssets: {
      ...(liveProject.photoAssets ?? {}),
      ...(snap.photoAssets ?? {}),
    },
  };
}

/**
 * Entscheidet anhand Aktivitäts-Score und verstrichener Zeit, ob ein automatischer
 * Hintergrund-Stand gezogen werden soll. Bei inaktivem Browser (score = 0) immer false!
 */
export function shouldCreateAutoSnapshot(params: {
  changeScore: number;
  elapsedMs: number;
}): boolean {
  if (params.changeScore <= 0) return false;
  if (
    params.elapsedMs >= AUTO_SNAPSHOT_MIN_ELAPSED_MS &&
    params.changeScore >= AUTO_SNAPSHOT_MIN_SCORE
  ) {
    return true;
  }
  if (
    params.elapsedMs >= AUTO_SNAPSHOT_BURST_ELAPSED_MS &&
    params.changeScore >= AUTO_SNAPSHOT_BURST_SCORE
  ) {
    return true;
  }
  return false;
}

/**
 * Bestimmt den Ausdünnungs-Zeitraum („Bucket“) nach Apple-Time-Machine-Prinzip:
 * - < 2 Stunden: 10-Minuten-Takt
 * - 2–24 Stunden: 1-Stunden-Takt
 * - > 24 Stunden: 1 Stand pro Kalendertag
 */
function getPruningBucketKey(timestampMs: number, nowMs: number): string {
  const ageMs = Math.max(0, nowMs - timestampMs);
  if (ageMs < 2 * HOUR_MS) {
    return `10m:${Math.floor(timestampMs / (10 * MINUTE_MS))}`;
  }
  if (ageMs < DAY_MS) {
    return `1h:${Math.floor(timestampMs / HOUR_MS)}`;
  }
  const d = new Date(timestampMs);
  return `1d:${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Dünnt automatische Stände altersabhängig aus, während angepinnte Meilensteine
 * (`pinned === true`) niemals automatisch entfernt werden.
 */
export function pruneTimeMachineSnapshots(
  snapshots: readonly TimeMachineSnapshot[],
  nowMs: number = Date.now(),
  maxAutoSnapshots: number = MAX_AUTO_SNAPSHOTS,
): TimeMachineSnapshot[] {
  const sorted = [...snapshots].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );

  const pinned: TimeMachineSnapshot[] = [];
  const autoByBucket = new Map<string, TimeMachineSnapshot>();

  for (const snap of sorted) {
    if (snap.pinned) {
      pinned.push(snap);
      continue;
    }
    const ts = Date.parse(snap.createdAt);
    const key = Number.isFinite(ts) ? getPruningBucketKey(ts, nowMs) : snap.id;
    // Da chronologisch sortiert, überschreibt der jeweils jüngste Stand im Bucket den älteren
    autoByBucket.set(key, snap);
  }

  let autoKept = Array.from(autoByBucket.values()).sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
  if (autoKept.length > maxAutoSnapshots) {
    autoKept = autoKept.slice(autoKept.length - maxAutoSnapshots);
  }

  return [...pinned, ...autoKept].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
}

/**
 * Fügt beim manuellen Speichern (Strg+S) einen Zeitreise-Stand hinzu oder fasst ihn
 * bei schnellem Mehrfach-Speichern innerhalb von 5 Minuten mit dem letzten Auto-Stand zusammen.
 */
export function upsertSaveSnapshot(
  snapshots: readonly TimeMachineSnapshot[],
  project: Project,
  changeScore: number,
  nowMs: number = Date.now(),
): TimeMachineSnapshot[] {
  if (changeScore <= 0 && snapshots.length > 0) {
    return [...snapshots];
  }

  const sorted = [...snapshots].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
  const last = sorted[sorted.length - 1];
  const prevProject = last?.project ?? null;

  if (last && !last.pinned) {
    const lastTs = Date.parse(last.createdAt);
    if (Number.isFinite(lastTs) && nowMs - lastTs < SAVE_COALESCE_WINDOW_MS) {
      const prevBeforeLast = sorted.length >= 2 ? sorted[sorted.length - 2].project : null;
      const updated = createTimeMachineSnapshot(project, {
        pinned: false,
        previousProject: prevBeforeLast,
        nowMs,
      });
      const next = [...sorted.slice(0, -1), { ...updated, id: last.id }];
      return pruneTimeMachineSnapshots(next, nowMs);
    }
  }

  const created = createTimeMachineSnapshot(project, {
    pinned: false,
    previousProject: prevProject,
    nowMs,
  });
  return pruneTimeMachineSnapshots([...sorted, created], nowMs);
}

/**
 * Formatiert einen ISO-Zeitstempel lesbar für die Zeitreise-Leiste (z. B. "Heute 18:40", "Gestern 14:15", "12.12. 09:30").
 */
export function formatSnapshotTimestamp(iso: string, nowMs: number = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const d = new Date(ts);
  const now = new Date(nowMs);
  const timeStr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(d, now)) return `Heute ${timeStr}`;
  const yesterday = new Date(nowMs - DAY_MS);
  if (sameDay(d, yesterday)) return `Gestern ${timeStr}`;

  const dateStr = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  return `${dateStr} ${timeStr}`;
}
