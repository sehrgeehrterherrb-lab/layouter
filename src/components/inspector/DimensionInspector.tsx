import React from 'react';
import { Trash2 } from 'lucide-react';
import type { DimensionLine } from '../../types/layout';
import type { LayerSelectOption } from '../../utils/layerTree';
import { useLayoutStore } from '../../store/useLayoutStore';
import { formatSmartMm } from '../../utils/units';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { DIMENSION_COLOR_SWATCHES } from '../ToolsPanel';
import { LayerSelectOptions } from '../LayerSelectOptions';

interface DimensionInspectorProps {
  dimension: DimensionLine;
  layerSelectOptions: LayerSelectOption[];
}

export const DimensionInspector: React.FC<DimensionInspectorProps> = ({
  dimension,
  layerSelectOptions,
}) => {
  const updateDimension = useLayoutStore((s) => s.updateDimension);
  const deleteDimension = useLayoutStore((s) => s.deleteDimension);

  const lenMm = Math.hypot(
    dimension.x2 - dimension.x1,
    dimension.y2 - dimension.y1,
  );

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-white/90 border border-sky-300 p-2.5">
        <div className="text-[10px] font-bold tracking-wide text-sky-700">
          Maßlinie
        </div>
        <div className="mt-0.5 flex items-baseline gap-2">
          <span className="text-base font-mono font-bold text-slate-900">
            {formatSmartMm(lenMm)}
          </span>
          <span className="text-xs font-mono text-slate-500">
            ({Math.round(lenMm / 10)} cm)
          </span>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">
          Zusatzlabel (optional)
        </label>
        <input
          type="text"
          value={dimension.label ?? ''}
          placeholder="z. B. Durchgang, Fluchtweg…"
          onChange={(e) =>
            updateDimension(dimension.id, {
              label: e.target.value || undefined,
            })
          }
          className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
        />
        <div className="flex flex-wrap gap-1 mt-1.5">
          {['Durchgang', 'Fluchtweg', 'Wandabstand', 'Gasse'].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => updateDimension(dimension.id, { label: preset })}
              className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-white hover:bg-sky-100 border border-sky-300 text-sky-900"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">Farbe</label>
        <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md bg-white border border-emerald-300">
          <div className="flex items-center gap-1.5">
            {DIMENSION_COLOR_SWATCHES.map((sw) => {
              const cur = (dimension.color || '#0369a1').toLowerCase();
              const active = cur === sw.color.toLowerCase();
              return (
                <button
                  key={sw.color}
                  type="button"
                  onClick={() =>
                    updateDimension(dimension.id, { color: sw.color })
                  }
                  title={sw.label}
                  className={`w-5 h-5 rounded-full border transition ${
                    active
                      ? 'ring-2 ring-offset-1 ring-emerald-600 border-white'
                      : 'border-black/20 hover:scale-110'
                  }`}
                  style={{ backgroundColor: sw.color }}
                />
              );
            })}
          </div>
          <ColorPickerPopover
            value={dimension.color || '#0369a1'}
            onChange={(color) => updateDimension(dimension.id, { color })}
            title="Farbpalette öffnen"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
        <select
          value={dimension.layerId}
          onChange={(e) =>
            updateDimension(dimension.id, { layerId: e.target.value })
          }
          className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
        >
          <LayerSelectOptions options={layerSelectOptions} />
        </select>
      </div>

      <button
        type="button"
        onClick={() => deleteDimension(dimension.id)}
        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-200 text-red-700"
      >
        <Trash2 className="w-3.5 h-3.5" />
        Maßlinie löschen (Entf)
      </button>
    </div>
  );
};
