import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Stage, Layer as KonvaLayer, Rect, Ellipse, Group, Text } from 'react-konva';
import {
  X,
  Square,
  Circle as CircleIcon,
  ArrowRight,
  ArrowDown,
  Copy,
  Trash2,
  Check,
  LayoutTemplate,
} from 'lucide-react';
import type { FloorPlanShape } from '../types/layout';
import { formatLengthMm } from '../utils/units';

interface FloorPlanBuilderModalProps {
  open: boolean;
  initialShapes: FloorPlanShape[];
  onClose: () => void;
  onSave: (shapes: FloorPlanShape[]) => void;
}

function makeRoomId(): string {
  return `room-${Math.random().toString(36).slice(2, 8)}`;
}

const DEFAULT_ROOM = (): FloorPlanShape => ({
  id: makeRoomId(),
  kind: 'rect',
  label: 'Halle 1',
  x: 0,
  y: 0,
  width: 20000,
  height: 12000,
  wallThicknessMm: 250,
  fill: '#ffffff',
  stroke: '#1e293b',
});

export const FloorPlanBuilderModal: React.FC<FloorPlanBuilderModalProps> = ({
  open,
  initialShapes,
  onClose,
  onSave,
}) => {
  const [shapes, setShapes] = useState<FloorPlanShape[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialShapes.length > 0) {
      const cloned = initialShapes.map((s) => ({ ...s }));
      setShapes(cloned);
      setSelectedId(cloned[0].id);
    } else {
      const first = DEFAULT_ROOM();
      setShapes([first]);
      setSelectedId(first.id);
    }
  }, [initialShapes, open]);

  const selected = useMemo(
    () => shapes.find((s) => s.id === selectedId) ?? null,
    [selectedId, shapes],
  );

  const preview = useMemo(() => {
    const W = 500;
    const H = 360;
    if (shapes.length === 0) {
      return { width: W, height: H, scale: 0.015, originX: 60, originY: 60, totalSqm: 0 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let totalSqm = 0;

    for (const s of shapes) {
      minX = Math.min(minX, s.x);
      minY = Math.min(minY, s.y);
      maxX = Math.max(maxX, s.x + s.width);
      maxY = Math.max(maxY, s.y + s.height);
      const areaMm2 =
        s.kind === 'circle'
          ? Math.PI * (s.width / 2) * (s.height / 2)
          : s.width * s.height;
      totalSqm += areaMm2 / 1_000_000;
    }

    const spanW = Math.max(maxX - minX + 4000, 10000);
    const spanH = Math.max(maxY - minY + 4000, 10000);
    const scale = Math.min((W - 48) / spanW, (H - 48) / spanH);
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    return {
      width: W,
      height: H,
      scale,
      originX: W / 2 - centerX * scale,
      originY: H / 2 - centerY * scale,
      totalSqm,
    };
  }, [shapes]);

  if (!open) return null;

  const updateShape = (id: string, patch: Partial<FloorPlanShape>) => {
    setShapes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const addRoom = (kind: 'rect' | 'circle', attach?: 'right' | 'bottom') => {
    const base = selected ?? shapes[shapes.length - 1];
    let x = 0;
    let y = 0;
    const width = kind === 'circle' ? 8000 : 10000;
    const height = kind === 'circle' ? 8000 : 8000;

    if (base && attach === 'right') {
      x = base.x + base.width;
      y = base.y;
    } else if (base && attach === 'bottom') {
      x = base.x;
      y = base.y + base.height;
    } else if (base) {
      x = base.x + 2000;
      y = base.y + 2000;
    }

    const next: FloorPlanShape = {
      id: makeRoomId(),
      kind,
      label: `Raum ${shapes.length + 1}`,
      x: Math.round(x),
      y: Math.round(y),
      width,
      height,
      wallThicknessMm: 250,
      fill: '#ffffff',
      stroke: '#1e293b',
    };
    setShapes((prev) => [...prev, next]);
    setSelectedId(next.id);
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const copy: FloorPlanShape = {
      ...selected,
      id: makeRoomId(),
      label: selected.label ? `${selected.label} (Kopie)` : `Raum ${shapes.length + 1}`,
      x: selected.x + selected.width,
    };
    setShapes((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  };

  const deleteSelected = () => {
    if (!selected) return;
    const remaining = shapes.filter((s) => s.id !== selected.id);
    setShapes(remaining);
    setSelectedId(remaining[0]?.id ?? null);
  };

  const handleSave = () => {
    onSave(shapes);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-4xl rounded-xl bg-white shadow-2xl border-2 border-slate-300 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 bg-slate-800 text-white">
          <div className="flex items-center gap-2">
            <LayoutTemplate className="w-4 h-4 text-amber-300" />
            <div>
              <h2 className="font-semibold text-sm">
                Grundriss-Baukasten (Räume aus einfachen Formen zusammensetzen)
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-700 text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Inhalt */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-[1fr_300px] divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Links: Baukasten-Buttons + Live-Vorschau */}
          <div className="p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => addRoom('rect')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300"
              >
                <Square className="w-3.5 h-3.5" />
                + Rechteck-Raum
              </button>
              <button
                type="button"
                disabled={!selected}
                onClick={() => addRoom('rect', 'right')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-300 disabled:opacity-40"
                title="Reiht bündig rechts am ausgewählten Raum an"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                Anbau rechts
              </button>
              <button
                type="button"
                disabled={!selected}
                onClick={() => addRoom('rect', 'bottom')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-300 disabled:opacity-40"
                title="Reiht bündig unterhalb am ausgewählten Raum an"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                Anbau unten
              </button>
              <button
                type="button"
                onClick={() => addRoom('circle')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300"
              >
                <CircleIcon className="w-3.5 h-3.5" />
                + Kreis / Rondell
              </button>
            </div>

            <div className="rounded-lg border border-slate-300 bg-slate-100 flex flex-col items-center justify-center p-2">
              <Stage width={preview.width} height={preview.height}>
                <KonvaLayer>
                  {shapes.map((s) => {
                    const isSel = s.id === selectedId;
                    const sx = preview.originX + s.x * preview.scale;
                    const sy = preview.originY + s.y * preview.scale;
                    const sw = Math.max(8, s.width * preview.scale);
                    const sh = Math.max(8, s.height * preview.scale);
                    const wallPx = Math.max(2, s.wallThicknessMm * preview.scale);
                    const dimText = `${formatLengthMm(s.width, 'm')} × ${formatLengthMm(s.height, 'm')}`;

                    return (
                      <Group
                        key={s.id}
                        x={sx}
                        y={sy}
                        draggable
                        onClick={() => setSelectedId(s.id)}
                        onTap={() => setSelectedId(s.id)}
                        onDragStart={() => setSelectedId(s.id)}
                        onDragEnd={(e) => {
                          const rawX = (e.target.x() - preview.originX) / preview.scale;
                          const rawY = (e.target.y() - preview.originY) / preview.scale;
                          // 50-cm-Snap beim Anreihen
                          updateShape(s.id, {
                            x: Math.round(rawX / 500) * 500,
                            y: Math.round(rawY / 500) * 500,
                          });
                        }}
                      >
                        {s.kind === 'circle' ? (
                          <Ellipse
                            x={sw / 2}
                            y={sh / 2}
                            radiusX={sw / 2}
                            radiusY={sh / 2}
                            fill={s.fill}
                            stroke={isSel ? '#2563eb' : s.stroke}
                            strokeWidth={isSel ? Math.max(3, wallPx) : wallPx}
                          />
                        ) : (
                          <Rect
                            x={0}
                            y={0}
                            width={sw}
                            height={sh}
                            fill={s.fill}
                            stroke={isSel ? '#2563eb' : s.stroke}
                            strokeWidth={isSel ? Math.max(3, wallPx) : wallPx}
                          />
                        )}
                        <Text
                          x={0}
                          y={sh / 2 - 14}
                          width={sw}
                          align="center"
                          text={s.label || ''}
                          fontSize={12}
                          fontStyle="bold"
                          fill="#1e293b"
                          listening={false}
                        />
                        <Text
                          x={0}
                          y={sh / 2 + 2}
                          width={sw}
                          align="center"
                          text={dimText}
                          fontSize={10}
                          fontFamily="ui-monospace, monospace"
                          fill="#64748b"
                          listening={false}
                        />
                      </Group>
                    );
                  })}
                </KonvaLayer>
              </Stage>

              <div className="w-full flex items-center justify-between px-2 pt-1.5 text-[11px] text-slate-600">
                <span>Räume direkt mit der Maus verschieben (50-cm-Raster)</span>
                <span className="font-mono font-semibold text-slate-800">
                  Summe: {preview.totalSqm.toFixed(1).replace('.', ',')} m²
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Tipp: Säulen, Trennwände, Türen und Hallentore findest du nach dem Übernehmen direkt
              in der Bibliothek unter <strong>Bauelemente</strong>.
            </p>
          </div>

          {/* Rechts: Raum-Liste & Meter-Eingaben */}
          <div className="p-4 bg-slate-50 space-y-3.5 overflow-y-auto">
            <div>
              <div className="text-[11px] font-bold tracking-wide text-slate-500 mb-1.5">
                Räume / Teilflächen ({shapes.length})
              </div>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {shapes.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedId(s.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs border text-left ${
                      s.id === selectedId
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-950 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="truncate">{s.label || `Raum ${idx + 1}`}</span>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0">
                      {formatLengthMm(s.width, 'm')} × {formatLengthMm(s.height, 'm')}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {selected && (
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold tracking-wide text-slate-500">
                    Maße (Meter)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={duplicateSelected}
                      className="p-1 rounded hover:bg-slate-200 text-slate-600"
                      title="Raum duplizieren"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={deleteSelected}
                      className="p-1 rounded hover:bg-red-100 text-red-600"
                      title="Raum entfernen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Bezeichnung (optional)
                  </label>
                  <input
                    type="text"
                    value={selected.label ?? ''}
                    onChange={(e) => updateShape(selected.id, { label: e.target.value })}
                    placeholder="z. B. Haupthalle, Büro…"
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-0.5">Breite (m)</label>
                    <input
                      type="number"
                      min={1}
                      step={0.5}
                      value={Number((selected.width / 1000).toFixed(2))}
                      onChange={(e) =>
                        updateShape(selected.id, {
                          width: Math.max(500, Math.round(Number(e.target.value) * 1000)),
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-0.5">Länge (m)</label>
                    <input
                      type="number"
                      min={1}
                      step={0.5}
                      value={Number((selected.height / 1000).toFixed(2))}
                      onChange={(e) =>
                        updateShape(selected.id, {
                          height: Math.max(500, Math.round(Number(e.target.value) * 1000)),
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-0.5">X-Pos (m)</label>
                    <input
                      type="number"
                      step={0.5}
                      value={Number((selected.x / 1000).toFixed(2))}
                      onChange={(e) =>
                        updateShape(selected.id, {
                          x: Math.round(Number(e.target.value) * 1000),
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-0.5">Y-Pos (m)</label>
                    <input
                      type="number"
                      step={0.5}
                      value={Number((selected.y / 1000).toFixed(2))}
                      onChange={(e) =>
                        updateShape(selected.id, {
                          y: Math.round(Number(e.target.value) * 1000),
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-0.5">
                      Wandstärke (cm)
                    </label>
                    <select
                      value={selected.wallThicknessMm}
                      onChange={(e) =>
                        updateShape(selected.id, { wallThicknessMm: Number(e.target.value) })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs font-mono"
                    >
                      <option value={150}>15 cm</option>
                      <option value={250}>25 cm</option>
                      <option value={350}>35 cm</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-0.5">Bodenfarbe</label>
                    <input
                      type="color"
                      value={selected.fill}
                      onChange={(e) => updateShape(selected.id, { fill: e.target.value })}
                      className="w-full h-7 rounded border border-slate-300 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShapes([])}
            className="text-xs text-red-700 hover:underline"
          >
            Alle Räume entfernen
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
            >
              <Check className="w-4 h-4" />
              Grundriss übernehmen (1:1 maßstabsgetreu)
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
