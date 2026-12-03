import React, { useMemo, useRef, useState } from 'react';
import {
  Layers,
  Eye,
  EyeOff,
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
  ImagePlus,
  Ruler,
  Eraser,
  Square,
  Paintbrush,
  RotateCcw,
} from 'lucide-react';
import type { FloorPlanDisplayMode, Layer } from '../types/layout';
import { DEFAULT_FLOORPLAN_BW_THRESHOLD } from '../utils/floorPlanFilter';
import { useLayoutStore } from '../store/useLayoutStore';
import {
  ROOT_FLOORPLAN_LAYER_ID,
  getSubtreeLayerIds,
  isLayerEffectivelyVisible,
  isVariantNode,
} from '../utils/layerTree';
import { formatLengthMm } from '../utils/units';
import { loadImageOrSvgFile, loadPdfFile, type LoadedPdfHandle } from '../utils/floorPlanImport';
import { PanelBox } from './PanelBox';
import { PdfPagePickerModal } from './PdfPagePickerModal';

interface LayerTreePanelProps {
  onFloorPlanImported?: () => void;
}

export const LayerTreePanel: React.FC<LayerTreePanelProps> = ({ onFloorPlanImported }) => {
  const project = useLayoutStore((s) => s.project);
  const layers = project.layers;
  const items = project.items;
  const zoneDefs = project.zones.definitions;
  const dimensions = project.dimensions;
  const annotations = project.annotations ?? [];
  const polygons = project.polygons ?? [];
  const activeLayerId = useLayoutStore((s) => s.activeLayerId);
  const activeTool = useLayoutStore((s) => s.activeTool);

  const setActiveLayer = useLayoutStore((s) => s.setActiveLayer);
  const toggleLayerAmpel = useLayoutStore((s) => s.toggleLayerAmpel);
  const addLayer = useLayoutStore((s) => s.addLayer);
  const renameLayer = useLayoutStore((s) => s.renameLayer);
  const toggleLayerVisibility = useLayoutStore((s) => s.toggleLayerVisibility);
  const toggleLayerCollapsed = useLayoutStore((s) => s.toggleLayerCollapsed);
  const setLayerOpacity = useLayoutStore((s) => s.setLayerOpacity);
  const moveLayerOrder = useLayoutStore((s) => s.moveLayerOrder);
  const duplicateLayerSubtree = useLayoutStore((s) => s.duplicateLayerSubtree);
  const deleteLayerSubtree = useLayoutStore((s) => s.deleteLayerSubtree);
  const importFloorPlanImage = useLayoutStore((s) => s.importFloorPlanImage);
  const updateFloorPlanSettings = useLayoutStore((s) => s.updateFloorPlanSettings);
  const clearFloorPlanEraseOps = useLayoutStore((s) => s.clearFloorPlanEraseOps);
  const floorPlanEraserSizeMm = useLayoutStore((s) => s.floorPlanEraserSizeMm);
  const setFloorPlanEraserSizeMm = useLayoutStore((s) => s.setFloorPlanEraserSizeMm);
  const removeFloorPlan = useLayoutStore((s) => s.removeFloorPlan);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);

  const [focusedLayerId, setFocusedLayerId] = useState<string | null>(activeLayerId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [pendingPdf, setPendingPdf] = useState<LoadedPdfHandle | null>(null);
  const floorPlanInputRef = useRef<HTMLInputElement>(null);

  const floorPlan = project.floorPlan;
  const hasFloorPlan = Boolean(floorPlan.imageDataUrl);
  const isRootSelected =
    focusedLayerId === ROOT_FLOORPLAN_LAYER_ID || activeLayerId === ROOT_FLOORPLAN_LAYER_ID;
  const isFpEraseTool =
    activeTool === 'floorplan-erase-rect' || activeTool === 'floorplan-erase-brush';
  const fpDisplayMode: FloorPlanDisplayMode = floorPlan.displayMode ?? 'color';
  const fpBwThreshold = floorPlan.bwThreshold ?? DEFAULT_FLOORPLAN_BW_THRESHOLD;
  const fpEraseCount = floorPlan.eraserOps?.length ?? 0;
  const fpWidthMm =
    floorPlan.imageWidthPx && floorPlan.pxPerMm
      ? floorPlan.imageWidthPx / floorPlan.pxPerMm
      : null;
  const fpHeightMm =
    floorPlan.imageHeightPx && floorPlan.pxPerMm
      ? floorPlan.imageHeightPx / floorPlan.pxPerMm
      : null;

  const handleFloorPlanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    try {
      if (isPdf) {
        const handle = await loadPdfFile(file);
        setPendingPdf(handle);
        return;
      }
      const { dataUrl, widthPx, heightPx } = await loadImageOrSvgFile(file);
      importFloorPlanImage(dataUrl, widthPx, heightPx);
      onFloorPlanImported?.();
    } catch (err) {
      console.error(err);
      alert('Der Grundriss konnte nicht geladen werden (unterstützt: PNG, JPG, SVG, PDF).');
    }
  };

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
    for (const a of annotations) {
      direct.set(a.layerId, (direct.get(a.layerId) ?? 0) + 1);
    }
    for (const p of polygons) {
      direct.set(p.layerId, (direct.get(p.layerId) ?? 0) + 1);
    }
    const total = new Map<string, number>();
    for (const l of layers) {
      if (l.type === 'floorplan') {
        total.set(l.id, direct.get(l.id) ?? 0);
        continue;
      }
      const subIds = getSubtreeLayerIds(l.id, layers);
      let sum = 0;
      for (const sid of subIds) {
        sum += direct.get(sid) ?? 0;
      }
      total.set(l.id, sum);
    }
    return total;
  }, [annotations, dimensions, items, layers, polygons, zoneDefs]);

  const focusedLayer = useMemo(() => {
    const byFocus = focusedLayerId ? layers.find((l) => l.id === focusedLayerId) : null;
    if (byFocus) return byFocus;
    return activeLayerId ? (layers.find((l) => l.id === activeLayerId) ?? null) : null;
  }, [activeLayerId, focusedLayerId, layers]);

  const activeLayer = focusedLayer;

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
    const isVariant = isVariantNode(layer);
    const isGreen = !isVariant && layer.id === activeLayerId;
    const isFocused = layer.id === activeLayer?.id;
    const effVisible = isLayerEffectivelyVisible(layer.id, layers);
    const count = countMap.get(layer.id) ?? 0;

    return (
      <div key={layer.id}>
        <div
          onClick={() => {
            // Klick auf den Namen fokussiert nur den Eintrag im Baum (Umbenennen/Sortieren/Deckkraft),
            // verändert aber NICHT die Ampel!
            setFocusedLayerId(layer.id);
          }}
          onDoubleClick={() => {
            if (!isRoot) startRename(layer);
          }}
          style={{ paddingLeft: `${depth * 12 + 6}px` }}
          className={`flex items-center gap-1.5 pr-1.5 py-1 rounded-md text-xs transition border cursor-pointer ${
            isGreen
              ? 'bg-neutral-800 text-white border-neutral-900 border-l-4 border-l-emerald-400 font-medium shadow-xs'
              : isFocused
                ? 'bg-amber-50 text-neutral-900 border-amber-400 font-medium'
                : isRoot
                  ? 'bg-amber-50/70 text-neutral-900 border-amber-300 font-semibold hover:bg-amber-100/70'
                  : isVariant
                    ? 'bg-slate-100/90 text-slate-800 border-slate-300 font-semibold hover:bg-slate-200/70'
                    : 'bg-white text-slate-800 border-slate-200 hover:bg-amber-50/50'
          } ${!effVisible && !isGreen ? 'opacity-55' : ''}`}
          title={
            isVariant
              ? 'Varianten-Ordner (Auge schaltet gesamte Variante ein/aus)'
              : isGreen
                ? 'Aktive Arbeitsebene (Ampel auf Grün)'
                : 'Klick auf Zeile = im Baum markieren · Klick auf Ampel = Ebene auf Grün schalten'
          }
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleLayerCollapsed(layer.id);
              }}
              className={`p-0.5 rounded shrink-0 ${
                isGreen ? 'hover:bg-neutral-700 text-[#FFCC00]' : 'hover:bg-amber-200/60 text-neutral-700'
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

          {isRoot ? (
            <MapIcon className={`w-3.5 h-3.5 shrink-0 ${isGreen ? 'text-[#FFCC00]' : 'text-neutral-700'}`} />
          ) : isVariant ? (
            <FolderTree className="w-3.5 h-3.5 shrink-0 text-neutral-600" />
          ) : (
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isGreen ? 'bg-emerald-400' : 'bg-slate-300'
              }`}
            />
          )}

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

          {layer.opacity < 0.99 && (
            <span
              className={`text-[9px] font-mono px-1 rounded shrink-0 ${
                isGreen ? 'bg-neutral-700 text-amber-200' : 'bg-slate-200/80 text-slate-600'
              }`}
              title={`Deckkraft: ${Math.round(layer.opacity * 100)} %`}
            >
              {Math.round(layer.opacity * 100)}%
            </span>
          )}

          {count > 0 && (
            <span
              className={`text-[10px] font-mono px-1 rounded shrink-0 ${
                isGreen ? 'bg-neutral-700 text-white' : 'bg-indigo-100 text-indigo-800'
              }`}
              title={`${count} Element(e) in dieser Ebene`}
            >
              {count}
            </span>
          )}

          {/* Root-Ebene Grundriss: Bild/PDF laden + Kalibrieren + Radieren + Auge + Ampel */}
          <div className="flex items-center gap-0.5 shrink-0">
            {isRoot && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFocusedLayerId(ROOT_FLOORPLAN_LAYER_ID);
                    floorPlanInputRef.current?.click();
                  }}
                  className={`p-0.5 rounded ${
                    isGreen
                      ? 'hover:bg-neutral-700 text-white'
                      : 'hover:bg-indigo-200 text-sky-700'
                  }`}
                  title="Grundriss-Vorlage laden (PNG / JPG / SVG / PDF)"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!hasFloorPlan}
                  onClick={(e) => {
                    e.stopPropagation();
                    setFocusedLayerId(ROOT_FLOORPLAN_LAYER_ID);
                    setActiveTool(activeTool === 'calibrate' ? 'select' : 'calibrate');
                  }}
                  className={`p-0.5 rounded disabled:opacity-30 ${
                    activeTool === 'calibrate'
                      ? 'bg-amber-500 text-white'
                      : isGreen
                        ? 'hover:bg-neutral-700 text-amber-200'
                        : 'hover:bg-indigo-200 text-amber-700'
                  }`}
                  title="Grundriss-Vorlage kalibrieren (2-Punkt-Maßstab)"
                >
                  <Ruler className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!hasFloorPlan}
                  onClick={(e) => {
                    e.stopPropagation();
                    setFocusedLayerId(ROOT_FLOORPLAN_LAYER_ID);
                    if (isFpEraseTool) {
                      setActiveTool('select');
                    } else {
                      setActiveLayer(ROOT_FLOORPLAN_LAYER_ID);
                      setActiveTool('floorplan-erase-rect');
                    }
                  }}
                  className={`p-0.5 rounded disabled:opacity-30 ${
                    isFpEraseTool
                      ? 'bg-rose-600 text-white'
                      : isGreen
                        ? 'hover:bg-neutral-700 text-rose-200'
                        : 'hover:bg-indigo-200 text-rose-700'
                  }`}
                  title="Grundriss-Radiergummi (schaltet Grundriss auf Grün)"
                >
                  <Eraser className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleLayerVisibility(layer.id);
              }}
              className={`p-0.5 rounded ${
                isGreen
                  ? 'hover:bg-neutral-700 text-white'
                  : layer.visible
                    ? 'hover:bg-indigo-200 text-indigo-700'
                    : 'hover:bg-indigo-200 text-slate-400'
              }`}
              title={layer.visible ? 'Ausblenden' : 'Einblenden'}
            >
              {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>

            {/* Ampel-Button (nur für echte Arbeitsebenen + Grundriss, nicht für Varianten-Knoten) */}
            {!isVariant && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setFocusedLayerId(layer.id);
                  toggleLayerAmpel(layer.id);
                }}
                className={`p-1 rounded-full transition cursor-pointer ${
                  isGreen ? 'hover:bg-neutral-700' : 'hover:bg-slate-200/80'
                }`}
                title={
                  isGreen
                    ? 'Ampel GRÜN (aktiv & bearbeitbar) – Klicken zum Sperren (Rot)'
                    : 'Ampel ROT (gesperrt) – Klicken zum Aktivieren (Grün, alle anderen gehen auf Rot)'
                }
              >
                <span
                  className={`block w-3 h-3 rounded-full border transition ${
                    isGreen
                      ? 'bg-emerald-500 border-emerald-200 shadow-[0_0_6px_rgba(16,185,129,0.85)]'
                      : 'bg-rose-500 border-rose-700/60 opacity-85 hover:opacity-100'
                  }`}
                />
              </button>
            )}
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
      icon={<Layers className="w-3.5 h-3.5 text-neutral-900" />}
      tone="indigo"
      headerRight={
        <button
          type="button"
          onClick={() => addLayer(ROOT_FLOORPLAN_LAYER_ID)}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-neutral-900 hover:bg-neutral-800 text-[#FFCC00] shadow-xs"
          title="Neue Stellplan-Variante unter Grundriss anlegen"
        >
          <Plus className="w-3 h-3" />
          Var.
        </button>
      }
    >
      <input
        ref={floorPlanInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,application/pdf,.pdf"
        className="hidden"
        onChange={handleFloorPlanFile}
      />

      <PdfPagePickerModal
        pdfHandle={pendingPdf}
        onClose={() => setPendingPdf(null)}
        onConfirmPage={(dataUrl, widthPx, heightPx) => {
          importFloorPlanImage(dataUrl, widthPx, heightPx);
          onFloorPlanImported?.();
        }}
      />

      {/* Kompakte Grundriss-Leiste (Deckkraft, Darstellung S/W, Radiergummi & Entfernen) */}
      {hasFloorPlan && (isRootSelected || isFpEraseTool) && (
        <div className="px-2.5 py-2 border-b border-indigo-200 bg-sky-50/90 space-y-1.5 text-[11px]">
          <div className="flex items-center gap-2">
            <span className="text-sky-900 font-medium shrink-0">Bild</span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={floorPlan.opacity}
              onChange={(e) => updateFloorPlanSettings({ opacity: Number(e.target.value) })}
              className="flex-1 min-w-0 accent-sky-700"
              title="Deckkraft der geladenen Grundriss-Vorlage"
            />
            <span className="font-mono text-sky-900 w-8 text-right shrink-0">
              {Math.round(floorPlan.opacity * 100)}%
            </span>
            {fpWidthMm && fpHeightMm && (
              <span
                className="font-mono text-[10px] text-slate-600 hidden sm:inline shrink-0"
                title="Kalibrierte Grundriss-Größe"
              >
                {formatLengthMm(fpWidthMm, 'm')}×{formatLengthMm(fpHeightMm, 'm')}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                if (confirm('Geladenes Grundriss-Bild wirklich entfernen?')) {
                  removeFloorPlan();
                }
              }}
              className="p-0.5 rounded text-red-700 hover:bg-red-100 shrink-0"
              title="Grundriss-Bild entfernen"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Darstellung: Original | Grau | S/W (Linien) */}
          <div className="flex items-center gap-1.5">
            <span className="text-sky-900/80 font-medium shrink-0">Stil</span>
            <div className="grid grid-cols-3 gap-0.5 flex-1 bg-white/80 p-0.5 rounded border border-sky-200">
              {(
                [
                  { id: 'color', label: 'Original' },
                  { id: 'grayscale', label: 'Grau' },
                  { id: 'bw', label: 'S/W' },
                ] as { id: FloorPlanDisplayMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateFloorPlanSettings({ displayMode: opt.id })}
                  className={`py-0.5 rounded text-[10px] font-semibold transition ${
                    fpDisplayMode === opt.id
                      ? 'bg-sky-700 text-white shadow-2xs'
                      : 'text-slate-700 hover:bg-sky-100'
                  }`}
                  title={
                    opt.id === 'bw'
                      ? 'Schwarz-Weiß-Linienmodus: helle Raumfüllungen werden reinweiß'
                      : opt.id === 'grayscale'
                        ? 'Graustufen-Darstellung'
                        : 'Originalfarben des Grundrisses'
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {fpDisplayMode === 'bw' && (
            <div className="flex items-center gap-2 pl-1">
              <span className="text-[10px] text-sky-900/75 shrink-0">Schwelle</span>
              <input
                type="range"
                min={80}
                max={240}
                step={5}
                value={fpBwThreshold}
                onChange={(e) => updateFloorPlanSettings({ bwThreshold: Number(e.target.value) })}
                className="flex-1 min-w-0 accent-slate-800"
                title="Schwellwert für Schwarz-Weiß-Linien (höher = mehr Linien bleiben sichtbar, niedriger = stärkere Aufhellung)"
              />
              <span className="font-mono text-[10px] text-slate-700 w-7 text-right shrink-0">
                {fpBwThreshold}
              </span>
            </div>
          )}

          {/* Grundriss-Radiergummi (Rechteck & Pinsel) */}
          <div className="flex items-center gap-1 pt-0.5">
            <span className="text-sky-900/80 font-medium shrink-0">Radierer</span>
            <button
              type="button"
              onClick={() =>
                setActiveTool(
                  activeTool === 'floorplan-erase-rect' ? 'select' : 'floorplan-erase-rect',
                )
              }
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition ${
                activeTool === 'floorplan-erase-rect'
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-white text-slate-700 border-sky-200 hover:bg-rose-50'
              }`}
              title="Rechteck-Radierer: Bereich auf dem Grundriss aufziehen und weiß überdecken"
            >
              <Square className="w-2.5 h-2.5" />
              Rechteck
            </button>
            <button
              type="button"
              onClick={() =>
                setActiveTool(
                  activeTool === 'floorplan-erase-brush' ? 'select' : 'floorplan-erase-brush',
                )
              }
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition ${
                activeTool === 'floorplan-erase-brush'
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-white text-slate-700 border-sky-200 hover:bg-rose-50'
              }`}
              title="Pinsel-Radierer: Störlinien auf dem Grundriss frei wegradieren"
            >
              <Paintbrush className="w-2.5 h-2.5" />
              Pinsel
            </button>
            {fpEraseCount > 0 && (
              <button
                type="button"
                onClick={clearFloorPlanEraseOps}
                className="ml-auto inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium text-rose-700 bg-white hover:bg-rose-100 border border-rose-200 shrink-0"
                title="Alle Radierungen auf dem Grundriss zurücksetzen (rückgängig machbar mit Strg+Z)"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                {fpEraseCount}
              </button>
            )}
          </div>

          {activeTool === 'floorplan-erase-brush' && (
            <div className="flex items-center gap-2 pl-1">
              <span className="text-[10px] text-rose-900/80 shrink-0">Größe</span>
              <input
                type="range"
                min={100}
                max={2000}
                step={50}
                value={floorPlanEraserSizeMm}
                onChange={(e) => setFloorPlanEraserSizeMm(Number(e.target.value))}
                className="flex-1 min-w-0 accent-rose-600"
                title="Pinsel-Durchmesser in mm"
              />
              <span className="font-mono text-[10px] text-rose-900 w-10 text-right shrink-0">
                {formatLengthMm(floorPlanEraserSizeMm, 'cm')}
              </span>
            </div>
          )}
        </div>
      )}

      {activeLayer && (
        <div className="border-b border-indigo-200/80 bg-indigo-100/45">
          {activeLayer.type !== 'floorplan' && (
            <div className="px-2 py-1 flex items-center justify-between gap-1">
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
                  title="Nach oben (weiter in den Hintergrund)"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  onClick={() => moveLayerOrder(activeLayer.id, 'down')}
                  className="p-1 rounded text-indigo-900 bg-white/80 hover:bg-white border border-indigo-200 disabled:opacity-30"
                  title="Nach unten (weiter in den Vordergrund)"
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

          {/* Deckkraft-Regler für die aktuell gewählte Ebene / Variante (vererbt sich auf Unterebenen!) */}
          {(activeLayer.type !== 'floorplan' || !hasFloorPlan) && (
            <div className="px-2.5 py-1 border-t border-indigo-200/60 flex items-center gap-2 text-[11px]">
              <span className="text-indigo-950/80 font-medium shrink-0">Deckkraft</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={activeLayer.opacity}
                onChange={(e) => setLayerOpacity(activeLayer.id, Number(e.target.value))}
                className="flex-1 min-w-0 accent-indigo-600 cursor-pointer"
                title={`Deckkraft für „${activeLayer.name}“ (inkl. Unterebenen)`}
              />
              <span className="font-mono text-indigo-950 w-8 text-right shrink-0">
                {Math.round(activeLayer.opacity * 100)}%
              </span>
            </div>
          )}
        </div>
      )}

      <div className="p-2 flex-1 min-h-24 max-h-64 overflow-y-auto space-y-1">
        {roots.map((root) => renderNode(root, 0))}
      </div>

      <div className="px-2.5 py-1 border-t border-indigo-200/80 bg-indigo-100/45 text-[10px] text-indigo-900/75 flex items-center justify-between gap-1">
        {activeLayerId === null ? (
          <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            Alle Ebenen auf Rot (Ansicht)
          </span>
        ) : (
          <span>↑ Hintergrund · ↓ Vordergrund</span>
        )}
        <span>Ampel = Aktivieren</span>
      </div>
    </PanelBox>
  );
};
