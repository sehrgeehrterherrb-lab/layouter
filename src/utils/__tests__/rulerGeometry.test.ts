import { describe, expect, it } from 'vitest';
import type { EquipmentTemplate, FreePolygon, PlacedItem } from '../../types/layout';
import {
  buildRulerScene,
  computeAutoRuler,
  type FloorPlanEdgeMap,
} from '../rulerGeometry';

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

  it('kombiniert im Hybrid-Modus gescannte Grundriss-Wände mit Vektor-Objekten', () => {
    // Synthetische Grundriss-Kantenkarte: 400×200 px, 10 mm/px (= 4000×2000 mm), weißer Grund (255)
    // Linke dicke Wand bei x = 20..24 px (= 200..240 mm) -> Innenkante bei 240 mm (von rechts kommend: 240 mm)
    const width = 400;
    const height = 200;
    const luma = new Uint8Array(width * height).fill(255);
    for (let y = 0; y < height; y++) {
      for (let x = 20; x <= 24; x++) {
        luma[y * width + x] = 20; // schwarze 5-px-Wand
      }
      // Dünne 1-px-Hilfslinie bei x = 100 px (= 1000 mm)
      luma[y * width + 100] = 60;
    }
    const edgeMap: FloorPlanEdgeMap = {
      width,
      height,
      offsetX: 0,
      offsetY: 0,
      mmPerPx: 10,
      luma,
    };

    // Platziertes Regal rechts: X = 2000..3000, Y = 500..1500
    const items: PlacedItem[] = [
      { id: 'shelf', templateId: boxTemplate.id, layerId: 'l', x: 2500, y: 1000, rotation: 0 },
    ];
    const scene = buildRulerScene(items, [], resolve, false);

    // 1) Modus 'off' (Nur Objekte): ignoriert den Grundriss komplett -> nur rechts zum Regal gebunden
    const offRes = computeAutoRuler(scene, 1500, 1000, { edgeMap, mode: 'off' });
    const offH = offRes.lines.find((l) => l.orientation === 'h')!;
    expect(offH.bothBounded).toBe(false);
    expect(offH.distanceMm).toBe(500);

    // 2) Modus 'normal' (+ Grundriss): erkennt auch die scharfe 1-px-Linie bei x = 1000 mm -> Breite 1000..2000 = 1000 mm
    const normRes = computeAutoRuler(scene, 1500, 1000, { edgeMap, mode: 'normal' });
    const normH = normRes.lines.find((l) => l.orientation === 'h')!;
    expect(normH.bothBounded).toBe(true);
    expect(normH.distanceMm).toBe(1000);

    // 3) Modus 'strong' (+ Dicke Wände): ignoriert die 1-px-Linie und misst bis zur dicken Wand bei x = 240 mm -> 2000 - 240 = 1760 mm
    const strongRes = computeAutoRuler(scene, 1500, 1000, { edgeMap, mode: 'strong' });
    const strongH = strongRes.lines.find((l) => l.orientation === 'h')!;
    expect(strongH.bothBounded).toBe(true);
    expect(strongH.distanceMm).toBe(1760);

    // 4) Objekt-Abstands-Modus über dem Regal (X = 2000..3000) misst in 'strong' direkt zur gescannten Wand bei x = 240 mm!
    const objRes = computeAutoRuler(scene, 2500, 1000, { edgeMap, mode: 'strong' });
    expect(objRes.mode).toBe('object');
    const leftGap = objRes.lines.find((l) => l.orientation === 'h' && l.x2 === 2000);
    expect(leftGap).toBeDefined();
    expect(leftGap!.distanceMm).toBe(1760);
  });
});
