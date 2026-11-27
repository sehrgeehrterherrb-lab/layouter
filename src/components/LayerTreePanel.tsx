import React, { useMemo, useState } from 'react';
import {
  Layers,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Plus,
  Copy,
  Trash2,
  ChevronDown,
  ChevronRight,
  Map as MapIcon,
  FolderTree,
  Pencil,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import type { Layer } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  getSubtreeLayerIds,
  isLayerEffectivelyVisible,
} from '../utils/layerTree';
import { PanelBox } from './PanelBox';

export const LayerTreePanel: React.FC = () => {
  const layers = useLayoutStore((s) => s.project.layers);
  const items = useLayoutStore((s) => s.project.items);
  const zoneDefs = useLayoutStore((s) => s.project.zones.definitions);
  const dimensions = useLayoutStore((s) => s.project.dimensions);
  const activeLayerId = useLayoutStore((s) => s.activeLayerId);

  const setActiveLayer = useLayoutStore((s) => s.setActiveLayer);
  const addLayer = useLayoutStore((s) => s.addLayer);
  const renameLayer = useLayoutStore((s) => s.renameLayer);
  const toggleLayerVisibility = useLayoutStore((s) => s.toggleLayerVisibility);
  const toggleLayerLock = useLayoutStore((s) => s.toggleLayerLock);
  const toggleLayerCollapsed = useLayoutStore((s) => s.toggleLayerCollapsed);
  const moveLayerOrder = useLayoutStore((s) => s.moveLayerOrder);
  const duplicateLayerSubtree = useLayoutStore((s) => s.duplicateLayerSubtree);
  const deleteLayerSubtree = useLayoutStore((s) => s.deleteLayerSubtree);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, Layer[]>();
    for (const l of layers) {
      const key = l.parentId ?? null;
      const arr = map.get(key) ?? [];
      arr.push(l);
      map.set(key, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.order - b.order);
    }
    return map;
  }, [layers]);

  const countMap = useMemo(() => {
    const direct = new Map<string, number>();
    for (const it of items) {
      direct.set(it.layerId, (direct.get(it.layerId) ?? 0) + 1);
    }
    for (const z of zoneDefs) {
      direct.set(z.layerId, (direct.get(z.layerId) ?? 0) + 1);
    }
    for (const d of dimensions) {
      direct.set(d.layerId, (direct.get(d.layerId) ?? 0) + 1);
    }
    const total = new Map<string, number>();
    for (const l of layers) {
      const subIds = getSubtreeLayerIds(l.id, layers);
      let sum = 0;
      for (const sid of subIds) {
        sum += direct.get(sid) ?? 0;
      }
      total.set(l.id, sum);
    }
    return total;
  }, [dimensions, items, layers, zoneDefs]);

  const activeLayer = useMemo(
    () => layers.find((l) => l.id === activeLayerId) ?? null,
    [activeLayerId, layers],
  );

  const activeSiblings = useMemo(() => {
    if (!activeLayer || activeLayer.type === 'floorplan') return [];
    return childrenByParent.get(activeLayer.parentId) ?? [];
  }, [activeLayer, childrenByParent]);

  const activeSiblingIdx = activeLayer
    ? activeSiblings.findIndex((l) => l.id === activeLayer.id)
    : -1;

  const startRename = (layer: Layer) => {
    setEditingId(layer.id);
    setEditingName(layer.name);
  };

  const commitRename = () => {
    if (editingId && editingName.trim()) {
      renameLayer(editingId, editingName.trim());
    }
    setEditingId(null);
  };

  const renderNode = (layer: Layer, depth: number): React.ReactNode => {
    const children = childrenByParent.get(layer.id) ?? [];
    const hasChildren = children.length > 0;
    const isRoot = layer.type === 'floorplan' || layer.id === ROOT_FLOORPLAN_LAYER_ID;
    const isActive = !isRoot && layer.id === activeLayerId;
    const effVisible = isLayerEffectivelyVisible(layer.id, layers);
    const count = countMap.get(layer.id) ?? 0;

    return (
      <div key={layer.id}>
        <div
          onClick={() => {
            if (!isRoot) setActiveLayer(layer.id);
          }}
          onDoubleClick={() => {
            if (!isRoot) startRename(layer);
          }}
          style={{ paddingLeft: `${depth * 12 + 6}px` }}
          className={`flex items-center gap-1.5 pr-1.5 py-1 rounded-md text-xs transition border ${
            isActive
              ? 'bg-indigo-600 text-white border-indigo-700 font-medium shadow-xs'
              : isRoot
                ? 'bg-indigo-100/80 text-indigo-950 border-indigo-200 font-semibold'
                : 'bg-white/85 text-slate-800 border-indigo-200/60 hover:bg-indigo-100/60 cursor-pointer'
          } ${!effVisible && !isActive ? 'opacity-55' : ''}`}
        >
          {/* Auf-/Zuklappen */}
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleLayerCollapsed(layer.id);
              }}
              className={`p-0.5 rounded shrink-0 ${
                isActive ? 'hover:bg-indigo-500' : 'hover:bg-indigo-200/70 text-indigo-700'
              }`}
            >
              {layer.collapsed ? (
                <ChevronRight className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          ) : (
            <span className="w-3.5 shrink-0 inline-block" />
          )}

          {/* Icon */}
          {isRoot ? (
            <MapIcon className="w-3.5 h-3.5 shrink-0 text-indigo-700" />
          ) : layer.parentId === ROOT_FLOORPLAN_LAYER_ID ? (
            <FolderTree
              className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-indigo-100' : 'text-indigo-600'}`}
            />
          ) : (
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isActive ? 'bg-white' : 'bg-indigo-400'
              }`}
            />
          )}

          {/* Voller, gut lesbarer Name */}
          {editingId === layer.id ? (
            <input
              type="text"
              autoFocus
              value={editingName}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setEditingName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') setEditingId(null);
              }}
              className="flex-1 min-w-0 bg-white text-slate-900 px-1 py-0.5 rounded text-xs border border-indigo-400 focus:outline-none"
            />
          ) : (
            <span className="truncate flex-1 min-w-0" title={layer.name}>
              {layer.name}
            </span>
          )}

          {/* Objektanzahl */}
          {!isRoot && count > 0 && (
            <span
              className={`text-[10px] font-mono px-1 rounded shrink-0 ${
                isActive ? 'bg-indigo-500 text-white' : 'bg-indigo-100 text-indigo-800'
              }`}
              title={`${count} Element(e) in diesem Zweig`}
            >
              {count}
            </span>
          )}

          {/* In der Zeile NUR Auge & Schloss – hält Namen maximal breit & lesbar */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleLayerVisibility(layer.id);
              }}
              className={`p-0.5 rounded ${
                isActive
                  ? 'hover:bg-indigo-500 text-white'
                  : layer.visible
                    ? 'hover:bg-indigo-200 text-indigo-700'
                    : 'hover:bg-indigo-200 text-slate-400'
              }`}
              title={layer.visible ? 'Ausblenden' : 'Einblenden'}
            >
              {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleLayerLock(layer.id);
              }}
              className={`p-0.5 rounded ${
                isActive
                  ? 'hover:bg-indigo-500 text-white'
                  : layer.locked
                    ? 'hover:bg-amber-200 text-amber-700'
                    : 'hover:bg-indigo-200 text-slate-400'
              }`}
              title={layer.locked ? 'Entsperren' : 'Sperren'}
            >
              {layer.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {hasChildren && !layer.collapsed && (
          <div className="mt-1 space-y-1">
            {children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const roots = childrenByParent.get(null) ?? [];
  const canMoveUp = activeSiblingIdx > 0;
  const canMoveDown = activeSiblingIdx >= 0 && activeSiblingIdx < activeSiblings.length - 1;

  return (
    <PanelBox
      panelId="layers"
      title="Ebenen & Varianten"
      icon={<Layers className="w-3.5 h-3.5 text-indigo-700" />}
      tone="indigo"
      headerRight={
        <button
          type="button"
          onClick={() => addLayer(ROOT_FLOORPLAN_LAYER_ID)}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
          title="Neue Stellplan-Variante unter Grundriss anlegen"
        >
          <Plus className="w-3 h-3" />
          Var.
        </button>
      }
    >
      {/* Kompakte Aktionsleiste für die ausgewählte Ebene (nimmt den Namen keinen Platz weg!) */}
      {activeLayer && activeLayer.type !== 'floorplan' && (
        <div className="px-2 py-1 border-b border-indigo-200/80 bg-indigo-100/50 flex items-center justify-between gap-1">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => addLayer(activeLayer.id)}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium text-indigo-950 bg-white/80 hover:bg-white border border-indigo-200"
              title="Unterebene unter ausgewählter Ebene anlegen"
            >
              <Plus className="w-3 h-3" />
              Ebene
            </button>
            <button
              type="button"
              onClick={() => duplicateLayerSubtree(activeLayer.id)}
              className="p-1 rounded text-indigo-900 bg-white/80 hover:bg-white border border-indigo-200"
              title="Ausgewählte Ebene / Variante inkl. Inhalt duplizieren"
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => startRename(activeLayer)}
              className="p-1 rounded text-indigo-900 bg-white/80 hover:bg-white border border-indigo-200"
              title="Umbenennen (oder Doppelklick)"
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={() => moveLayerOrder(activeLayer.id, 'up')}
              className="p-1 rounded text-indigo-900 bg-white/80 hover:bg-white border border-indigo-200 disabled:opacity-30"
              title="Nach oben (weiter in den Vordergrund)"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={() => moveLayerOrder(activeLayer.id, 'down')}
              className="p-1 rounded text-indigo-900 bg-white/80 hover:bg-white border border-indigo-200 disabled:opacity-30"
              title="Nach unten (weiter in den Hintergrund)"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (
                  confirm(
                    `Ebene „${activeLayer.name}“ inkl. aller Unterebenen und Elemente löschen?`,
                  )
                ) {
                  deleteLayerSubtree(activeLayer.id);
                }
              }}
              className="p-1 rounded text-red-700 bg-white/80 hover:bg-red-100 border border-red-200"
              title="Ausgewählte Ebene löschen"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      <div className="p-2 flex-1 min-h-24 max-h-60 overflow-y-auto space-y-1">
        {roots.map((root) => renderNode(root, 0))}
      </div>

      <div className="px-2.5 py-1 border-t border-indigo-200/80 bg-indigo-100/45 text-[10px] text-indigo-900/70 flex items-center justify-between">
        <span>↑ Vordergrund</span>
        <span>Doppelklick = Umbenennen</span>
        <span>↓ Hintergrund</span>
      </div>
    </PanelBox>
  );
};
