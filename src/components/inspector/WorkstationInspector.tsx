import React from 'react';
import { Crosshair, Pencil, Ungroup } from 'lucide-react';
import type { WorkstationGroup } from '../../types/layout';
import type { LayerSelectOption } from '../../utils/layerTree';
import { useLayoutStore } from '../../store/useLayoutStore';
import { normalizeAngleDeg } from '../../utils/units';
import { LayerSelectOptions } from '../LayerSelectOptions';
import { GroupTransformControls } from './GroupTransformControls';

interface WorkstationInspectorProps {
  workstation: WorkstationGroup;
  layerSelectOptions: LayerSelectOption[];
}

export const WorkstationInspector: React.FC<WorkstationInspectorProps> = ({
  workstation,
  layerSelectOptions,
}) => {
  const enterGroupEdit = useLayoutStore((s) => s.enterGroupEdit);
  const updateWorkstation = useLayoutStore((s) => s.updateWorkstation);
  const moveSelectionToLayer = useLayoutStore((s) => s.moveSelectionToLayer);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);
  const flipSelection = useLayoutStore((s) => s.flipSelection);
  const ungroupSelected = useLayoutStore((s) => s.ungroupSelected);

  return (
    <>
      <div className="rounded-md bg-white/90 border border-indigo-300 p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
            Arbeitsplatz ({workstation.itemIds.length} Teile)
          </span>
          <button
            type="button"
            onClick={() => enterGroupEdit(workstation.id)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 hover:underline"
            title="Einzelne Möbel im Arbeitsplatz nachjustieren"
          >
            <Pencil className="w-3 h-3" />
            Einzelteile
          </button>
        </div>

        <div>
          <label className="block text-[11px] text-slate-500 mb-0.5">
            Bezeichnung (Beschriftung)
          </label>
          <input
            type="text"
            value={workstation.name}
            onChange={(e) =>
              updateWorkstation(workstation.id, { name: e.target.value })
            }
            className="w-full rounded-md border border-indigo-300 bg-white px-2 py-1 text-sm font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between pt-0.5">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={workstation.showBorder}
              onChange={(e) =>
                updateWorkstation(workstation.id, {
                  showBorder: e.target.checked,
                })
              }
              className="accent-indigo-600 rounded"
            />
            Umrandung zeigen
          </label>
          <button
            type="button"
            onClick={() =>
              updateWorkstation(workstation.id, { labelOffset: { x: 0, y: 0 } })
            }
            className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-indigo-700"
            title="Text wieder zentrieren"
          >
            <Crosshair className="w-3 h-3" />
            Text zentrieren
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">Ebene</label>
        <select
          value={workstation.layerId}
          onChange={(e) => moveSelectionToLayer(e.target.value)}
          className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
        >
          <LayerSelectOptions options={layerSelectOptions} />
        </select>
      </div>

      <GroupTransformControls
        angleDeg={workstation.rotation ?? 0}
        onRotateBy={(delta) => rotateSelectionBy(delta)}
        onSetAngle={(targetDeg) => {
          const cur = workstation.rotation ?? 0;
          const delta = normalizeAngleDeg(targetDeg) - cur;
          if (Math.abs(delta) > 1e-4) rotateSelectionBy(delta);
        }}
        onFlip={flipSelection}
      />

      <button
        type="button"
        onClick={ungroupSelected}
        className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700"
      >
        <Ungroup className="w-3.5 h-3.5" />
        Gruppierung aufheben (Strg+Shift+G)
      </button>
    </>
  );
};
