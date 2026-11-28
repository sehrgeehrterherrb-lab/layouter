import React, { useEffect, useMemo, useState } from 'react';
import { Stage, Layer as KonvaLayer, Rect, Ellipse, Line, Group, Circle } from 'react-konva';
import {
  X,
  Plus,
  Square,
  Circle as CircleIcon,
  Pentagon,
  Trash2,
  Copy,
  Save,
  Crosshair,
  FlipHorizontal2,
  FlipVertical2,
} from 'lucide-react';
import type { ShapeKind, ShapePart, ShapeRole } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import {
  centerPartsOnBody,
  getPartsBounds,
  getPolygonTransformedPoints,
  mirrorShapeParts,
} from '../utils/geometry';
import { formatSmartMm } from '../utils/units';

const CATEGORIES = ['Regale', 'Transportmittel', 'Tische', 'Bauelemente', 'Möbel', 'Allgemein'];

function makePartId(): string {
  return `part-${Math.random().toString(36).slice(2, 8)}`;
}

const DEFAULT_NEW_PART = (kind: ShapeKind, role: ShapeRole): ShapePart => {
  if (kind === 'polygon') {
    return {
      id: makePartId(),
      kind: 'polygon',
      role,
      x: 0,
      y: 0,
      width: 1400,
      height: 1000,
      // Standard L-/Trapez-Startform in mm (6 Eckpunkte für einfaches Verformen)
      points: [0, 0, 1400, 0, 1400, 600, 600, 600, 600, 1000, 0, 1000],
      rotation: 0,
      fill: role === 'clearance' ? '#38bdf8' : '#00A2E8',
      stroke: role === 'clearance' ? '#0284c7' : '#006699',
    };
  }
  return {
    id: makePartId(),
    kind,
    role,
    x: 0,
    y: role === 'clearance' ? 800 : 0,
    width: 1200,
    height: role === 'clearance' ? 900 : 800,
    rotation: 0,
    fill: role === 'clearance' ? '#38bdf8' : '#cbd5e1',
    stroke: role === 'clearance' ? '#0284c7' : '#334155',
  };
};

export const EquipmentEditorModal: React.FC = () => {
  const editorModal = useLayoutStore((s) => s.editorModal);
  const closeEquipmentEditor = useLayoutStore((s) => s.closeEquipmentEditor);
  const addTemplateToLibrary = useLayoutStore((s) => s.addTemplateToLibrary);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Regale');
  const [parts, setParts] = useState<ShapePart[]>([]);
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>([]);

  useEffect(() => {
    if (!editorModal.open) return;
    if (editorModal.baseTemplate) {
      setName(`${editorModal.baseTemplate.name} (Kopie)`);
      setCategory(editorModal.baseTemplate.category);
      const cloned = editorModal.baseTemplate.parts.map((p) => ({
        ...p,
        id: makePartId(),
        points: p.points ? [...p.points] : undefined,
      }));
      setParts(cloned);
      setSelectedPartIds(cloned[0] ? [cloned[0].id] : []);
    } else {
      const initial = DEFAULT_NEW_PART('rect', 'body');
      setName('Neues Betriebsmittel');
      setCategory('Regale');
      setParts([initial]);
      setSelectedPartIds([initial.id]);
    }
  }, [editorModal.open, editorModal.baseTemplate]);

  const selectedSet = useMemo(() => new Set(selectedPartIds), [selectedPartIds]);
  const primarySelectedId = selectedPartIds[selectedPartIds.length - 1] ?? null;

  const selectedPart = useMemo(
    () => parts.find((p) => p.id === primarySelectedId) ?? null,
    [parts, primarySelectedId],
  );

  const selectPart = (id: string, multiToggle = false) => {
    if (!multiToggle) {
      setSelectedPartIds([id]);
      return;
    }
    setSelectedPartIds((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((pid) => pid !== id);
        return next.length > 0 ? next : [id];
      }
      return [...prev, id];
    });
  };

  const mirrorSelectedParts = (axis: 'x' | 'y') => {
    if (selectedPartIds.length === 0) return;
    const setIds = new Set(selectedPartIds);
    setParts((prev) => mirrorShapeParts(prev, setIds, axis));
  };

  const preview = useMemo(() => {
    const PREVIEW_W = 460;
    const PREVIEW_H = 360;
    const centered = centerPartsOnBody(parts);
    const bounds = getPartsBounds(centered);
    const padMm = 400;
    const contentW = Math.max(bounds.width + padMm * 2, 1600);
    const contentH = Math.max(bounds.height + padMm * 2, 1600);
    const scale = Math.min((PREVIEW_W - 40) / contentW, (PREVIEW_H - 40) / contentH);
    const originX = PREVIEW_W / 2 - bounds.centerX * scale;
    const originY = PREVIEW_H / 2 - bounds.centerY * scale;

    const bodyParts = parts.filter((p) => p.role === 'body');
    const rawBodyBounds = getPartsBounds(bodyParts.length > 0 ? bodyParts : parts);

    return {
      width: PREVIEW_W,
      height: PREVIEW_H,
      scale,
      originX,
      originY,
      centered,
      rawBodyCenterX: rawBodyBounds.centerX,
      rawBodyCenterY: rawBodyBounds.centerY,
      totalBounds: bounds,
    };
  }, [parts]);

  if (!editorModal.open) return null;

  const addPart = (kind: ShapeKind, role: ShapeRole) => {
    const next = DEFAULT_NEW_PART(kind, role);
    setParts((prev) => [...prev, next]);
    setSelectedPartIds([next.id]);
  };

  const updatePart = (id: string, patch: Partial<ShapePart>) => {
    setParts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const updatePolygonVertex = (partId: string, vertexIndex: number, newXMm: number, newYMm: number) => {
    setParts((prev) =>
      prev.map((p) => {
        if (p.id !== partId || !p.points) return p;
        const nextPts = [...p.points];
        nextPts[vertexIndex * 2] = Math.round(newXMm);
        nextPts[vertexIndex * 2 + 1] = Math.round(newYMm);
        return { ...p, points: nextPts };
      }),
    );
  };

  const addPolygonVertex = (partId: string) => {
    setParts((prev) =>
      prev.map((p) => {
        if (p.id !== partId || !p.points || p.points.length < 6) return p;
        const pts = p.points;
        const n = pts.length / 2;
        // Neuen Punkt auf der Mitte der längsten Kante einfügen
        let bestEdge = 0;
        let bestLen = -1;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const d = Math.hypot(pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]);
          if (d > bestLen) {
            bestLen = d;
            bestEdge = i;
          }
        }
        const j = (bestEdge + 1) % n;
        const mx = Math.round((pts[bestEdge * 2] + pts[j * 2]) / 2);
        const my = Math.round((pts[bestEdge * 2 + 1] + pts[j * 2 + 1]) / 2);
        const nextPts = [
          ...pts.slice(0, (bestEdge + 1) * 2),
          mx,
          my,
          ...pts.slice((bestEdge + 1) * 2),
        ];
        return { ...p, points: nextPts };
      }),
    );
  };

  const removePolygonVertex = (partId: string, vertexIndex: number) => {
    setParts((prev) =>
      prev.map((p) => {
        if (p.id !== partId || !p.points || p.points.length <= 6) return p; // Mindestens 3 Eckpunkte
        const nextPts = [
          ...p.points.slice(0, vertexIndex * 2),
          ...p.points.slice((vertexIndex + 1) * 2),
        ];
        return { ...p, points: nextPts };
      }),
    );
  };

  const duplicateSelectedPart = () => {
    if (!selectedPart) return;
    const copy: ShapePart = {
      ...selectedPart,
      id: makePartId(),
      x: selectedPart.x + 200,
      y: selectedPart.y + 200,
      points: selectedPart.points ? [...selectedPart.points] : undefined,
    };
    setParts((prev) => [...prev, copy]);
    setSelectedPartIds([copy.id]);
  };

  const deleteSelectedPart = () => {
    if (!selectedPart || parts.length <= 1) return;
    const remaining = parts.filter((p) => p.id !== selectedPart.id);
    setParts(remaining);
    setSelectedPartIds(remaining[0] ? [remaining[0].id] : []);
  };

  const hasBody = parts.some((p) => p.role === 'body');

  const handleSave = () => {
    if (!name.trim() || parts.length === 0) return;
    addTemplateToLibrary({
      name: name.trim(),
      category,
      parts,
    });
    closeEquipmentEditor();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-4xl rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-50 border-b border-slate-200">
          <div>
            <h2 className="font-semibold text-slate-800 text-base">
              {editorModal.baseTemplate
                ? 'Betriebsmittel als Vorlage kopieren'
                : 'Neues Betriebsmittel erstellen'}
            </h2>
            <p className="text-xs text-slate-500">
              Rechtecke, Kreise &amp; freie Polygone in cm zusammensetzen. Der Drehpunkt liegt automatisch in der Mitte des Bodys.
            </p>
          </div>
          <button
            type="button"
            onClick={closeEquipmentEditor}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-[1fr_330px] divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Links: Name + Konva Live-Vorschau */}
          <div className="p-5 flex flex-col gap-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_170px] gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Bezeichnung
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="z. B. Sonder-Verteiltisch"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Kategorie
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white focus:border-blue-500 focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Teilform-Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500 mr-0.5">Body:</span>
              <button
                type="button"
                onClick={() => addPart('rect', 'body')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300"
              >
                <Square className="w-3.5 h-3.5" />
                Rechteck
              </button>
              <button
                type="button"
                onClick={() => addPart('circle', 'body')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300"
              >
                <CircleIcon className="w-3.5 h-3.5" />
                Kreis
              </button>
              <button
                type="button"
                onClick={() => addPart('polygon', 'body')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-300"
              >
                <Pentagon className="w-3.5 h-3.5" />
                Polygon
              </button>

              <span className="text-xs font-medium text-slate-400 mx-1">|</span>
              <span className="text-xs font-medium text-slate-500 mr-0.5">Arbeitsbereich:</span>
              <button
                type="button"
                onClick={() => addPart('rect', 'clearance')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300 border-dashed"
              >
                <Plus className="w-3 h-3" />
                Rechteck
              </button>
              <button
                type="button"
                onClick={() => addPart('polygon', 'clearance')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300 border-dashed"
              >
                <Plus className="w-3 h-3" />
                Polygon
              </button>
            </div>

            {/* Live Konva Vorschau */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-2 relative">
              <Stage width={preview.width} height={preview.height}>
                <KonvaLayer>
                  {/* Achsenkreuz durch Body-Mitte (0, 0) */}
                  <Line
                    points={[0, preview.originY, preview.width, preview.originY]}
                    stroke="#cbd5e1"
                    strokeWidth={1}
                    dash={[4, 4]}
                  />
                  <Line
                    points={[preview.originX, 0, preview.originX, preview.height]}
                    stroke="#cbd5e1"
                    strokeWidth={1}
                    dash={[4, 4]}
                  />

                  {[...preview.centered]
                    .sort((a, b) => (a.role === 'clearance' && b.role === 'body' ? -1 : 1))
                    .map((cPart) => {
                      const isSel = selectedSet.has(cPart.id);
                      const isPrimary = cPart.id === primarySelectedId && selectedPartIds.length === 1;
                      const isClearance = cPart.role === 'clearance';

                      if (cPart.kind === 'polygon' && cPart.points && cPart.points.length >= 6) {
                        const tPts = getPolygonTransformedPoints(cPart);
                        const screenPts: number[] = [];
                        for (let i = 0; i < tPts.length; i += 2) {
                          screenPts.push(
                            preview.originX + tPts[i] * preview.scale,
                            preview.originY + tPts[i + 1] * preview.scale,
                          );
                        }
                        const rawPart = parts.find((p) => p.id === cPart.id);

                        return (
                          <Group key={cPart.id}>
                            <Line
                              points={screenPts}
                              closed
                              fill={cPart.fill}
                              opacity={isClearance ? 0.25 : 0.94}
                              stroke={isSel ? '#2563eb' : cPart.stroke}
                              strokeWidth={isSel ? 2.5 : 1.5}
                              dash={isClearance ? [6, 4] : undefined}
                              onClick={(e) => selectPart(cPart.id, e.evt.shiftKey || e.evt.ctrlKey)}
                              onTap={() => selectPart(cPart.id, false)}
                            />

                            {/* Ziehbarer Eckpunkt-Griff pro Vertex (wenn einzelnes Polygon ausgewählt & unrotiert) */}
                            {isPrimary &&
                              rawPart &&
                              rawPart.points &&
                              rawPart.rotation === 0 &&
                              Array.from({ length: rawPart.points.length / 2 }).map((_, vIdx) => {
                                const vx = screenPts[vIdx * 2];
                                const vy = screenPts[vIdx * 2 + 1];
                                return (
                                  <Circle
                                    key={vIdx}
                                    x={vx}
                                    y={vy}
                                    radius={5.5}
                                    fill="#ffffff"
                                    stroke="#2563eb"
                                    strokeWidth={2}
                                    draggable
                                    onDragMove={(e) => {
                                      const mmX =
                                        (e.target.x() - preview.originX) / preview.scale +
                                        preview.rawBodyCenterX -
                                        rawPart.x;
                                      const mmY =
                                        (e.target.y() - preview.originY) / preview.scale +
                                        preview.rawBodyCenterY -
                                        rawPart.y;
                                      const snapX = Math.round(mmX / 50) * 50;
                                      const snapY = Math.round(mmY / 50) * 50;
                                      updatePolygonVertex(rawPart.id, vIdx, snapX, snapY);
                                    }}
                                  />
                                );
                              })}
                          </Group>
                        );
                      }

                      const cx = preview.originX + (cPart.x + cPart.width / 2) * preview.scale;
                      const cy = preview.originY + (cPart.y + cPart.height / 2) * preview.scale;
                      const wPx = Math.max(4, cPart.width * preview.scale);
                      const hPx = Math.max(4, cPart.height * preview.scale);

                      return (
                        <Group
                          key={cPart.id}
                          x={cx}
                          y={cy}
                          rotation={cPart.rotation}
                          draggable
                          onClick={(e) => selectPart(cPart.id, e.evt.shiftKey || e.evt.ctrlKey)}
                          onTap={() => selectPart(cPart.id, false)}
                          onDragStart={() => {
                            if (!selectedSet.has(cPart.id)) selectPart(cPart.id, false);
                          }}
                          onDragEnd={(e) => {
                            const newCxMm = (e.target.x() - preview.originX) / preview.scale;
                            const newCyMm = (e.target.y() - preview.originY) / preview.scale;
                            const snappedX =
                              Math.round((newCxMm - cPart.width / 2 + preview.rawBodyCenterX) / 50) *
                              50;
                            const snappedY =
                              Math.round((newCyMm - cPart.height / 2 + preview.rawBodyCenterY) / 50) *
                              50;
                            updatePart(cPart.id, { x: snappedX, y: snappedY });
                          }}
                        >
                          {cPart.kind === 'circle' ? (
                            <Ellipse
                              x={0}
                              y={0}
                              radiusX={wPx / 2}
                              radiusY={hPx / 2}
                              fill={cPart.fill}
                              opacity={isClearance ? 0.25 : 0.95}
                              stroke={isSel ? '#2563eb' : cPart.stroke}
                              strokeWidth={isSel ? 2.5 : 1.5}
                              dash={isClearance ? [6, 4] : undefined}
                            />
                          ) : (
                            <Rect
                              x={-wPx / 2}
                              y={-hPx / 2}
                              width={wPx}
                              height={hPx}
                              fill={cPart.fill}
                              opacity={isClearance ? 0.25 : 0.95}
                              stroke={isSel ? '#2563eb' : cPart.stroke}
                              strokeWidth={isSel ? 2.5 : 1.5}
                              dash={isClearance ? [6, 4] : undefined}
                            />
                          )}
                        </Group>
                      );
                    })}

                  {/* Drehpunkt-Markierung */}
                  <Circle
                    x={preview.originX}
                    y={preview.originY}
                    radius={4}
                    fill="#ef4444"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    listening={false}
                  />
                </KonvaLayer>
              </Stage>

              <div className="w-full flex items-center justify-between px-2 pt-1 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Crosshair className="w-3.5 h-3.5 text-red-500" />
                  Rot = Drehpunkt · Blaue Punkte (Polygon) direkt ziehbar
                </span>
                <span>
                  Gesamt: {formatSmartMm(preview.totalBounds.width)} ×{' '}
                  {formatSmartMm(preview.totalBounds.height)}
                </span>
              </div>
            </div>

            {!hasBody && (
              <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Hinweis: Ein Betriebsmittel sollte mindestens eine physische Teilform (Body) enthalten.
              </div>
            )}
          </div>

          {/* Rechts: Teilformen-Liste & Eigenschaften */}
          <div className="p-4 flex flex-col gap-3.5 bg-slate-50/50 overflow-y-auto">
            <div>
              <div className="flex items-center justify-between gap-1 mb-2">
                <span className="text-xs font-semibold tracking-wide text-slate-600">
                  Teilformen ({selectedPartIds.length}/{parts.length})
                </span>
                <div className="flex items-center gap-1">
                  {parts.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPartIds(
                          selectedPartIds.length === parts.length
                            ? [parts[0].id]
                            : parts.map((p) => p.id),
                        )
                      }
                      className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-white hover:bg-slate-100 border border-slate-300 text-slate-700"
                      title="Alle Teilformen auswählen (oder Shift+Klick / Haken für Mehrfachauswahl)"
                    >
                      {selectedPartIds.length === parts.length ? '1 wählen' : 'Alle'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={selectedPartIds.length === 0}
                    onClick={() => mirrorSelectedParts('x')}
                    className="p-1 rounded bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 disabled:opacity-35"
                    title="Ausgewählte Teilformen horizontal spiegeln (links ↔ rechts)"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={selectedPartIds.length === 0}
                    onClick={() => mirrorSelectedParts('y')}
                    className="p-1 rounded bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 disabled:opacity-35"
                    title="Ausgewählte Teilformen vertikal spiegeln (oben ↕ unten)"
                  >
                    <FlipVertical2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {parts.map((p, idx) => {
                  const isSel = selectedSet.has(p.id);
                  return (
                    <div
                      key={p.id}
                      onClick={(e) => selectPart(p.id, e.shiftKey || e.ctrlKey)}
                      className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs text-left border transition cursor-pointer ${
                        isSel
                          ? 'bg-blue-50 border-blue-400 text-blue-900 font-medium'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <input
                          type="checkbox"
                          checked={isSel}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => selectPart(p.id, true)}
                          className="accent-blue-600 rounded shrink-0"
                          title="Zur Mehrfachauswahl hinzufügen / entfernen"
                        />
                        <span
                          className="w-3 h-3 rounded-sm border shrink-0"
                          style={{
                            backgroundColor: p.fill,
                            borderColor: p.stroke,
                            opacity: p.role === 'clearance' ? 0.5 : 1,
                          }}
                        />
                        <span className="truncate">
                          #{idx + 1}{' '}
                          {p.kind === 'circle'
                            ? 'Kreis'
                            : p.kind === 'polygon'
                              ? `Polygon (${(p.points?.length ?? 0) / 2} Pkt)`
                              : 'Rechteck'}
                        </span>
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                          p.role === 'clearance'
                            ? 'bg-sky-100 text-sky-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {p.role === 'clearance' ? 'Arbeitsbereich' : 'Body'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {selectedPart && (
              <div className="space-y-3 border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Eigenschaften (cm)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={duplicateSelectedPart}
                      className="p-1 rounded hover:bg-slate-200 text-slate-600"
                      title="Teilform duplizieren"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={deleteSelectedPart}
                      disabled={parts.length <= 1}
                      className="p-1 rounded hover:bg-red-100 text-red-600 disabled:opacity-30"
                      title="Teilform löschen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Rolle */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updatePart(selectedPart.id, { role: 'body' })}
                    className={`py-1.5 text-xs rounded-md border font-medium ${
                      selectedPart.role === 'body'
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Physisch (Body)
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePart(selectedPart.id, { role: 'clearance' })}
                    className={`py-1.5 text-xs rounded-md border font-medium ${
                      selectedPart.role === 'clearance'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Arbeitsbereich
                  </button>
                </div>

                {/* Geometrie je nach Typ: Polygon-Punkte ODER Breite/Höhe/X/Y */}
                {selectedPart.kind === 'polygon' && selectedPart.points ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-600">
                        Eckpunkte (X / Y in cm)
                      </span>
                      <button
                        type="button"
                        onClick={() => addPolygonVertex(selectedPart.id)}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[11px] font-medium bg-indigo-600 hover:bg-indigo-700 text-white"
                      >
                        <Plus className="w-3 h-3" />
                        Punkt
                      </button>
                    </div>
                    <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                      {Array.from({ length: selectedPart.points.length / 2 }).map((_, vIdx) => {
                        const vxCm = Math.round(selectedPart.points![vIdx * 2] / 10);
                        const vyCm = Math.round(selectedPart.points![vIdx * 2 + 1] / 10);
                        return (
                          <div key={vIdx} className="flex items-center gap-1 text-xs">
                            <span className="w-5 text-[10px] font-mono text-slate-400">
                              P{vIdx + 1}
                            </span>
                            <input
                              type="number"
                              step={5}
                              value={vxCm}
                              onChange={(e) =>
                                updatePolygonVertex(
                                  selectedPart.id,
                                  vIdx,
                                  Number(e.target.value) * 10,
                                  selectedPart.points![vIdx * 2 + 1],
                                )
                              }
                              className="flex-1 min-w-0 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs"
                              title="X (cm)"
                            />
                            <input
                              type="number"
                              step={5}
                              value={vyCm}
                              onChange={(e) =>
                                updatePolygonVertex(
                                  selectedPart.id,
                                  vIdx,
                                  selectedPart.points![vIdx * 2],
                                  Number(e.target.value) * 10,
                                )
                              }
                              className="flex-1 min-w-0 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs"
                              title="Y (cm)"
                            />
                            <button
                              type="button"
                              disabled={selectedPart.points!.length <= 6}
                              onClick={() => removePolygonVertex(selectedPart.id, vIdx)}
                              className="p-0.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-25"
                              title="Eckpunkt entfernen"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Breite (cm)</label>
                        <input
                          type="number"
                          min={1}
                          step={5}
                          value={Math.round(selectedPart.width / 10)}
                          onChange={(e) =>
                            updatePart(selectedPart.id, {
                              width: Math.max(10, Number(e.target.value) * 10),
                            })
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tiefe/Höhe (cm)</label>
                        <input
                          type="number"
                          min={1}
                          step={5}
                          value={Math.round(selectedPart.height / 10)}
                          onChange={(e) =>
                            updatePart(selectedPart.id, {
                              height: Math.max(10, Number(e.target.value) * 10),
                            })
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">X-Position (cm)</label>
                        <input
                          type="number"
                          step={5}
                          value={Math.round(selectedPart.x / 10)}
                          onChange={(e) =>
                            updatePart(selectedPart.id, { x: Number(e.target.value) * 10 })
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Y-Position (cm)</label>
                        <input
                          type="number"
                          step={5}
                          value={Math.round(selectedPart.y / 10)}
                          onChange={(e) =>
                            updatePart(selectedPart.id, { y: Number(e.target.value) * 10 })
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-mono"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Drehung (°)</label>
                  <input
                    type="number"
                    step={15}
                    value={selectedPart.rotation}
                    onChange={(e) =>
                      updatePart(selectedPart.id, { rotation: Number(e.target.value) || 0 })
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-mono"
                  />
                </div>

                {/* Farben */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Füllfarbe</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={selectedPart.fill}
                        onChange={(e) => updatePart(selectedPart.id, { fill: e.target.value })}
                        className="w-8 h-8 rounded border border-slate-300 cursor-pointer"
                      />
                      <span className="text-xs font-mono text-slate-500">
                        {selectedPart.fill}
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Rahmenfarbe</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={selectedPart.stroke}
                        onChange={(e) => updatePart(selectedPart.id, { stroke: e.target.value })}
                        className="w-8 h-8 rounded border border-slate-300 cursor-pointer"
                      />
                      <span className="text-xs font-mono text-slate-500">
                        {selectedPart.stroke}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 bg-slate-50 border-t border-slate-200">
          <span className="text-xs text-slate-500">
            Eigene Vorlagen landen lokal in „Eigene“ – bestehende Projekte bleiben unberührt.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={closeEquipmentEditor}
              className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-200/70"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!name.trim() || parts.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40"
            >
              <Save className="w-4 h-4" />
              In „Eigene“ speichern
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
