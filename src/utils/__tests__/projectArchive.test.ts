import { describe, expect, it } from 'vitest';
import type { Project, TimeMachineSnapshot } from '../../types/layout';
import {
  isLayouterArchiveZip,
  isZipBuffer,
  packProjectArchive,
  unpackProjectArchive,
} from '../projectArchive';
import { createTimeMachineSnapshot } from '../timeMachine';

// 1x1 transparent PNG data URL
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function makeSampleProject(): Project {
  return {
    fileType: 'layouter-project',
    version: '3.0.0',
    meta: { name: 'Archiv-Test', updatedAt: '2026-12-18T12:00:00.000Z' },
    floorPlan: {
      mode: 'import',
      imageDataUrl: TINY_PNG,
      imageWidthPx: 1000,
      imageHeightPx: 600,
      pxPerMm: 0.1,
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
    ],
    embeddedTemplates: {},
    items: [],
    workstations: [],
    zones: { cellSizeMm: 200, definitions: [] },
    dimensions: [],
    annotations: [],
    polygons: [],
    photos: [
      {
        id: 'photo-1',
        layerId: 'layer-floorplan',
        assetId: 'img-used',
        x: 1000,
        y: 1000,
        width: 2000,
        height: 1500,
        rotation: 0,
        caption: 'Montagepunkt',
        hasPointer: true,
        pointerX: 500,
        pointerY: 1800,
      },
    ],
    photoAssets: {
      'img-used': TINY_PNG,
      'img-orphan': TINY_PNG,
    },
  };
}

describe('projectArchive (.layouter ZIP container)', () => {
  it('verpackt und entpackt Grundriss, referenzierte Fotos und Zeitreise-Stände verlustfrei', async () => {
    const project = makeSampleProject();
    const snap1: TimeMachineSnapshot = createTimeMachineSnapshot(project, {
      pinned: true,
      label: 'Vor Termin',
      nowMs: Date.parse('2026-12-18T10:00:00.000Z'),
    });

    const bytes = await packProjectArchive(project, [snap1]);
    expect(isZipBuffer(bytes)).toBe(true);
    expect(await isLayouterArchiveZip(bytes)).toBe(true);

    const unpacked = await unpackProjectArchive(bytes);
    expect(unpacked.project.meta.name).toBe('Archiv-Test');
    expect(unpacked.project.floorPlan.imageDataUrl).toBe(TINY_PNG);
    expect(unpacked.project.photos).toHaveLength(1);
    expect(unpacked.project.photoAssets?.['img-used']).toBe(TINY_PNG);
    // Unreferenziertes Foto-Asset wird beim Speichern sauber bereinigt
    expect(unpacked.project.photoAssets?.['img-orphan']).toBeUndefined();

    expect(unpacked.snapshots).toHaveLength(1);
    expect(unpacked.snapshots[0].pinned).toBe(true);
    expect(unpacked.snapshots[0].label).toBe('Vor Termin');
    // Snapshot im Archiv dupliziert das Grundrissbild nicht
    expect(unpacked.snapshots[0].project.floorPlan.imageDataUrl).toBeUndefined();
  });

  it('erkennt Nicht-ZIP-Daten sauber als false', async () => {
    const plainJson = new TextEncoder().encode('{"fileType":"layouter-project"}');
    expect(isZipBuffer(plainJson)).toBe(false);
    expect(await isLayouterArchiveZip(plainJson)).toBe(false);
  });
});
