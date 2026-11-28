import { describe, expect, it } from 'vitest';
import type { Layer } from '../../types/layout';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  createDefaultLayerTree,
  findDefaultActiveLayerId,
  getLayerEffectiveOpacity,
  getLayerZOrderMap,
  getSubtreeLayerIds,
  isLayerEffectivelyLocked,
  isLayerEffectivelyVisible,
  normalizeLayerTree,
} from '../layerTree';

describe('layerTree', () => {
  it('vererbt Sichtbarkeit, Sperre und Deckkraft von Variante auf Unterebenen', () => {
    const layers = createDefaultLayerTree().map((l) => {
      if (l.id === 'layer-variant-1') {
        return { ...l, visible: false, locked: true, opacity: 0.5 };
      }
      if (l.id === 'layer-furniture') {
        return { ...l, opacity: 0.5 };
      }
      return l;
    });

    expect(isLayerEffectivelyVisible('layer-furniture', layers)).toBe(false);
    expect(isLayerEffectivelyLocked('layer-furniture', layers)).toBe(true);
    expect(getLayerEffectiveOpacity('layer-furniture', layers)).toBeCloseTo(0.25);

    // Grundriss-Root bleibt unabhängig von Varianten-Einstellungen
    expect(isLayerEffectivelyVisible(ROOT_FLOORPLAN_LAYER_ID, layers)).toBe(true);
    expect(isLayerEffectivelyLocked(ROOT_FLOORPLAN_LAYER_ID, layers)).toBe(false);
  });

  it('versteckt/sperrt Grundriss nur für sich selbst, nicht für Varianten darunter', () => {
    const layers = createDefaultLayerTree().map((l) =>
      l.id === ROOT_FLOORPLAN_LAYER_ID ? { ...l, visible: false, locked: true, opacity: 0.4 } : l,
    );

    expect(isLayerEffectivelyVisible(ROOT_FLOORPLAN_LAYER_ID, layers)).toBe(false);
    expect(isLayerEffectivelyLocked(ROOT_FLOORPLAN_LAYER_ID, layers)).toBe(true);
    expect(getLayerEffectiveOpacity(ROOT_FLOORPLAN_LAYER_ID, layers)).toBeCloseTo(0.4);

    // Varianten & Betriebsmittel bleiben sichtbar, entsperrt und voll deckend
    expect(isLayerEffectivelyVisible('layer-furniture', layers)).toBe(true);
    expect(isLayerEffectivelyLocked('layer-furniture', layers)).toBe(false);
    expect(getLayerEffectiveOpacity('layer-furniture', layers)).toBe(1);
  });

  it('berechnet die Painter-Order (Z-Reihenfolge) konsistent zum Baum', () => {
    const layers = createDefaultLayerTree();
    const z = getLayerZOrderMap(layers);

    expect(z.get(ROOT_FLOORPLAN_LAYER_ID)).toBe(-1);
    expect(z.get('layer-zones')!).toBeLessThan(z.get('layer-furniture')!);
    expect(z.get('layer-furniture')!).toBeLessThan(z.get('layer-dimensions')!);
    expect(z.get('layer-dimensions')!).toBeLessThan(z.get('layer-annotations')!);
  });

  it('liefert vollständigen Teilbaum und wählt Betriebsmittel als Standard-Arbeitsebene', () => {
    const layers = createDefaultLayerTree();
    const sub = getSubtreeLayerIds('layer-variant-1', layers);
    expect(sub).toContain('layer-variant-1');
    expect(sub).toContain('layer-furniture');
    expect(sub).not.toContain(ROOT_FLOORPLAN_LAYER_ID);

    expect(findDefaultActiveLayerId(layers)).toBe('layer-furniture');
  });

  it('migriert veraltete flache Ebenen-Listen automatisch in die Baumstruktur', () => {
    const legacy: Layer[] = [
      {
        id: 'old-1',
        parentId: undefined as unknown as null,
        name: 'Alte Ebene',
        type: 'furniture',
        visible: true,
        locked: false,
        opacity: 1,
        order: 0,
      },
    ];
    const migrated = normalizeLayerTree(legacy);
    expect(migrated.some((l) => l.id === ROOT_FLOORPLAN_LAYER_ID)).toBe(true);
    expect(migrated.find((l) => l.id === 'old-1')?.parentId).toBe('layer-variant-1');
  });
});
