import { describe, expect, it } from 'vitest';
import type { EquipmentTemplate, FreePolygon, PlacedItem, ShapePart } from '../../types/layout';
import { STANDARD_TEMPLATES } from '../../data/defaultTemplates';
import {
  centerPartsOnBody,
  getFreePolygonMetrics,
  getFreeShapeMetrics,
  getItemEffectiveParts,
  getPartsBounds,
  getWorldBoundsForParts,
  isTemplateResizable,
} from '../geometry';

const sampleDesk: EquipmentTemplate = {
  id: 'tpl-test-desk',
  name: 'Test-Tisch',
  category: 'Tische',
  scope: 'global',
  createdAt: '2026-01-01T00:00:00.000Z',
  parts: [
    {
      id: 'body',
      role: 'body',
      kind: 'rect',
      x: -800,
      y: -400,
      width: 1600,
      height: 800,
      rotation: 0,
      fill: '#fff',
      stroke: '#000',
    },
    {
      id: 'clear',
      role: 'clearance',
      kind: 'rect',
      x: -800,
      y: 400,
      width: 1600,
      height: 900,
      rotation: 0,
      fill: '#93c5fd',
      stroke: '#2563eb',
    },
  ],
};

const sampleDoor: EquipmentTemplate = {
  id: 'tpl-test-door',
  name: 'Tür',
  category: 'Bauelemente',
  scope: 'global',
  createdAt: '2026-01-01T00:00:00.000Z',
  resizable: true,
  clearanceScalesWithWidth: true,
  parts: [
    {
      id: 'frame',
      role: 'body',
      kind: 'rect',
      x: -500,
      y: -100,
      width: 1000,
      height: 200,
      rotation: 0,
      fill: '#78350f',
      stroke: '#451a03',
    },
    {
      id: 'swing',
      role: 'clearance',
      kind: 'rect',
      x: -500,
      y: 100,
      width: 1000,
      height: 1000,
      rotation: 0,
      fill: '#fde68a',
      stroke: '#d97706',
    },
  ],
};

describe('geometry', () => {
  it('berechnet gedrehte Welt-Bounds (90° vertauscht Breite und Tiefe)', () => {
    const body = sampleDesk.parts.filter((p) => p.role === 'body');
    const b0 = getWorldBoundsForParts(body, 2000, 1000, 0);
    expect(b0.width).toBeCloseTo(1600);
    expect(b0.height).toBeCloseTo(800);
    expect(b0.minX).toBeCloseTo(1200);
    expect(b0.maxX).toBeCloseTo(2800);

    const b90 = getWorldBoundsForParts(body, 2000, 1000, 90);
    expect(b90.width).toBeCloseTo(800);
    expect(b90.height).toBeCloseTo(1600);
    expect(b90.minX).toBeCloseTo(1600);
    expect(b90.maxX).toBeCloseTo(2400);
  });

  it('zentriert Teilformen exakt auf der Mitte des physischen Body', () => {
    const raw: ShapePart[] = [
      {
        id: 'b',
        role: 'body',
        kind: 'rect',
        x: 500,
        y: 300,
        width: 1000,
        height: 400,
        rotation: 0,
        fill: '#fff',
        stroke: '#000',
      },
      {
        id: 'c',
        role: 'clearance',
        kind: 'rect',
        x: 500,
        y: 700,
        width: 1000,
        height: 800,
        rotation: 0,
        fill: '#eee',
        stroke: '#999',
      },
    ];
    const centered = centerPartsOnBody(raw);
    const bodyBounds = getPartsBounds(centered.filter((p) => p.role === 'body'));
    expect(bodyBounds.centerX).toBeCloseTo(0);
    expect(bodyBounds.centerY).toBeCloseTo(0);
    expect(centered[1].y).toBeCloseTo(200); // direkt bündig unterhalb des Body (maxY = 200)
  });

  it('skaliert Tür-Schwenkbereich proportional zur Türbreite bei konstanter Wandstärke', () => {
    expect(isTemplateResizable(sampleDoor)).toBe(true);
    expect(isTemplateResizable(sampleDesk)).toBe(false);

    const wideDoor: PlacedItem = {
      id: 'item-door',
      templateId: sampleDoor.id,
      layerId: 'layer-floorplan',
      x: 0,
      y: 0,
      rotation: 0,
      customWidthMm: 1500,
      customHeightMm: 200,
    };

    const parts = getItemEffectiveParts(sampleDoor, wideDoor);
    const frame = parts.find((p) => p.id === 'frame')!;
    const swing = parts.find((p) => p.id === 'swing')!;

    expect(frame.width).toBeCloseTo(1500);
    expect(frame.height).toBeCloseTo(200);
    // Schwenkbereich wächst von 1000×1000 auf 1500×1500 mit!
    expect(swing.width).toBeCloseTo(1500);
    expect(swing.height).toBeCloseTo(1500);
  });

  it('spiegelt asymmetrische Items sauber über flipY (Arbeitsbereich wechselt die Seite)', () => {
    const flipped: PlacedItem = {
      id: 'item-desk',
      templateId: sampleDesk.id,
      layerId: 'layer-furniture',
      x: 0,
      y: 0,
      rotation: 0,
      flipY: true,
    };

    const parts = getItemEffectiveParts(sampleDesk, flipped);
    const clear = parts.find((p) => p.role === 'clearance')!;
    // Vorher y = +400..+1300, nach flipY: y = -1300..-400
    expect(clear.y).toBeCloseTo(-1300);
    expect(clear.y + clear.height).toBeCloseTo(-400);
  });

  it('berechnet Fläche (m²) und Umfang für Polygone, Rechtecke und Kreise korrekt', () => {
    // 4 m × 3 m Rechteck als Polygon = 12 m², Umfang 14 m
    const polyMetrics = getFreePolygonMetrics([0, 0, 4000, 0, 4000, 3000, 0, 3000], true);
    expect(polyMetrics.areaSqm).toBeCloseTo(12);
    expect(polyMetrics.perimeterMm).toBeCloseTo(14000);

    const rectShape: FreePolygon = {
      id: 'rect-1',
      layerId: 'layer-furniture',
      label: 'Fläche',
      kind: 'rect',
      x: 1000,
      y: 1000,
      width: 2000,
      height: 1500,
      rotation: 0,
      points: [],
      closed: true,
      stroke: '#000',
      strokeWidthMm: 20,
      fill: '#fff',
      fillOpacity: 0.5,
    };
    const rectMetrics = getFreeShapeMetrics(rectShape);
    expect(rectMetrics.areaSqm).toBeCloseTo(3);
    expect(rectMetrics.minX).toBeCloseTo(0);
    expect(rectMetrics.maxX).toBeCloseTo(2000);

    const circleShape: FreePolygon = {
      ...rectShape,
      id: 'circle-1',
      kind: 'circle',
      width: 2000,
      height: 2000, // Radius 1 m -> Fläche pi m²
    };
    expect(getFreeShapeMetrics(circleShape).areaSqm).toBeCloseTo(Math.PI, 4);
  });

  it('skaliert runden Viertelkreis-Schwenkbereich der Standard-Tür und Doppelflügeltür proportional bei abweichender Wandstärke', () => {
    const tuer = STANDARD_TEMPLATES.find((t) => t.id === 'tpl-bau-tuer-100')!;
    const doppelTuer = STANDARD_TEMPLATES.find((t) => t.id === 'tpl-bau-doppeltuer-180')!;
    expect(tuer).toBeDefined();
    expect(doppelTuer).toBeDefined();
    expect(tuer.clearanceScalesWithWidth).toBe(true);
    expect(doppelTuer.clearanceScalesWithWidth).toBe(true);

    const wideDoor: PlacedItem = {
      id: 'item-round-door',
      templateId: tuer.id,
      layerId: 'layer-floorplan',
      x: 0,
      y: 0,
      rotation: 0,
      customWidthMm: 1200,
      customHeightMm: 300, // doppelt so dicke Wand (150 -> 300 mm)
    };
    const parts = getItemEffectiveParts(tuer, wideDoor);
    const frame = parts.find((p) => p.role === 'body')!;
    const swing = parts.find((p) => p.kind === 'polygon' && p.role === 'clearance')!;
    expect(frame.height).toBeCloseTo(300);

    // Viertelkreis-Schwenkbereich muss Breite == Höhe == 1200 mm behalten (kein Oval durch Wandstärke!)
    const swingBounds = getPartsBounds([swing]);
    expect(swingBounds.width).toBeCloseTo(1200, 0);
    expect(swingBounds.height).toBeCloseTo(1200, 0);
    // Schließt bündig an der unteren Zargenkante (y = +150) an
    expect(swingBounds.minY).toBeCloseTo(150, 0);
  });
});
