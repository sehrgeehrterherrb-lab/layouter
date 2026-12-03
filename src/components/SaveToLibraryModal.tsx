import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { PackagePlus, X, Save } from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';
import {
  centerPartsOnBody,
  convertFreeShapeToShapePart,
  convertPlacedItemToWorldShapeParts,
  getPartsBounds,
  getPolygonTransformedPoints,
} from '../utils/geometry';
import { formatSmartMm } from '../utils/units';

const DEFAULT_CATEGORIES = [
  'Tische',
  'Regale',
  'Transportmittel',
  'Bauelemente',
  'Fahrzeuge',
  'Möbel',
  'Allgemein',
];

export const SaveToLibraryModal: React.FC = () => {
  const isOpen = useLayoutStore((s) => s.saveLibraryModalOpen);
  const project = useLayoutStore((s) => s.project);
  const library = useLayoutStore((s) => s.library);
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const selectedPolygonIds = useLayoutStore((s) => s.selectedPolygonIds);
  const resolveTemplate = useLayoutStore((s) => s.resolveTemplate);
  const closeSaveLibraryModal = useLayoutStore((s) => s.closeSaveLibraryModal);
  const saveSelectionToLibrary = useLayoutStore((s) => s.saveSelectionToLibrary);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Tische');
  const [replaceOnCanvas, setReplaceOnCanvas] = useState(true);

  const categories = useMemo(() => {
    const set = new Set(DEFAULT_CATEGORIES);
    for (const t of library) {
      if (t.category?.trim()) set.add(t.category.trim());
    }
    return Array.from(set);
  }, [library]);

  const previewParts = useMemo(() => {
    if (!isOpen) return [];
    const selPolys = (project.polygons ?? []).filter((p) => selectedPolygonIds.includes(p.id));
    const selItems = project.items.filter((i) => selectedItemIds.includes(i.id));
    const raw = [
      ...selItems.flatMap((it) => {
        const tpl = resolveTemplate(it.templateId);
        return tpl ? convertPlacedItemToWorldShapeParts(tpl, it) : [];
      }),
      ...selPolys.map((p) => convertFreeShapeToShapePart(p)),
    ];
    return centerPartsOnBody(raw);
  }, [isOpen, project.items, project.polygons, resolveTemplate, selectedItemIds, selectedPolygonIds]);

  useEffect(() => {
    if (!isOpen) return;
    const firstPoly = (project.polygons ?? []).find((p) => selectedPolygonIds.includes(p.id));
    setName(firstPoly?.label?.trim() || 'Eigenes Betriebsmittel');
    setReplaceOnCanvas(true);
  }, [isOpen, project.polygons, selectedPolygonIds]);

  if (!isOpen) return null;

  const hasBody = previewParts.some((p) => p.role === 'body');
  const bodyParts = previewParts.filter((p) => p.role === 'body');
  const bodyBounds = getPartsBounds(bodyParts.length > 0 ? bodyParts : previewParts);
  const allBounds = getPartsBounds(previewParts);
  const pad = Math.max(allBounds.width, allBounds.height) * 0.14 + 80;
  const vbX = allBounds.minX - pad;
  const vbY = allBounds.minY - pad;
  const vbW = Math.max(allBounds.width + pad * 2, 300);
  const vbH = Math.max(allBounds.height + pad * 2, 300);

  const sortedPreview = [...previewParts].sort((a, b) =>
    a.role === 'clearance' && b.role === 'body' ? -1 : 1,
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCategory = category.trim();
    if (!name.trim() || !trimmedCategory || previewParts.length === 0) return;
    saveSelectionToLibrary(name.trim(), trimmedCategory, replaceOnCanvas);
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl bg-white shadow-2xl border-2 border-slate-300 overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between px-4 py-3 bg-slate-800 text-white">
          <div className="flex items-center gap-2">
            <PackagePlus className="w-4 h-4 text-amber-300" />
            <h2 className="font-semibold text-sm">In Bibliothek („Eigene“) speichern</h2>
          </div>
          <button
            type="button"
            onClick={closeSaveLibraryModal}
            className="p-1 rounded hover:bg-slate-700 text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {/* Kompakte Vorschau */}
          <div className="flex items-center gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <svg
              viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
              className="w-16 h-16 shrink-0 rounded bg-white border border-slate-300 p-1"
            >
              {sortedPreview.map((p) => {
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
                      fillOpacity={isClear ? 0.25 : 0.92}
                      stroke={p.stroke}
                      strokeWidth={Math.max(vbW, vbH) * 0.022}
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
                      fillOpacity={isClear ? 0.25 : 0.92}
                      stroke={p.stroke}
                      strokeWidth={Math.max(vbW, vbH) * 0.022}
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
                    fillOpacity={isClear ? 0.25 : 0.92}
                    stroke={p.stroke}
                    strokeWidth={Math.max(vbW, vbH) * 0.022}
                    strokeDasharray={isClear ? `${vbW * 0.06} ${vbW * 0.04}` : undefined}
                    transform={transform}
                  />
                );
              })}
            </svg>
            <div className="min-w-0 text-xs space-y-0.5">
              <div className="font-semibold text-slate-800">
                {previewParts.length} {previewParts.length === 1 ? 'Teilform' : 'Teilformen'}
              </div>
              <div className="font-mono text-slate-600">
                Maße: {formatSmartMm(bodyBounds.width)} × {formatSmartMm(bodyBounds.height)}
              </div>
              <div className="text-[11px] text-slate-500">
                {previewParts.filter((p) => p.role === 'clearance').length > 0
                  ? 'Inkl. Arbeitsbereich (ein-/ausblendbar)'
                  : 'Physischer Körper (Body)'}
              </div>
            </div>
          </div>

          {!hasBody && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
              Hinweis: Die Auswahl enthält nur Arbeitsbereiche (kein physischer Körper).
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Bezeichnung
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Packtisch 180×90"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Kategorie <span className="text-[11px] font-normal text-slate-500">(auswählen oder neu eintippen)</span>
            </label>
            <input
              type="text"
              list="layouter-library-categories"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Bestehende wählen oder neue Kategorie eintippen…"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
            <datalist id="layouter-library-categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <div className="flex flex-wrap gap-1 mt-1.5">
              {categories.map((c) => {
                const isSelected = category.trim().toLowerCase() === c.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={`px-2 py-0.5 rounded-full text-[11px] border transition cursor-pointer ${
                      isSelected
                        ? 'bg-amber-600 text-white border-amber-700 font-semibold'
                        : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-amber-50 hover:border-amber-400'
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={replaceOnCanvas}
              onChange={(e) => setReplaceOnCanvas(e.target.checked)}
              className="accent-amber-700 rounded"
            />
            <span>Auswahl auf dem Plan direkt durch das neue Objekt ersetzen</span>
          </label>
        </div>

        <div className="px-4 py-3 bg-slate-100 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={closeSaveLibraryModal}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200"
          >
            Abbrechen
          </button>
          <button
            type="submit"
            disabled={!name.trim() || !category.trim() || previewParts.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white shadow-xs disabled:opacity-40"
          >
            <Save className="w-3.5 h-3.5" />
            In Bibliothek speichern
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
};
