import { describe, expect, it } from 'vitest';
import type { FreePolygon } from '../../types/layout';
import { getFreePolygonMetrics } from '../geometry';
import { unionFreeShapes } from '../polygonUnion';

const makeRect = (id: string, x: number, y: number, width: number, height: number): FreePolygon => ({
  id,
  layerId: 'layer-furniture',
  kind: 'rect',
  x,
  y,
  width,
  height,
  rotation: 0,
  points: [],
  closed: true,
  stroke: '#334155',
  strokeWidthMm: 20,
  fill: '#cbd5e1',
  fillOpacity: 1,
});

describe('polygonUnion (Formen verschmelzen)', () => {
  it('verschmilzt zwei sich berührende Rechtecke zu einem sauberen 6-Eck-L-Tisch', () => {
    // Oberer Schenkel: X = 0..2000, Y = 0..800 (Mitte 1000, 400)
    // Rechter Schenkel: X = 1200..2000, Y = 800..2000 (Mitte 1600, 1400)
    // Gesamtfläche: 2.0*0.8 + 0.8*1.2 = 1.6 + 0.96 = 2.56 m²
    const top = makeRect('r1', 1000, 400, 2000, 800);
    const right = makeRect('r2', 1600, 1400, 800, 1200);

    const res = unionFreeShapes([top, right]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.polygons).toHaveLength(1);
    const pts = res.polygons[0];
    // Ein sauberer L-Tisch hat exakt 6 Eckpunkte (= 12 Zahlen)
    expect(pts.length).toBe(12);
    const metrics = getFreePolygonMetrics(pts, true);
    expect(metrics.areaSqm).toBeCloseTo(2.56, 2);
  });

  it('meldet sauber einen Hinweis, wenn zwei Formen sich gar nicht berühren', () => {
    const a = makeRect('a', 0, 0, 1000, 1000);
    const b = makeRect('b', 3000, 0, 1000, 1000);

    const res = unionFreeShapes([a, b]);
    expect(res.ok).toBe(false);
  });
});
