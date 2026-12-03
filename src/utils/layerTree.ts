import type { Layer } from '../types/layout';

export const ROOT_FLOORPLAN_LAYER_ID = 'layer-floorplan';

/**
 * Standard-Baumstruktur (von Hintergrund oben nach Vordergrund unten):
 * Grundriss (Root)
 * └── Variante 1
 *     ├── Bereiche/Zonen
 *     ├── Transportmittel
 *     ├── Betriebsmittel
 *     ├── Maßlinien
 *     └── Beschriftungen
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
      id: 'layer-zones',
      parentId: 'layer-variant-1',
      name: 'Bereiche/Zonen',
      type: 'zones',
      visible: true,
      locked: true,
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
      locked: true,
      opacity: 1,
      order: 1,
      collapsed: false,
    },
    {
      id: 'layer-furniture',
      parentId: 'layer-variant-1',
      name: 'Betriebsmittel',
      type: 'furniture',
      visible: true,
      locked: false,
      opacity: 1,
      order: 2,
      collapsed: false,
    },
    {
      id: 'layer-dimensions',
      parentId: 'layer-variant-1',
      name: 'Maßlinien',
      type: 'dimensions',
      visible: true,
      locked: true,
      opacity: 1,
      order: 3,
      collapsed: false,
    },
    {
      id: 'layer-annotations',
      parentId: 'layer-variant-1',
      name: 'Beschriftungen',
      type: 'annotations',
      visible: true,
      locked: true,
      opacity: 1,
      order: 4,
      collapsed: false,
    },
  ];
}

export function isVariantNode(layer: Pick<Layer, 'type'>): boolean {
  return layer.type === 'variant';
}

/**
 * Ampel-Sperrlogik:
 * Genau EINE Arbeits-Ebene (`greenLayerId`) ist entsperrt (`locked: false`),
 * alle übrigen Arbeits-Ebenen (inkl. Grundriss) sind gesperrt (`locked: true`).
 * Varianten-Ordner (`type === 'variant'`) sind reine Knoten und tragen selbst keine Sperre.
 */
export function syncExclusiveLayerLocks(
  layers: Layer[],
  greenLayerId: string | null,
): Layer[] {
  return layers.map((l) => {
    if (isVariantNode(l)) {
      return l.locked ? { ...l, locked: false } : l;
    }
    const shouldLock = l.id !== greenLayerId;
    return l.locked === shouldLock ? l : { ...l, locked: shouldLock };
  });
}

/**
 * Prüft, ob innerhalb derselben Variante wie `activeLayerId` eine passende Standardebene
 * (`dimensions` | `annotations` | `zones` | `furniture`) existiert, die aktuell noch nicht aktiv ist.
 */
export function findStandardLayerInSameVariant(
  layers: Layer[],
  activeLayerId: string | null,
  expectedType: 'dimensions' | 'annotations' | 'zones' | 'furniture',
): { variant: Layer; standardLayer: Layer } | null {
  if (!activeLayerId) return null;
  const map = getLayerMap(layers);
  const active = map.get(activeLayerId);
  if (!active || active.type === expectedType) return null;

  // Übergeordneten Varianten-Knoten finden
  let curr: Layer | undefined = active;
  let variant: Layer | null = null;
  while (curr) {
    if (isVariantNode(curr)) {
      variant = curr;
      break;
    }
    curr = curr.parentId ? map.get(curr.parentId) : undefined;
  }
  if (!variant) return null;

  const subtreeIds = new Set(getSubtreeLayerIds(variant.id, layers));
  const standardLayer = layers.find(
    (l) => subtreeIds.has(l.id) && l.type === expectedType && l.id !== activeLayerId,
  );
  if (!standardLayer) return null;
  return { variant, standardLayer };
}

/**
 * Prüft, ob die aktive Ebene eine der drei Spezial-Ebenen (Maßlinien, Beschriftungen, Bereiche/Zonen)
 * ist, in der normalerweise keine Betriebsmittel/Formen abgelegt werden sollten.
 */
export function getSpecialLayerGuardInfo(
  layers: Layer[],
  activeLayerId: string | null,
): {
  activeLayer: Layer;
  purposeLabel: string;
  suggestedLayer: Layer | null;
} | null {
  if (!activeLayerId) return null;
  const activeLayer = layers.find((l) => l.id === activeLayerId);
  if (!activeLayer) return null;

  const trimmed = activeLayer.name.trim().toLowerCase();
  let purposeLabel: string | null = null;
  if (activeLayer.type === 'dimensions' || trimmed === 'maßlinien') {
    purposeLabel = 'Maßlinien';
  } else if (activeLayer.type === 'annotations' || trimmed === 'beschriftungen') {
    purposeLabel = 'Beschriftungen';
  } else if (
    activeLayer.type === 'zones' ||
    trimmed === 'bereiche/zonen' ||
    trimmed === 'zonen'
  ) {
    purposeLabel = 'Bereiche/Zonen';
  }

  if (!purposeLabel) return null;
  const furnitureMatch = findStandardLayerInSameVariant(layers, activeLayerId, 'furniture');
  return {
    activeLayer,
    purposeLabel,
    suggestedLayer: furnitureMatch?.standardLayer ?? null,
  };
}

/**
 * Migriert ältere flache Ebenen automatisch in die Baumstruktur.
 */
export function normalizeLayerTree(layers: Layer[] | undefined): Layer[] {
  if (!layers || layers.length === 0) {
    return createDefaultLayerTree();
  }

  const hasParentField = layers.some((l) => l.parentId !== undefined);
  if (hasParentField) {
    const hasRoot = layers.some(
      (l) => l.type === 'floorplan' || l.id === ROOT_FLOORPLAN_LAYER_ID,
    );
    if (hasRoot) return layers;
  }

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

export function isLayerEffectivelyVisible(layerId: string, layers: Layer[]): boolean {
  const map = getLayerMap(layers);
  let curr = map.get(layerId);
  while (curr) {
    if (curr.type === 'floorplan') {
      return layerId === curr.id ? curr.visible : true;
    }
    if (!curr.visible) return false;
    curr = curr.parentId ? map.get(curr.parentId) : undefined;
  }
  return true;
}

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
 * Zeichen-Reihenfolge (Painter's Order passend zum Ebenen-Baum):
 * - Grundriss-Root liegt immer ganz hinten (-1).
 * - Weiter OBEN im Baum (kleinere `order`, z. B. Bereiche/Zonen) = weiter HINTEN (Hintergrund).
 * - Weiter UNTEN im Baum (größere `order`, z. B. Maßlinien & Beschriftungen) = weiter VORNE (Vordergrund).
 */
export function getLayerZOrderMap(layers: Layer[]): Map<string, number> {
  const zMap = new Map<string, number>();
  zMap.set(ROOT_FLOORPLAN_LAYER_ID, -1);

  let z = 0;
  const visitChildren = (parentId: string) => {
    const children = layers
      .filter((l) => l.parentId === parentId)
      .sort((a, b) => a.order - b.order);

    for (const child of children) {
      zMap.set(child.id, z++);
      visitChildren(child.id);
    }
  };

  visitChildren(ROOT_FLOORPLAN_LAYER_ID);
  return zMap;
}

/**
 * Standard aktive Arbeitsebene (bevorzugt "Betriebsmittel" falls vorhanden & sichtbar).
 */
export function findDefaultActiveLayerId(layers: Layer[]): string {
  const workLayers = layers.filter((l) => l.type !== 'floorplan' && !isVariantNode(l));
  if (workLayers.length === 0) return ROOT_FLOORPLAN_LAYER_ID;

  const furniture = workLayers.find(
    (l) => l.type === 'furniture' && isLayerEffectivelyVisible(l.id, layers),
  );
  if (furniture) return furniture.id;

  const parentIds = new Set(layers.map((l) => l.parentId).filter(Boolean));
  const visibleLeaf = workLayers.find(
    (l) => !parentIds.has(l.id) && isLayerEffectivelyVisible(l.id, layers),
  );
  if (visibleLeaf) return visibleLeaf.id;

  const anyVisible = workLayers.find((l) => isLayerEffectivelyVisible(l.id, layers));
  return anyVisible?.id ?? workLayers[0].id;
}

export interface LayerSelectOption {
  layer: Layer;
  /** Pfad im Stil "Variante 1 / Betriebsmittel" (oder "Grundriss" für die Root-Ebene) */
  pathLabel: string;
  /** Übergeordnete Variante für <optgroup>, oder null für Root-Ebene */
  groupName: string | null;
  locked: boolean;
}

/**
 * Liefert alle Ebenen exakt in der Baum-Reihenfolge der Ebenen-Toolbox (DFS sortiert nach `order`),
 * jeweils mit vollständigem Varianten-Pfad ("Variante 1 / Betriebsmittel") für Auswahl-Dropdowns.
 */
export function getOrderedLayerSelectOptions(
  layers: Layer[],
  includeFloorplan = true,
): LayerSelectOption[] {
  const result: LayerSelectOption[] = [];
  const childrenByParent = new Map<string | null, Layer[]>();

  for (const l of layers) {
    const key = l.parentId ?? null;
    const arr = childrenByParent.get(key) ?? [];
    arr.push(l);
    childrenByParent.set(key, arr);
  }
  for (const arr of childrenByParent.values()) {
    arr.sort((a, b) => a.order - b.order);
  }

  const visit = (
    layer: Layer,
    ancestorNames: string[],
    topVariantName: string | null,
  ) => {
    const isFloorplan = layer.type === 'floorplan' || layer.id === ROOT_FLOORPLAN_LAYER_ID;
    const isVariant = isVariantNode(layer);
    const nextVariantName = isFloorplan ? null : topVariantName ?? layer.name;
    const pathNames = isFloorplan ? [layer.name] : [...ancestorNames, layer.name];

    if (!isVariant && (!isFloorplan || includeFloorplan)) {
      result.push({
        layer,
        pathLabel: pathNames.join(' / '),
        groupName: nextVariantName,
        locked: isLayerEffectivelyLocked(layer.id, layers),
      });
    }

    const children = childrenByParent.get(layer.id) ?? [];
    for (const child of children) {
      visit(
        child,
        isFloorplan ? [] : pathNames,
        nextVariantName,
      );
    }
  };

  const roots = childrenByParent.get(null) ?? [];
  for (const root of roots) {
    visit(root, [], null);
  }

  // Fallback falls verwaiste Ebenen existieren
  const visitedIds = new Set(result.map((o) => o.layer.id));
  for (const l of layers) {
    if (!visitedIds.has(l.id) && !isVariantNode(l) && (includeFloorplan || l.type !== 'floorplan')) {
      result.push({
        layer: l,
        pathLabel: l.name,
        groupName: null,
        locked: isLayerEffectivelyLocked(l.id, layers),
      });
    }
  }

  return result;
}

/**
 * Schiebt Elemente mit den angegebenen IDs stabil ans Listenende
 * (= innerhalb derselben Ebene nach ganz oben im Render-Stapel).
 * Gibt `list` unverändert zurück, falls keine Umordnung erforderlich ist.
 */
export function bringIdsToFrontInList<T extends { id: string }>(
  list: readonly T[],
  ids: readonly string[],
): T[] {
  if (list.length <= 1 || ids.length === 0) return list as T[];
  const targetSet = new Set(ids);
  const rest: T[] = [];
  const front: T[] = [];
  for (const entry of list) {
    if (targetSet.has(entry.id)) front.push(entry);
    else rest.push(entry);
  }
  if (front.length === 0 || rest.length === 0) return list as T[];
  const reordered = [...rest, ...front];
  for (let i = 0; i < list.length; i++) {
    if (list[i] !== reordered[i]) return reordered;
  }
  return list as T[];
}
