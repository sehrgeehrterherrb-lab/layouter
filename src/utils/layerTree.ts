import type { Layer } from '../types/layout';

export const ROOT_FLOORPLAN_LAYER_ID = 'layer-floorplan';

/**
 * Erstellt die Standard-Baumstruktur:
 * Grundriss (Root)
 * └── Variante 1
 *     ├── Regale & Möbel
 *     └── Transportmittel
 */
export function createDefaultLayerTree(): Layer[] {
  return [
    {
      id: ROOT_FLOORPLAN_LAYER_ID,
      parentId: null,
      name: 'Grundriss',
      type: 'floorplan',
      visible: true,
      locked: true,
      opacity: 1,
      order: 0,
      collapsed: false,
    },
    {
      id: 'layer-variant-1',
      parentId: ROOT_FLOORPLAN_LAYER_ID,
      name: 'Variante 1',
      type: 'variant',
      visible: true,
      locked: false,
      opacity: 1,
      order: 0,
      collapsed: false,
    },
    {
      id: 'layer-furniture',
      parentId: 'layer-variant-1',
      name: 'Regale & Möbel',
      type: 'furniture',
      visible: true,
      locked: false,
      opacity: 1,
      order: 0,
      collapsed: false,
    },
    {
      id: 'layer-mobile',
      parentId: 'layer-variant-1',
      name: 'Transportmittel',
      type: 'mobile',
      visible: true,
      locked: false,
      opacity: 1,
      order: 1,
      collapsed: false,
    },
    {
      id: 'layer-zones',
      parentId: 'layer-variant-1',
      name: 'Bereiche / Zonen',
      type: 'zones',
      visible: true,
      locked: false,
      opacity: 1,
      order: 2,
      collapsed: false,
    },
  ];
}

/**
 * Migriert flache Phase-1-Ebenen (ohne parentId) automatisch in die Baumstruktur,
 * sodass ältere JSON-Projektdateien nahtlos weiter funktionieren.
 */
export function normalizeLayerTree(layers: Layer[] | undefined): Layer[] {
  if (!layers || layers.length === 0) {
    return createDefaultLayerTree();
  }

  const hasParentField = layers.some((l) => l.parentId !== undefined);
  if (hasParentField) {
    // Sicherstellen, dass eine Root-Grundriss-Ebene existiert
    const hasRoot = layers.some((l) => l.type === 'floorplan' || l.id === ROOT_FLOORPLAN_LAYER_ID);
    if (hasRoot) return layers;
  }

  // Migration flacher Ebenen unter "Grundriss -> Variante 1"
  const root: Layer = {
    id: ROOT_FLOORPLAN_LAYER_ID,
    parentId: null,
    name: 'Grundriss',
    type: 'floorplan',
    visible: true,
    locked: true,
    opacity: 1,
    order: 0,
    collapsed: false,
  };
  const variant1: Layer = {
    id: 'layer-variant-1',
    parentId: ROOT_FLOORPLAN_LAYER_ID,
    name: 'Variante 1',
    type: 'variant',
    visible: true,
    locked: false,
    opacity: 1,
    order: 0,
    collapsed: false,
  };

  const migratedChildren = layers
    .filter((l) => l.type !== 'floorplan' && l.id !== ROOT_FLOORPLAN_LAYER_ID)
    .map((l, idx) => ({
      ...l,
      parentId: variant1.id,
      order: idx,
      collapsed: false,
    }));

  if (migratedChildren.length === 0) {
    return createDefaultLayerTree();
  }

  return [root, variant1, ...migratedChildren];
}

export function getLayerMap(layers: Layer[]): Map<string, Layer> {
  return new Map(layers.map((l) => [l.id, l]));
}

/**
 * Prüft vererbte Sichtbarkeit entlang der Elternkette bis zur Root-Ebene.
 * Hinweis: Das Ausblenden der Root-Grundriss-Ebene blendet nur das Grundrissbild aus,
 * nicht die darunter liegenden Stellplan-Varianten!
 */
export function isLayerEffectivelyVisible(layerId: string, layers: Layer[]): boolean {
  const map = getLayerMap(layers);
  let curr = map.get(layerId);
  while (curr) {
    if (curr.type === 'floorplan') {
      // Nur wenn direkt nach der Grundriss-Ebene gefragt wird, zählt deren Sichtbarkeit
      return layerId === curr.id ? curr.visible : true;
    }
    if (!curr.visible) return false;
    curr = curr.parentId ? map.get(curr.parentId) : undefined;
  }
  return true;
}

/**
 * Prüft vererbte Sperre entlang der Elternkette (ohne Root-Grundriss-Sperre zu vererben).
 */
export function isLayerEffectivelyLocked(layerId: string, layers: Layer[]): boolean {
  const map = getLayerMap(layers);
  let curr = map.get(layerId);
  while (curr) {
    if (curr.type === 'floorplan') {
      return layerId === curr.id ? curr.locked : false;
    }
    if (curr.locked) return true;
    curr = curr.parentId ? map.get(curr.parentId) : undefined;
  }
  return false;
}

/**
 * Berechnet kombinierte Deckkraft entlang der Elternkette (ohne Grundriss-Ebene).
 */
export function getLayerEffectiveOpacity(layerId: string, layers: Layer[]): number {
  const map = getLayerMap(layers);
  let opacity = 1;
  let curr = map.get(layerId);
  while (curr) {
    if (curr.type === 'floorplan') {
      return layerId === curr.id ? curr.opacity : opacity;
    }
    opacity *= curr.opacity;
    curr = curr.parentId ? map.get(curr.parentId) : undefined;
  }
  return opacity;
}

/**
 * Liefert alle IDs eines Teilbaums (inkl. der Start-Ebene selbst).
 */
export function getSubtreeLayerIds(rootId: string, layers: Layer[]): string[] {
  const result: string[] = [];
  const visit = (id: string) => {
    result.push(id);
    const children = layers
      .filter((l) => l.parentId === id)
      .sort((a, b) => a.order - b.order);
    for (const child of children) {
      visit(child.id);
    }
  };
  visit(rootId);
  return result;
}

/**
 * Berechnet die Zeichen-Reihenfolge (Z-Index) für alle Ebenen:
 * - Grundriss-Root liegt immer ganz hinten (-1).
 * - Innerhalb der Geschwister gilt die übliche Grafik-/CAD-Konvention:
 *   Weiter OBEN in der Liste (kleinere `order`) = weiter im VORDERGRUND (höherer Z-Index).
 */
export function getLayerZOrderMap(layers: Layer[]): Map<string, number> {
  const zMap = new Map<string, number>();
  zMap.set(ROOT_FLOORPLAN_LAYER_ID, -1);

  let z = 0;
  const visitChildren = (parentId: string) => {
    const children = layers
      .filter((l) => l.parentId === parentId)
      .sort((a, b) => b.order - a.order); // rückwärts: unterste Ebene zuerst (= Hintergrund)

    for (const child of children) {
      // Erst Kinder (falls vorhanden) oder Ebene selbst? Ebene selbst zuerst, dann Unterebenen darüber
      zMap.set(child.id, z++);
      visitChildren(child.id);
    }
  };

  visitChildren(ROOT_FLOORPLAN_LAYER_ID);
  return zMap;
}

/**
 * Findet eine gültige Arbeits-Ebene (bevorzugt erste Blatt-Ebene unter einer Variante).
 */
export function findDefaultActiveLayerId(layers: Layer[]): string {
  const nonFloorplan = layers.filter((l) => l.type !== 'floorplan');
  if (nonFloorplan.length === 0) return ROOT_FLOORPLAN_LAYER_ID;
  // Bevorzuge eine sichtbare Blatt-Ebene
  const parentIds = new Set(layers.map((l) => l.parentId).filter(Boolean));
  const visibleLeaf = nonFloorplan.find(
    (l) => !parentIds.has(l.id) && isLayerEffectivelyVisible(l.id, layers),
  );
  if (visibleLeaf) return visibleLeaf.id;
  const anyVisible = nonFloorplan.find((l) => isLayerEffectivelyVisible(l.id, layers));
  return anyVisible?.id ?? nonFloorplan[0].id;
}
