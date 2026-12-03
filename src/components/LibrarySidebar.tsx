import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  CopyPlus,
  Trash2,
  Download,
  Upload,
  Package,
  Globe,
  User,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import type { EquipmentTemplate } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import { showToast } from '../store/useToastStore';
import { getPartsBounds, getPolygonTransformedPoints } from '../utils/geometry';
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
        if (p.kind === 'polygon' && p.points && p.points.length >= 6) {
          const pts = getPolygonTransformedPoints(p);
          const pairs: string[] = [];
          for (let i = 0; i < pts.length; i += 2) {
            pairs.push(`${pts[i]},${pts[i + 1]}`);
          }
          return (
            <polygon
              key={p.id}
              points={pairs.join(' ')}
              fill={p.fill}
              fillOpacity={isClear ? 0.25 : 0.9}
              stroke={p.stroke}
              strokeWidth={Math.max(vbW, vbH) * 0.025}
              strokeDasharray={isClear ? `${vbW * 0.06} ${vbW * 0.04}` : undefined}
            />
          );
        }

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
  onEditTemplateAsShapes: (templateId: string) => void;
}

type ScopeFilter = 'all' | 'global' | 'local';

export const LibrarySidebar: React.FC<LibrarySidebarProps> = ({
  onQuickPlace,
  onEditTemplateAsShapes,
}) => {
  const library = useLayoutStore((s) => s.library);
  const deleteTemplateFromLibrary = useLayoutStore((s) => s.deleteTemplateFromLibrary);
  const importLibraryTemplates = useLayoutStore((s) => s.importLibraryTemplates);

  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const toggleCategory = (category: string) => {
    setCollapsedCategories((prev) => ({ ...prev, [category]: !prev[category] }));
  };

  const globalCount = useMemo(
    () => library.filter((t) => t.scope !== 'local').length,
    [library],
  );
  const localCount = useMemo(
    () => library.filter((t) => t.scope === 'local').length,
    [library],
  );

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = library.filter((t) => {
      const isLocal = t.scope === 'local';
      if (scopeFilter === 'global' && isLocal) return false;
      if (scopeFilter === 'local' && !isLocal) return false;
      if (!q) return true;
      return t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
    });

    const map = new Map<string, EquipmentTemplate[]>();
    for (const tpl of filtered) {
      const cat = tpl.category || 'Allgemein';
      const arr = map.get(cat) ?? [];
      arr.push(tpl);
      map.set(cat, arr);
    }
    return Array.from(map.entries());
  }, [library, query, scopeFilter]);

  const handleExportLocalLibrary = () => {
    const localItems = library.filter((t) => t.scope === 'local');
    if (localItems.length === 0) {
      alert('Es gibt aktuell keine eigenen Vorlagen zum Exportieren.');
      return;
    }
    downloadJsonFile('eigene-betriebsmittel.layouter-bib', {
      fileType: 'layouter-library',
      type: 'layouter-library',
      version: '2.1.0',
      templates: localItems,
    });
    showToast(
      `Bibliothek exportiert (${localItems.length} Vorlagen)`,
      'success',
      'eigene-betriebsmittel.layouter-bib',
    );
  };

  const handleImportLibrary = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await readJsonFile<{
        fileType?: string;
        type?: string;
        templates?: EquipmentTemplate[];
        floorPlan?: unknown;
      }>(file);

      if (parsed?.fileType === 'layouter-project' || parsed?.floorPlan) {
        alert(
          'Das ist eine Stellplan-Projektdatei (.layouter). Bitte oben über „Öffnen“ laden.',
        );
        return;
      }

      const isLibrary =
        parsed?.fileType === 'layouter-library' || parsed?.type === 'layouter-library';
      if (!isLibrary || !Array.isArray(parsed.templates)) {
        throw new Error('Ungültiges Bibliotheksformat');
      }

      const count = importLibraryTemplates(parsed.templates);
      alert(`${count} neue Betriebsmittel-Vorlage(n) in „Eigene“ importiert.`);
    } catch {
      alert('Die Datei ist keine gültige Bibliotheksdatei (.layouter-bib).');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <PanelBox
      panelId="library"
      title="Bibliothek"
      icon={<Package className="w-3.5 h-3.5 text-neutral-900" />}
      tone="amber"
      growWhenOpen={true}
    >
      {/* Namespace-Tabs + Suche */}
      <div className="p-2 border-b border-amber-200/80 space-y-1.5">
        <div className="grid grid-cols-3 gap-1 bg-amber-100/75 p-0.5 rounded-md border border-amber-200">
          <button
            type="button"
            onClick={() => setScopeFilter('all')}
            className={`py-1 rounded text-[11px] font-medium transition ${
              scopeFilter === 'all'
                ? 'bg-white text-amber-950 shadow-2xs font-semibold'
                : 'text-amber-900/75 hover:text-amber-950'
            }`}
          >
            Alle ({library.length})
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('global')}
            className={`inline-flex items-center justify-center gap-1 py-1 rounded text-[11px] font-medium transition ${
              scopeFilter === 'global'
                ? 'bg-white text-amber-950 shadow-2xs font-semibold'
                : 'text-amber-900/75 hover:text-amber-950'
            }`}
            title="Zentrale Standard-Bibliothek (schreibgeschützt)"
          >
            <Globe className="w-3 h-3" />
            Std ({globalCount})
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('local')}
            className={`inline-flex items-center justify-center gap-1 py-1 rounded text-[11px] font-medium transition ${
              scopeFilter === 'local'
                ? 'bg-white text-amber-950 shadow-2xs font-semibold'
                : 'text-amber-900/75 hover:text-amber-950'
            }`}
            title="Deine lokalen eigenen Vorlagen"
          >
            <User className="w-3 h-3" />
            Eigene ({localCount})
          </button>
        </div>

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
      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {grouped.map(([category, items]) => {
          const isCollapsed = query.trim().length === 0 && Boolean(collapsedCategories[category]);
          return (
          <div key={category} className="space-y-1">
            <button
              type="button"
              onClick={() => toggleCategory(category)}
              className="w-full flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-950/80 hover:text-amber-950 hover:bg-amber-200/60 rounded px-1 py-0.5 transition cursor-pointer"
              title={isCollapsed ? `Kategorie „${category}“ aufklappen` : `Kategorie „${category}“ einklappen`}
            >
              <span className="inline-flex items-center gap-1 truncate">
                {isCollapsed ? (
                  <ChevronRight className="w-3 h-3 shrink-0" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">{category}</span>
              </span>
              <span className="text-[10px] font-mono font-semibold text-amber-900/70 bg-amber-200/70 px-1.5 rounded-full shrink-0">
                {items.length}
              </span>
            </button>
            {!isCollapsed && items.map((tpl) => {
              const isLocal = tpl.scope === 'local';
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
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {tpl.name}
                      </span>
                      {isLocal ? (
                        <span
                          className="shrink-0 text-[9px] font-semibold px-1 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300"
                          title="Lokale eigene Vorlage"
                        >
                          Eigen
                        </span>
                      ) : (
                        <Globe
                          className="w-3 h-3 shrink-0 text-slate-400"
                          aria-label="Globaler Standard (schreibgeschützt)"
                        />
                      )}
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
                        onEditTemplateAsShapes(tpl.id);
                      }}
                      className="p-1 rounded hover:bg-amber-100 text-slate-500 hover:text-amber-900"
                      title="Als bearbeitbare Einzelformen auf den Plan legen (zum Anpassen & neu Speichern)"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                    </button>
                    {isLocal && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (
                            confirm(
                              `Eigene Vorlage „${tpl.name}“ löschen? (Bereits platzierte Objekte im Projekt bleiben erhalten.)`,
                            )
                          ) {
                            deleteTemplateFromLibrary(tpl.id);
                          }
                        }}
                        className="p-1 rounded hover:bg-red-100 text-slate-400 hover:text-red-600"
                        title="Aus eigener Bibliothek löschen"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          );
        })}

        {grouped.length === 0 && (
          <div className="text-xs text-amber-800/60 text-center py-6">
            {scopeFilter === 'local' && localCount === 0
              ? 'Noch keine eigenen Vorlagen. Zeichne eine Form im Plan, wähle sie aus und klicke auf „In Bibliothek speichern“.'
              : 'Keine passenden Betriebsmittel gefunden.'}
          </div>
        )}
      </div>

      {/* Footer: Eigene Vorlagen Export/Import */}
      <div className="p-2 border-t border-amber-200/80 bg-amber-100/50 flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleExportLocalLibrary}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-amber-950 hover:bg-amber-200/70 border border-amber-300 bg-white/80"
          title="Eigene Vorlagen als .layouter-bib exportieren (zum Teilen oder Sichern)"
        >
          <Download className="w-3 h-3" />
          Eigene Export
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-amber-950 hover:bg-amber-200/70 border border-amber-300 bg-white/80"
          title="Vorlagen aus .layouter-bib in „Eigene“ importieren"
        >
          <Upload className="w-3 h-3" />
          Import
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".layouter-bib"
          className="hidden"
          onChange={handleImportLibrary}
        />
      </div>
    </PanelBox>
  );
};
