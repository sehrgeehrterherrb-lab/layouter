import React, { useMemo } from 'react';
import {
  Paintbrush,
  Eraser,
  Plus,
  Eye,
  EyeOff,
  Trash2,
  Crosshair,
  RotateCcw,
  MousePointer2,
} from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';
import { computeZoneStats } from '../utils/zoneCanvas';
import { formatSmartMm } from '../utils/units';
import { PanelBox } from './PanelBox';

export const ZonesPanel: React.FC = () => {
  const zones = useLayoutStore((s) => s.project.zones);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const activeZoneId = useLayoutStore((s) => s.activeZoneId);
  const zoneBrushRadiusCells = useLayoutStore((s) => s.zoneBrushRadiusCells);

  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const setActiveZoneId = useLayoutStore((s) => s.setActiveZoneId);
  const setZoneBrushRadiusCells = useLayoutStore((s) => s.setZoneBrushRadiusCells);
  const addZoneDef = useLayoutStore((s) => s.addZoneDef);
  const updateZoneDef = useLayoutStore((s) => s.updateZoneDef);
  const deleteZoneDef = useLayoutStore((s) => s.deleteZoneDef);
  const clearZoneCells = useLayoutStore((s) => s.clearZoneCells);
  const setZonesOpacity = useLayoutStore((s) => s.setZonesOpacity);
  const toggleZonesVisible = useLayoutStore((s) => s.toggleZonesVisible);
  const setZoneCellSizeMm = useLayoutStore((s) => s.setZoneCellSizeMm);

  const isZoneToolActive = activeTool === 'zone-paint' || activeTool === 'zone-erase';
  const zonesVisible = zones.visible ?? true;
  const zonesOpacity = zones.opacity ?? 0.35;

  const statsMap = useMemo(
    () => computeZoneStats(zones.cells, zones.cellSizeMm),
    [zones.cells, zones.cellSizeMm],
  );

  const totalSqm = useMemo(() => {
    let sum = 0;
    for (const s of statsMap.values()) sum += s.areaSqm;
    return sum;
  }, [statsMap]);

  const brushDiameterMm =
    zoneBrushRadiusCells <= 1
      ? zones.cellSizeMm
      : (zoneBrushRadiusCells * 2 - 1) * zones.cellSizeMm;

  return (
    <PanelBox
      title="Bereiche / Zonen"
      icon={<Paintbrush className="w-3.5 h-3.5 text-rose-800" />}
      tone="rose"
      defaultOpen={false}
      autoOpenWhen={isZoneToolActive}
      headerRight={
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleZonesVisible}
            className="p-1 rounded hover:bg-rose-200/80 text-rose-900"
            title={zonesVisible ? 'Alle Zonen ausblenden' : 'Alle Zonen einblenden'}
          >
            {zonesVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 opacity-50" />}
          </button>
          <button
            type="button"
            onClick={() => addZoneDef()}
            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[11px] font-medium bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
            title="Neuen Bereich / Zone anlegen"
          >
            <Plus className="w-3 h-3" />
            Zone
          </button>
        </div>
      }
    >
      <div className="p-2.5 space-y-2.5 max-h-80 overflow-y-auto">
        {/* Pinsel / Radiergummi / Fertig */}
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => {
              if (!activeZoneId && zones.definitions.length === 0) {
                addZoneDef();
              } else {
                if (!activeZoneId && zones.definitions[0]) {
                  setActiveZoneId(zones.definitions[0].id);
                }
                setActiveTool('zone-paint');
              }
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

        {/* Pinselgröße & Deckkraft */}
        <div className="rounded-md bg-white/80 border border-rose-200 p-2 space-y-2">
          <div>
            <div className="flex items-center justify-between text-[11px] text-rose-950/80 mb-0.5">
              <span>Pinselgröße</span>
              <span className="font-mono font-medium">
                Ø {formatSmartMm(brushDiameterMm)}
              </span>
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
                    Object.keys(zones.cells).length === 0 ||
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

        {/* Zonen-Liste */}
        {zones.definitions.length === 0 ? (
          <p className="text-xs text-rose-900/70 text-center py-2 leading-relaxed">
            Noch keine Bereiche angelegt. Klicke auf <strong>+ Zone</strong>, um einen Bereich
            wie <em>„Verteilung“</em> oder <em>„Packbereich“</em> zu malen.
          </p>
        ) : (
          <div className="space-y-1.5">
            {zones.definitions.map((z) => {
              const isSelected = z.id === activeZoneId;
              const stats = statsMap.get(z.id);
              const sqmLabel = stats
                ? `${stats.areaSqm.toFixed(1).replace('.', ',')} m²`
                : '0,0 m²';
              const isVis = z.visible !== false;

              return (
                <div
                  key={z.id}
                  onClick={() => {
                    setActiveZoneId(z.id);
                    setActiveTool('zone-paint');
                  }}
                  className={`group rounded-md border p-1.5 transition cursor-pointer ${
                    isSelected && activeTool === 'zone-paint'
                      ? 'bg-white border-rose-500 ring-2 ring-rose-300/70 shadow-xs'
                      : 'bg-white/85 border-rose-200 hover:border-rose-400'
                  } ${!isVis ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={z.color}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => updateZoneDef(z.id, { color: e.target.value })}
                      className="w-5 h-5 rounded border border-slate-300 cursor-pointer shrink-0 p-0"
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

                  <div className="flex items-center justify-end gap-1 mt-1 pt-1 border-t border-rose-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateZoneDef(z.id, { labelOffset: { x: 0, y: 0 } });
                      }}
                      className="p-0.5 rounded text-slate-500 hover:bg-rose-100 hover:text-rose-800"
                      title="Beschriftung wieder im Schwerpunkt zentrieren"
                    >
                      <Crosshair className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateZoneDef(z.id, { visible: !isVis });
                      }}
                      className="p-0.5 rounded text-slate-500 hover:bg-rose-100 hover:text-rose-800"
                      title={isVis ? 'Zone ausblenden' : 'Zone einblenden'}
                    >
                      {isVis ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (stats && stats.cellCount > 0 && confirm(`Alle bemalten Flächen von „${z.name}“ leeren?`)) {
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
              <span>Bemalte Gesamtfläche:</span>
              <span className="font-mono font-semibold text-rose-950">
                {totalSqm.toFixed(1).replace('.', ',')} m²
              </span>
            </div>
          </div>
        )}
      </div>
    </PanelBox>
  );
};
