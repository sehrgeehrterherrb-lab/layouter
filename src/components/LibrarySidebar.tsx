import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  CopyPlus,
  Trash2,
  Download,
  Upload,
  Package,
} from 'lucide-react';
import type { EquipmentTemplate } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import { getPartsBounds } from '../utils/geometry';
import { formatSmartMm } from '../utils/units';
import { downloadJsonFile, readJsonFile } from '../utils/storage';
import { PanelBox } from './PanelBox';

const TemplateThumb: React.FC<{ template: EquipmentTemplate }> = ({ template }) => {
  const bounds = getPartsBounds(template.parts);
  const pad = Math.max(bounds.width, bounds.height) * 0.12 + 50;
  const vbX = bounds.minX - pad;
  const vbY = bounds.minY - pad;
  const vbW = Math.max(bounds.width + pad * 2, 200);
  const vbH = Math.max(bounds.height + pad * 2, 200);

  const sorted = [...template.parts].sort((a, b) =>
    a.role === 'clearance' && b.role === 'body' ? -1 : 1,
  );

  return (
    <svg
      viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
      className="w-10 h-10 shrink-0 rounded bg-white border border-amber-300/80 p-0.5"
    >
      {sorted.map((p) => {
        const isClear = p.role === 'clearance';
        const cx = p.x + p.width / 2;
        const cy = p.y + p.height / 2;
        const transform = p.rotation ? `rotate(${p.rotation} ${cx} ${cy})` : undefined;

        if (p.kind === 'circle') {
          return (
            <ellipse
              key={p.id}
              cx={cx}
              cy={cy}
              rx={p.width / 2}
              ry={p.height / 2}
              fill={p.fill}
              fillOpacity={isClear ? 0.25 : 0.9}
              stroke={p.stroke}
              strokeWidth={Math.max(vbW, vbH) * 0.025}
              strokeDasharray={isClear ? `${vbW * 0.06} ${vbW * 0.04}` : undefined}
              transform={transform}
            />
          );
        }
        return (
          <rect
            key={p.id}
            x={p.x}
            y={p.y}
            width={p.width}
            height={p.height}
            fill={p.fill}
            fillOpacity={isClear ? 0.25 : 0.9}
            stroke={p.stroke}
            strokeWidth={Math.max(vbW, vbH) * 0.025}
            strokeDasharray={isClear ? `${vbW * 0.06} ${vbW * 0.04}` : undefined}
            transform={transform}
          />
        );
      })}
    </svg>
  );
};

interface LibrarySidebarProps {
  onQuickPlace: (templateId: string) => void;
}

export const LibrarySidebar: React.FC<LibrarySidebarProps> = ({ onQuickPlace }) => {
  const library = useLayoutStore((s) => s.library);
  const openEquipmentEditor = useLayoutStore((s) => s.openEquipmentEditor);
  const deleteTemplateFromLibrary = useLayoutStore((s) => s.deleteTemplateFromLibrary);
  const importLibraryTemplates = useLayoutStore((s) => s.importLibraryTemplates);

  const [query, setQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? library.filter(
          (t) =>
            t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q),
        )
      : library;

    const map = new Map<string, EquipmentTemplate[]>();
    for (const tpl of filtered) {
      const cat = tpl.category || 'Allgemein';
      const arr = map.get(cat) ?? [];
      arr.push(tpl);
      map.set(cat, arr);
    }
    return Array.from(map.entries());
  }, [library, query]);

  const handleExportLibrary = () => {
    downloadJsonFile('betriebsmittel-bibliothek.json', {
      type: 'layouter-library',
      version: '1.0.0',
      templates: library,
    });
  };

  const handleImportLibrary = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await readJsonFile<{ templates?: EquipmentTemplate[] } | EquipmentTemplate[]>(
        file,
      );
      const list = Array.isArray(parsed) ? parsed : parsed.templates ?? [];
      const count = importLibraryTemplates(list);
      alert(`${count} neue Betriebsmittel-Vorlage(n) importiert.`);
    } catch {
      alert('Die ausgewählte Bibliotheksdatei konnte nicht gelesen werden.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <PanelBox
      title="Bibliothek"
      icon={<Package className="w-3.5 h-3.5 text-amber-800" />}
      tone="amber"
      defaultOpen={true}
      growWhenOpen={true}
      headerRight={
        <button
          type="button"
          onClick={() => openEquipmentEditor()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-700 hover:bg-amber-800 text-white shadow-xs"
        >
          <Plus className="w-3 h-3" />
          Neu
        </button>
      }
    >
      {/* Suche */}
      <div className="p-2 border-b border-amber-200/80">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-amber-700/60 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Betriebsmittel suchen…"
            className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-amber-300/80 bg-white/90 focus:bg-white focus:border-amber-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Liste */}
      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {grouped.map(([category, items]) => (
          <div key={category} className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-900/70 px-1">
              {category}
            </div>
            {items.map((tpl) => {
              const bodyParts = tpl.parts.filter((p) => p.role === 'body');
              const b = getPartsBounds(bodyParts.length > 0 ? bodyParts : tpl.parts);
              return (
                <div
                  key={tpl.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-layouter-template-id', tpl.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => onQuickPlace(tpl.id)}
                  className="group flex items-center gap-2 p-1.5 rounded-md border border-amber-200/90 bg-white/90 hover:border-amber-500 hover:bg-white cursor-grab active:cursor-grabbing transition shadow-2xs"
                >
                  <TemplateThumb template={tpl} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-800 truncate">
                      {tpl.name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {formatSmartMm(b.width)} × {formatSmartMm(b.height)}
                    </div>
                  </div>
                  <div className="flex flex-col gap-0.5 opacity-0 group-hover:opacity-100 transition">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEquipmentEditor(tpl);
                      }}
                      className="p-1 rounded hover:bg-amber-100 text-slate-500 hover:text-amber-900"
                      title="Als Vorlage kopieren"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (
                          confirm(
                            `„${tpl.name}“ aus der Bibliothek entfernen? (Bereits platzierte Objekte im Projekt bleiben erhalten.)`,
                          )
                        ) {
                          deleteTemplateFromLibrary(tpl.id);
                        }
                      }}
                      className="p-1 rounded hover:bg-red-100 text-slate-400 hover:text-red-600"
                      title="Aus Bibliothek löschen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

        {grouped.length === 0 && (
          <div className="text-xs text-amber-800/60 text-center py-6">
            Keine passenden Betriebsmittel gefunden.
          </div>
        )}
      </div>

      {/* Footer: Bib Export/Import */}
      <div className="p-2 border-t border-amber-200/80 bg-amber-100/50 flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleExportLibrary}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-amber-950 hover:bg-amber-200/70 border border-amber-300 bg-white/80"
          title="Bibliothek als JSON exportieren"
        >
          <Download className="w-3 h-3" />
          Export
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-amber-950 hover:bg-amber-200/70 border border-amber-300 bg-white/80"
          title="Bibliothek aus JSON importieren"
        >
          <Upload className="w-3 h-3" />
          Import
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleImportLibrary}
        />
      </div>
    </PanelBox>
  );
};
