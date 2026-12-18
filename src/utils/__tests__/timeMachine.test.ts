import { describe, expect, it } from 'vitest';
import type { Project } from '../../types/layout';
import {
  buildSnapshotSummary,
  createTimeMachineSnapshot,
  hydrateSnapshotForPreview,
  pruneTimeMachineSnapshots,
  shouldCreateAutoSnapshot,
  upsertSaveSnapshot,
} from '../timeMachine';

function makeProject(itemCount: number): Project {
  return {
    fileType: 'layouter-project',
    version: '3.0.0',
    meta: { name: 'Test', updatedAt: '2026-12-18T12:00:00.000Z' },
    floorPlan: {
      mode: 'import',
      imageDataUrl: 'data:image/png;base64,AAAA',
      opacity: 0.85,
      locked: true,
      offsetX: 0,
      offsetY: 0,
    },
    layers: [
      {
        id: 'layer-floorplan',
        parentId: null,
        name: 'Grundriss',
        type: 'floorplan',
        visible: true,
        locked: true,
        opacity: 1,
        order: 0,
      },
      {
        id: 'var-1',
        parentId: 'layer-floorplan',
        name: 'Variante 1',
        type: 'variant',
        visible: true,
        locked: true,
        opacity: 1,
        order: 0,
      },
    ],
    embeddedTemplates: {},
    items: Array.from({ length: itemCount }, (_, i) => ({
      id: `item-${i}`,
      templateId: 'tpl-1',
      layerId: 'var-1',
      x: i * 100,
      y: 0,
      rotation: 0,
    })),
    workstations: [],
    zones: { cellSizeMm: 200, definitions: [] },
    dimensions: [],
    annotations: [],
    polygons: [],
    photos: [],
    photoAssets: { 'img-1': 'data:image/jpeg;base64,BBBB' },
  };
}

describe('timeMachine', () => {
  it('erzeugt bei inaktivem Browser (changeScore = 0) niemals Auto-Snapshots', () => {
    expect(shouldCreateAutoSnapshot({ changeScore: 0, elapsedMs: 60 * 60_000 })).toBe(false);
    expect(shouldCreateAutoSnapshot({ changeScore: 2, elapsedMs: 12 * 60_000 })).toBe(false);
    expect(shouldCreateAutoSnapshot({ changeScore: 3, elapsedMs: 10 * 60_000 })).toBe(true);
    expect(shouldCreateAutoSnapshot({ changeScore: 25, elapsedMs: 3 * 60_000 })).toBe(true);
    expect(shouldCreateAutoSnapshot({ changeScore: 25, elapsedMs: 60_000 })).toBe(false);
  });

  it('fasst schnelles Mehrfach-Speichern innerhalb von 5 Min zusammen, schützt aber angepinnte Meilensteine', () => {
    const t0 = Date.parse('2026-12-18T12:00:00.000Z');
    const p1 = makeProject(5);
    const p2 = makeProject(8);

    const list1 = upsertSaveSnapshot([], p1, 4, t0);
    expect(list1).toHaveLength(1);

    // 2 Minuten später nochmal Strg+S -> fasst mit letztem unpinned Stand zusammen
    const list2 = upsertSaveSnapshot(list1, p2, 3, t0 + 2 * 60_000);
    expect(list2).toHaveLength(1);
    expect(list2[0].project.items).toHaveLength(8);

    // Wenn der letzte Stand angepinnt ist, wird stattdessen ein neuer Stand angehängt
    const pinnedList = [{ ...list2[0], pinned: true }];
    const list3 = upsertSaveSnapshot(pinnedList, makeProject(10), 2, t0 + 3 * 60_000);
    expect(list3).toHaveLength(2);
  });

  it('dünnt ältere Auto-Stände aus, löscht aber niemals angepinnte Meilensteine', () => {
    const now = Date.parse('2026-12-18T18:00:00.000Z');
    const pinOld = createTimeMachineSnapshot(makeProject(1), {
      pinned: true,
      label: 'Wichtig',
      nowMs: now - 5 * 24 * 60 * 60_000,
    });
    // Zwei Auto-Stände in derselben Stunde vor 6 Stunden -> nur der jüngere bleibt
    const h6a = createTimeMachineSnapshot(makeProject(2), {
      pinned: false,
      nowMs: now - 6 * 60 * 60_000 - 20 * 60_000,
    });
    const h6b = createTimeMachineSnapshot(makeProject(4), {
      pinned: false,
      nowMs: now - 6 * 60 * 60_000 - 5 * 60_000,
    });

    const pruned = pruneTimeMachineSnapshots([pinOld, h6a, h6b], now);
    expect(pruned.some((s) => s.id === pinOld.id)).toBe(true);
    expect(pruned.filter((s) => !s.pinned)).toHaveLength(1);
    expect(pruned.find((s) => !s.pinned)?.project.items).toHaveLength(4);
  });

  it('rehydriert Grundriss- & Foto-Assets für die Vorschau und erzeugt Delta-Zusammenfassungen', () => {
    const p1 = makeProject(3);
    const p2 = makeProject(9);
    const snap = createTimeMachineSnapshot(p2, { previousProject: p1 });

    expect(snap.summary).toContain('+6 Obj.');
    expect(snap.project.floorPlan.imageDataUrl).toBeUndefined();
    expect(buildSnapshotSummary(p2, p1)).toBe('+6 Obj.');

    const hydrated = hydrateSnapshotForPreview(snap, p1);
    expect(hydrated.floorPlan.imageDataUrl).toBe('data:image/png;base64,AAAA');
    expect(hydrated.photoAssets?.['img-1']).toBe('data:image/jpeg;base64,BBBB');
  });
});
