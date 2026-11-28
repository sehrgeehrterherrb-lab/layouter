import { describe, expect, it } from 'vitest';
import type { EquipmentTemplate, FreePolygon, PlacedItem } from '../../types/layout';
import { buildRulerScene, computeAutoRuler } from '../rulerGeometry';

const boxTemplate: EquipmentTemplate = {
  id: 'tpl-box',
  name: 'Regal',
  category: 'Regale',
  scope: 'global',
  createdAt: '2026-01-01T00:00:00.000Z',
  parts: [
    {
      id: 'b',
      role: 'body',
      kind: 'rect',
      x: -500,
      y: -500,
      width: 1000,
      height: 1000,
      rotation: 0,
      fill: '#00A2E8',
      stroke: '#006699',
    },
  ],
};

const resolve = (id: string) => (id === boxTemplate.id ? boxTemplate : undefined);

describe('rulerGeometry (PowerToys Auto-Abstand)', () => {
  it('misst im freien Gang exakt die lichte Breite zwischen zwei Objekten', () => {
    // Linkes Regal: X = 0..1000, Rechtes Regal: X = 2800..3800 -> Gangbreite exakt 1800 mm
    const items: PlacedItem[] = [
      { id: 'left', templateId: boxTemplate.id, layerId: 'l', x: 500, y: 1000, rotation: 0 },
      { id: 'right', templateId: boxTemplate.id, layerId: 'l', x: 3300, y: 1000, rotation: 0 },
    ];
    const scene = buildRulerScene(items, [], resolve, false);
    const res = computeAutoRuler(scene, 1900, 1000);

    expect(res.mode).toBe('space');
    const hLine = res.lines.find((l) => l.orientation === 'h');
    expect(hLine).toBeDefined();
    expect(hLine!.bothBounded).toBe(true);
    expect(hLine!.distanceMm).toBe(1800);
    expect(hLine!.x1).toBeCloseTo(1000);
    expect(hLine!.x2).toBeCloseTo(2800);
  });

  it('misst innerhalb eines Raum-Polygons lichte Innenbreite und -höhe', () => {
    const room: FreePolygon = {
      id: 'room-1',
      layerId: 'layer-floorplan',
      label: 'Halle',
      kind: 'polygon',
      points: [0, 0, 10000, 0, 10000, 6000, 0, 6000],
      closed: true,
      stroke: '#334155',
      strokeWidthMm: 100,
      fill: null,
      fillOpacity: 0,
    };
    const scene = buildRulerScene([], [room], resolve, false);
    const res = computeAutoRuler(scene, 3000, 2500);

    expect(res.mode).toBe('space');
    const hLine = res.lines.find((l) => l.orientation === 'h');
    const vLine = res.lines.find((l) => l.orientation === 'v');
    expect(hLine?.distanceMm).toBe(10000);
    expect(vLine?.distanceMm).toBe(6000);
  });

  it('schaltet beim Hovern über einem Objekt in den Objekt-Abstands-Modus (4 Richtungen)', () => {
    const items: PlacedItem[] = [
      // Mitte: X = 2000..3000, Y = 2000..3000
      { id: 'center', templateId: boxTemplate.id, layerId: 'l', x: 2500, y: 2500, rotation: 0 },
      // Links: X = 0..1000 -> Abstand 1000 mm
      { id: 'west', templateId: boxTemplate.id, layerId: 'l', x: 500, y: 2500, rotation: 0 },
      // Rechts: X = 4500..5500 -> Abstand 1500 mm
      { id: 'east', templateId: boxTemplate.id, layerId: 'l', x: 5000, y: 2500, rotation: 0 },
      // Oben: Y = 200..1200 -> Abstand 800 mm
      { id: 'north', templateId: boxTemplate.id, layerId: 'l', x: 2500, y: 700, rotation: 0 },
    ];
    const scene = buildRulerScene(items, [], resolve, false);
    const res = computeAutoRuler(scene, 2500, 2500);

    expect(res.mode).toBe('object');
    expect(res.hoveredBox).toBeDefined();

    const distances = res.lines.map((l) => l.distanceMm).sort((a, b) => a - b);
    expect(distances).toEqual([800, 1000, 1500]);
  });
});
