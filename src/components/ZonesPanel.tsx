import React, { useMemo } from 'react';
import {
  Paintbrush,
  Eraser,
  Plus,
  Trash2,
  Crosshair,
  RotateCcw,
  MousePointer2,
  Sparkles,
  Layers,
} from 'lucide-react';
import type { ZoneSmoothStyle } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import { computeSingleZoneStats } from '../utils/zoneCanvas';
import {
  getOrderedLayerSelectOptions,
  isLayerEffectivelyLocked,
  isLayerEffectivelyVisible,
} from '../utils/layerTree';
import { formatSmartMm } from '../utils/units';
import { PanelBox } from './PanelBox';
import { ColorPickerPopover } from './ColorPickerPopover';
import { LayerSelectOptions } from './LayerSelectOptions';

export const ZonesPanel: React.FC = () => {
  const project = useLayoutStore((s) => s.project);
  const zones = project.zones;
  const layers = project.layers;
  const activeTool = useLayoutStore((s) => s.activeTool);
  const activeZoneId = useLayoutStore((s) => s.activeZoneId);
  const zoneBrushRadiusCells = useLayoutStore((s) => s.zoneBrushRadiusCells);

  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const requestStandardLayerAction = useLayoutStore((s) => s.requestStandardLayerAction);
  const setActiveZoneId = useLayoutStore((s) => s.setActiveZoneId);
  const setZoneBrushRadiusCells = useLayoutStore((s) => s.setZoneBrushRadiusCells);
  const addZoneDef = useLayoutStore((s) => s.addZoneDef);
  const updateZoneDef = useLayoutStore((s) => s.updateZoneDef);
  const deleteZoneDef = useLayoutStore((s) => s.deleteZoneDef);
  const clearZoneCells = useLayoutStore((s) => s.clearZoneCells);
  const smoothZone = useLayoutStore((s) => s.smoothZone);
  const setZonesOpacity = useLayoutStore((s) => s.setZonesOpacity);
  const setZoneCellSizeMm = useLayoutStore((s) => s.setZoneCellSizeMm);

  const isZoneToolActive = activeTool === 'zone-paint' || activeTool === 'zone-erase';
  const zonesOpacity = zones.opacity ?? 0.38;

  const layerSelectOptions = useMemo(
    () => getOrderedLayerSelectOptions(layers, false),
    [layers],
  );

  const statsMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeSingleZoneStats>>();
    for (const z of zones.definitions) {
      map.set(z.id, computeSingleZoneStats(z, zones.cellSizeMm));
    }
    return map;
  }, [zones.cellSizeMm, zones.definitions]);

  const visibleTotalSqm = useMemo(() => {
    let sum = 0;
    for (const z of zones.definitions) {
      if (!isLayerEffectivelyVisible(z.layerId, layers)) continue;
      sum += statsMap.get(z.id)?.areaSqm ?? 0;
    }
    return sum;
  }, [layers, statsMap, zones.definitions]);

  const brushDiameterMm =
    zoneBrushRadiusCells <= 1
      ? zones.cellSizeMm
      : (zoneBrushRadiusCells * 2 - 1) * zones.cellSizeMm;

  const hasAnyCells = zones.definitions.some((z) => z.cells.length > 0);

  return (
    <PanelBox
      panelId="zones"
      title="Bereiche / Zonen"
      icon={<Paintbrush className="w-3.5 h-3.5 text-neutral-200" />}
      tone="rose"
      autoOpenWhen={isZoneToolActive}
      headerRight={
        <button
          type="button"
          onClick={() => {
            requestStandardLayerAction('zones', 'Bereiche/Zonen', (targetLayerId) => {
              addZoneDef(undefined, undefined, targetLayerId);
            });
          }}
          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[11px] font-medium bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
          title="Neuen Bereich anlegen (Sichtbarkeit über Ebenen-Baum)"
        >
          <Plus className="w-3 h-3" />
          Zone
        </button>
      }
    >
      <div className="p-2.5 space-y-2.5 max-h-96 overflow-y-auto">
        {/* Pinsel / Radiergummi / Fertig */}
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => {
              requestStandardLayerAction('zones', 'Bereiche/Zonen', (targetLayerId) => {
                const currentDefs = useLayoutStore.getState().project.zones.definitions;
                const currentLayers = useLayoutStore.getState().project.layers;
                const zonesOnLayer = currentDefs.filter(
                  (z) => z.layerId === targetLayerId && isLayerEffectivelyVisible(z.layerId, currentLayers),
                );
                if (zonesOnLayer.length === 0) {
                  addZoneDef(undefined, undefined, targetLayerId);
                } else {
                  const curZoneId = useLayoutStore.getState().activeZoneId;
                  const currentOk = zonesOnLayer.some((z) => z.id === curZoneId);
                  if (!currentOk) setActiveZoneId(zonesOnLayer[0].id);
                  setActiveTool('zone-paint');
                }
              });
            }}
            className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium border transition ${
              activeTool === 'zone-paint'
                ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                : 'bg-white text-slate-700 border-rose-300 hover:bg-rose-100/70'
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            Pinsel
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('zone-erase')}
            className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium border transition ${
              activeTool === 'zone-erase'
                ? 'bg-slate-800 text-white border-slate-900 shadow-xs'
                : 'bg-white text-slate-700 border-rose-300 hover:bg-rose-100/70'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            Radierer
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('select')}
            className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium border transition ${
              !isZoneToolActive
                ? 'bg-rose-100 text-rose-900 border-rose-300'
                : 'bg-white text-slate-700 border-rose-300 hover:bg-rose-100/70'
            }`}
            title="Zurück zum Auswahl-Werkzeug (Esc)"
          >
            <MousePointer2 className="w-3.5 h-3.5" />
            Fertig
          </button>
        </div>

        {/* Pinselgröße, Deckkraft & Raster */}
        <div className="rounded-md bg-white/80 border border-rose-200 p-2 space-y-2">
          <div>
            <div className="flex items-center justify-between text-[11px] text-rose-950/80 mb-0.5">
              <span>Pinselgröße</span>
              <span className="font-mono font-medium">Ø {formatSmartMm(brushDiameterMm)}</span>
            </div>
            <input
              type="range"
              min={1}
              max={15}
              step={1}
              value={zoneBrushRadiusCells}
              onChange={(e) => setZoneBrushRadiusCells(Number(e.target.value))}
              className="w-full accent-rose-600"
            />
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
            <div>
              <div className="flex items-center justify-between text-[11px] text-rose-950/80 mb-0.5">
                <span>Deckkraft</span>
                <span className="font-mono">{Math.round(zonesOpacity * 100)} %</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.75}
                step={0.05}
                value={zonesOpacity}
                onChange={(e) => setZonesOpacity(Number(e.target.value))}
                className="w-full accent-rose-600"
              />
            </div>

            <div>
              <div className="text-[10px] text-rose-950/70 mb-0.5">Raster</div>
              <select
                value={zones.cellSizeMm}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (
                    !hasAnyCells ||
                    confirm(
                      'Beim Ändern der Zonen-Rastergröße werden bisher bemalte Zellen zurückgesetzt. Fortfahren?',
                    )
                  ) {
                    setZoneCellSizeMm(next);
                  }
                }}
                className="text-[11px] rounded border border-rose-300 bg-white px-1 py-0.5 font-mono"
                title="Zellengröße des Zonen-Rasters"
              >
                <option value={200}>20 cm</option>
                <option value={250}>25 cm</option>
                <option value={500}>50 cm</option>
              </select>
            </div>
          </div>
        </div>

        {/* Zonen-Liste (Sichtbarkeit ausschließlich über Ebenen-Baum!) */}
        {zones.definitions.length === 0 ? (
          <p className="text-xs text-rose-900/70 text-center py-2 leading-relaxed">
            Klicke auf <strong>+ Zone</strong>. Sichtbarkeit und Sperre steuerst du zentral über
            die zugeordnete Ebene im Ebenen-Baum.
          </p>
        ) : (
          <div className="space-y-2">
            {zones.definitions.map((z) => {
              const isSelected = z.id === activeZoneId;
              const stats = statsMap.get(z.id);
              const sqmLabel = stats
                ? `${stats.areaSqm.toFixed(1).replace('.', ',')} m²`
                : '0,0 m²';
              const layerVis = isLayerEffectivelyVisible(z.layerId, layers);
              const layerLocked = isLayerEffectivelyLocked(z.layerId, layers);
              const smoothLevel = z.smoothLevel ?? 0;
              const smoothStyle: ZoneSmoothStyle = z.smoothStyle ?? 'architectural';

              return (
                <div
                  key={z.id}
                  onClick={() => {
                    setActiveZoneId(z.id);
                    if (!layerLocked && layerVis) setActiveTool('zone-paint');
                  }}
                  className={`rounded-md border p-2 space-y-1.5 transition cursor-pointer ${
                    isSelected && activeTool === 'zone-paint'
                      ? 'bg-white border-rose-500 ring-2 ring-rose-300/70 shadow-xs'
                      : 'bg-white/90 border-rose-200 hover:border-rose-400'
                  } ${!layerVis ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <ColorPickerPopover
                      value={z.color}
                      onChange={(color) => updateZoneDef(z.id, { color })}
                      size="sm"
                      title="Zonenfarbe ändern"
                    />
                    <input
                      type="text"
                      value={z.name}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => updateZoneDef(z.id, { name: e.target.value })}
                      className="flex-1 min-w-0 text-xs font-semibold text-slate-800 bg-transparent hover:bg-rose-50 focus:bg-white border border-transparent focus:border-rose-400 rounded px-1 py-0.5 focus:outline-none"
                    />
                    <span className="text-[11px] font-mono font-medium text-rose-900 bg-rose-100/80 px-1.5 py-0.5 rounded shrink-0">
                      {sqmLabel}
                    </span>
                  </div>

                  {/* Ebenenzuordnung */}
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <Layers className="w-3 h-3 text-indigo-600 shrink-0" />
                    <select
                      value={z.layerId}
                      onChange={(e) => updateZoneDef(z.id, { layerId: e.target.value })}
                      className="flex-1 min-w-0 text-[11px] rounded border border-indigo-200 bg-indigo-50/50 px-1.5 py-0.5 text-slate-700 focus:outline-none focus:border-indigo-500"
                      title="Zugeordnete Ebene im Ebenen-Baum"
                    >
                      <LayerSelectOptions options={layerSelectOptions} />
                    </select>
                    {!layerVis && (
                      <span className="text-[10px] text-slate-400 shrink-0">(Ebene aus)</span>
                    )}
                  </div>

                  {/* Glätten-Steuerung */}
                  {z.cells.length > 0 && (
                    <div
                      className="pt-1.5 border-t border-rose-100 space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            smoothZone(z.id, smoothLevel >= 3 ? 1 : smoothLevel + 1, smoothStyle)
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border transition ${
                            smoothLevel > 0
                              ? 'bg-rose-600 text-white border-rose-700 hover:bg-rose-700'
                              : 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100'
                          }`}
                          title="Bemalte Form glätten (Stufe 1 → 2 → 3)"
                        >
                          <Sparkles className="w-3 h-3" />
                          Glätten{smoothLevel > 0 ? ` (${smoothLevel})` : ''}
                        </button>

                        <div className="flex items-center rounded border border-rose-200 bg-rose-50/60 p-0.5 text-[10px] font-mono">
                          {[0, 1, 2, 3].map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => smoothZone(z.id, lvl, smoothStyle)}
                              className={`px-1.5 py-0.5 rounded transition ${
                                smoothLevel === lvl
                                  ? 'bg-white text-rose-900 font-bold shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              {lvl === 0 ? 'Roh' : lvl}
                            </button>
                          ))}
                        </div>
                      </div>

                      {smoothLevel > 0 && (
                        <div className="flex items-center gap-1 text-[10px]">
                          <span className="text-slate-500 mr-0.5">Stil:</span>
                          <button
                            type="button"
                            onClick={() => smoothZone(z.id, smoothLevel, 'architectural')}
                            className={`flex-1 py-0.5 rounded border font-medium ${
                              smoothStyle === 'architectural'
                                ? 'bg-slate-800 text-white border-slate-800'
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            Gerade
                          </button>
                          <button
                            type="button"
                            onClick={() => smoothZone(z.id, smoothLevel, 'organic')}
                            className={`flex-1 py-0.5 rounded border font-medium ${
                              smoothStyle === 'organic'
                                ? 'bg-slate-800 text-white border-slate-800'
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            Weich
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Aktions-Icons (kein extra Auge – Sichtbarkeit läuft über Ebene!) */}
                  <div className="flex items-center justify-end gap-1 pt-1 border-t border-rose-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateZoneDef(z.id, { labelOffset: { x: 0, y: 0 } });
                      }}
                      className="p-0.5 rounded text-slate-500 hover:bg-rose-100 hover:text-rose-800"
                      title="Beschriftung wieder zentrieren"
                    >
                      <Crosshair className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (
                          z.cells.length > 0 &&
                          confirm(`Alle bemalten Flächen von „${z.name}“ leeren?`)
                        ) {
                          clearZoneCells(z.id);
                        }
                      }}
                      className="p-0.5 rounded text-slate-500 hover:bg-amber-100 hover:text-amber-800"
                      title="Bemalte Fläche leeren"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`Zone „${z.name}“ komplett löschen?`)) {
                          deleteZoneDef(z.id);
                        }
                      }}
                      className="p-0.5 rounded text-slate-400 hover:bg-red-100 hover:text-red-700"
                      title="Zone löschen"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="flex items-center justify-between text-[11px] text-rose-900/75 pt-1 px-0.5">
              <span>Sichtbare Zonenfläche:</span>
              <span className="font-mono font-semibold text-rose-950">
                {visibleTotalSqm.toFixed(1).replace('.', ',')} m²
              </span>
            </div>
          </div>
        )}
      </div>
    </PanelBox>
  );
};
