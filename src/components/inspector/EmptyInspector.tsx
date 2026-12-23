import React from 'react';
import { ClipboardPaste } from 'lucide-react';
import { useLayoutStore } from '../../store/useLayoutStore';
import { formatSmartMm } from '../../utils/units';

export const EmptyInspector: React.FC = () => {
  const project = useLayoutStore((s) => s.project);
  const hasClipboard = useLayoutStore((s) =>
    Boolean(s.clipboard && (s.clipboard.items.length > 0 || s.clipboard.photo)),
  );
  const pasteClipboard = useLayoutStore((s) => s.pasteClipboard);
  const selectWorkstation = useLayoutStore((s) => s.selectWorkstation);
  const selectDimension = useLayoutStore((s) => s.selectDimension);

  return (
    <div className="space-y-3">
      <p className="text-xs text-emerald-950/70 leading-relaxed">
        Klicke ein Objekt oder eine Maßlinie an – oder ziehe einen{' '}
        <strong>Auswahlrahmen</strong> auf, um Möbel als Arbeitsplatz zu gruppieren.
      </p>

      {hasClipboard && (
        <button
          type="button"
          onClick={pasteClipboard}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900"
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          Kopierte Auswahl einfügen (Strg+V)
        </button>
      )}

      {project.workstations.length > 0 && (
        <div className="space-y-1 pt-2 border-t border-emerald-200/80">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-900/70">
            Arbeitsplätze ({project.workstations.length})
          </div>
          {project.workstations.map((ws) => (
            <button
              key={ws.id}
              type="button"
              onClick={() => selectWorkstation(ws.id)}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs bg-white/85 hover:bg-white border border-emerald-200 text-left text-slate-800"
            >
              <span className="font-medium truncate">{ws.name}</span>
              <span className="text-[10px] font-mono text-slate-500">
                {ws.itemIds.length} Teile
              </span>
            </button>
          ))}
        </div>
      )}

      {project.dimensions.length > 0 && (
        <div className="space-y-1 pt-2 border-t border-emerald-200/80">
          <div className="text-[10px] font-bold tracking-wide text-sky-900/70">
            Maßlinien ({project.dimensions.length})
          </div>
          {project.dimensions.map((d) => {
            const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => selectDimension(d.id)}
                className="w-full flex items-center justify-between px-2 py-1 rounded-md text-xs bg-white/85 hover:bg-white border border-sky-200 text-left text-slate-800"
              >
                <span className="truncate">{d.label || 'Maßlinie'}</span>
                <span className="text-[10px] font-mono font-semibold text-sky-800">
                  {formatSmartMm(len)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="text-xs text-emerald-900/70 flex items-center justify-between pt-2 border-t border-emerald-200/80">
        <span>Objekte gesamt:</span>
        <span className="font-mono font-semibold text-emerald-950">
          {project.items.length}
        </span>
      </div>
    </div>
  );
};
