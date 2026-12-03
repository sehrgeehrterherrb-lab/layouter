import { describe, expect, it } from 'vitest';
import type { Layer } from '../../types/layout';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  bringIdsToFrontInList,
  createDefaultLayerTree,
  findDefaultActiveLayerId,
  findStandardLayerInSameVariant,
  getLayerEffectiveOpacity,
  getLayerZOrderMap,
  getOrderedLayerSelectOptions,
  getSpecialLayerGuardInfo,
  getSubtreeLayerIds,
  isLayerEffectivelyLocked,
  isLayerEffectivelyVisible,
  normalizeLayerTree,
  syncExclusiveLayerLocks,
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

    // Grundriss-Root bleibt unabhängig von Varianten-Einstellungen (startet im Ampel-Modus gesperrt/Rot)
    expect(isLayerEffectivelyVisible(ROOT_FLOORPLAN_LAYER_ID, layers)).toBe(true);
    expect(isLayerEffectivelyLocked(ROOT_FLOORPLAN_LAYER_ID, layers)).toBe(true);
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

  it('liefert Ebenen in exakter Baumreihenfolge mit vollständigem Varianten-Pfad', () => {
    const layers: Layer[] = [
      ...createDefaultLayerTree(),
      {
        id: 'layer-variant-2',
        parentId: ROOT_FLOORPLAN_LAYER_ID,
        name: 'Variante 2',
        type: 'variant',
        visible: false,
        locked: true,
        opacity: 1,
        order: 1,
      },
      {
        id: 'layer-v2-furn',
        parentId: 'layer-variant-2',
        name: 'Betriebsmittel',
        type: 'furniture',
        visible: true,
        locked: false,
        opacity: 1,
        order: 0,
      },
      // Später angelegte eigene Unterebene unter Variante 1 / Betriebsmittel (steht im Array ganz hinten)
      {
        id: 'layer-v1-custom',
        parentId: 'layer-furniture',
        name: 'Sonderregale',
        type: 'custom',
        visible: true,
        locked: false,
        opacity: 1,
        order: 0,
      },
    ];

    const opts = getOrderedLayerSelectOptions(layers, true);
    expect(opts.map((o) => o.pathLabel)).toEqual([
      'Grundriss',
      'Variante 1 / Bereiche/Zonen',
      'Variante 1 / Transportmittel',
      'Variante 1 / Betriebsmittel',
      'Variante 1 / Betriebsmittel / Sonderregale',
      'Variante 1 / Maßlinien',
      'Variante 1 / Beschriftungen',
      'Variante 2 / Betriebsmittel',
    ]);
    // Vererbte Sperre von Variante 2 auf ihr Kind
    expect(opts.find((o) => o.layer.id === 'layer-v2-furn')?.locked).toBe(true);
    expect(opts.find((o) => o.layer.id === 'layer-v2-furn')?.groupName).toBe('Variante 2');

    // Ohne Grundriss-Root (z. B. für Zonen)
    const noFloor = getOrderedLayerSelectOptions(layers, false);
    expect(noFloor.some((o) => o.layer.id === ROOT_FLOORPLAN_LAYER_ID)).toBe(false);
  });

  it('setzt Ampel-Sperre exklusiv auf genau eine Ebene oder alle auf Rot', () => {
    const base = createDefaultLayerTree();
    const onDims = syncExclusiveLayerLocks(base, 'layer-dimensions');
    expect(onDims.find((l) => l.id === 'layer-dimensions')?.locked).toBe(false);
    expect(onDims.find((l) => l.id === 'layer-furniture')?.locked).toBe(true);
    expect(onDims.find((l) => l.id === ROOT_FLOORPLAN_LAYER_ID)?.locked).toBe(true);
    expect(onDims.find((l) => l.id === 'layer-variant-1')?.locked).toBe(false);

    const allRed = syncExclusiveLayerLocks(onDims, null);
    expect(allRed.filter((l) => l.type !== 'variant').every((l) => l.locked)).toBe(true);
  });

  it('findet die passende Standardebene innerhalb derselben Variante', () => {
    const layers = createDefaultLayerTree();
    const dimMatch = findStandardLayerInSameVariant(layers, 'layer-furniture', 'dimensions');
    expect(dimMatch?.variant.id).toBe('layer-variant-1');
    expect(dimMatch?.standardLayer.id).toBe('layer-dimensions');

    // Wenn bereits auf Maßlinien -> kein Hinweis nötig
    expect(findStandardLayerInSameVariant(layers, 'layer-dimensions', 'dimensions')).toBeNull();
    // Auf Grundriss (keine Variante) -> kein Hinweis nötig
    expect(
      findStandardLayerInSameVariant(layers, ROOT_FLOORPLAN_LAYER_ID, 'dimensions'),
    ).toBeNull();

    // Spezial-Ebenen-Warnung beim Ablegen von Objekten auf Maßlinien -> schlägt Betriebsmittel vor
    const guard = getSpecialLayerGuardInfo(layers, 'layer-dimensions');
    expect(guard?.purposeLabel).toBe('Maßlinien');
    expect(guard?.suggestedLayer?.id).toBe('layer-furniture');

    // Auf Betriebsmittel oder Grundriss -> keine Warnung
    expect(getSpecialLayerGuardInfo(layers, 'layer-furniture')).toBeNull();
    expect(getSpecialLayerGuardInfo(layers, ROOT_FLOORPLAN_LAYER_ID)).toBeNull();
  });

  it('schiebt selektierte Elemente stabil ans Listenende (nach vorn innerhalb der Ebene)', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    // Einzelnes älteres Element ('a') nach oben holen
    const movedOne = bringIdsToFrontInList(items, ['a']);
    expect(movedOne.map((x) => x.id)).toEqual(['b', 'c', 'd', 'a']);

    // Bereits oben liegendes Element -> selbe Array-Referenz (kein unnötiges Update)
    expect(bringIdsToFrontInList(movedOne, ['a'])).toBe(movedOne);

    // Mehrere ausgewählte Elemente behalten ihre relative Reihenfolge bei
    const movedTwo = bringIdsToFrontInList(items, ['c', 'a']);
    expect(movedTwo.map((x) => x.id)).toEqual(['b', 'd', 'a', 'c']);

    // Leere Auswahl lässt Array unangetastet
    expect(bringIdsToFrontInList(items, [])).toBe(items);
  });
});
