import React from 'react';
import { Group as GroupIcon } from 'lucide-react';
import { useLayoutStore } from '../../store/useLayoutStore';
import { GroupTransformControls } from './GroupTransformControls';

interface MultiItemInspectorProps {
  itemCount: number;
  multiAngle: number;
  onRotateBy: (deltaDeg: number) => void;
  onSetAngle: (targetDeg: number) => void;
}

export const MultiItemInspector: React.FC<MultiItemInspectorProps> = ({
  itemCount,
  multiAngle,
  onRotateBy,
  onSetAngle,
}) => {
  const groupSelectedItems = useLayoutStore((s) => s.groupSelectedItems);
  const flipSelection = useLayoutStore((s) => s.flipSelection);

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-white/90 border border-emerald-300 p-2.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
          Mehrfachauswahl
        </div>
        <div className="text-sm font-semibold text-slate-900 mt-0.5">
          {itemCount} Objekte ausgewählt
        </div>
      </div>

      <button
        type="button"
        onClick={() => groupSelectedItems()}
        className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs"
      >
        <GroupIcon className="w-4 h-4" />
        Als Arbeitsplatz gruppieren (Strg+G)
      </button>

      <GroupTransformControls
        angleDeg={multiAngle}
        onRotateBy={onRotateBy}
        onSetAngle={onSetAngle}
        onFlip={flipSelection}
      />
    </div>
  );
};
