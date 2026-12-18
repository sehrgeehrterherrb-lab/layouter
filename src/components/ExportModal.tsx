import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  FileText,
  Image as ImageIcon,
  Table2,
  Crop,
  Maximize,
  AlertTriangle,
  Printer,
  ChevronDown,
} from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';
import { showToast } from '../store/useToastStore';
import {
  exportBillOfMaterialsCsv,
  exportPlanToPdf,
  exportPlanToPng,
  loadImageAsync,
  loadPhotoImagesAsync,
  renderCompleteSheetToCanvas,
  type ExportLabelScale,
  type ExportOptions,
  type ExportStyle,
  type PaperFormat,
  type PaperOrientation,
  type ScaleMode,
  type SheetGeometry,
} from '../utils/planExport';
import { parseExportLabelPercentInput } from '../utils/exportTypography';
import { formatLengthMm } from '../utils/units';

const LABEL_SCALE_PRESETS: { percent: number; label: string }[] = [
  { percent: 0, label: 'Aus (0 %)' },
  { percent: 50, label: '50 %' },
  { percent: 75, label: '75 %' },
  { percent: 100, label: '100 % (Standard)' },
  { percent: 125, label: '125 %' },
  { percent: 150, label: '150 %' },
  { percent: 200, label: '200 %' },
];

const SCALE_OPTIONS: { value: ScaleMode; label: string }[] = [
  { value: 'fit', label: 'Automatisch einpassen' },
  { value: 50, label: '1 : 50 (Detail)' },
  { value: 100, label: '1 : 100 (Standard)' },
  { value: 150, label: '1 : 150' },
  { value: 200, label: '1 : 200 (Halle)' },
  { value: 250, label: '1 : 250' },
  { value: 500, label: '1 : 500 (Gelände)' },
];

export const ExportModal: React.FC = () => {
  const isOpen = useLayoutStore((s) => s.exportModalOpen);
  const project = useLayoutStore((s) => s.project);
  const exportCropRect = useLayoutStore((s) => s.exportCropRect);
  const showClearance = useLayoutStore((s) => s.showClearance);
  const resolveTemplate = useLayoutStore((s) => s.resolveTemplate);
  const closeExportModal = useLayoutStore((s) => s.closeExportModal);
  const startExportCropSelection = useLayoutStore((s) => s.startExportCropSelection);
  const setExportCropRect = useLayoutStore((s) => s.setExportCropRect);
  const setProjectMeta = useLayoutStore((s) => s.setProjectMeta);

  const [paperFormat, setPaperFormat] = useState<PaperFormat>('a4');
  const [orientation, setOrientation] = useState<PaperOrientation>('landscape');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('fit');
  const [exportStyle, setExportStyle] = useState<ExportStyle>('color');
  const [labelScalePercent, setLabelScalePercent] = useState<number>(100);
  const [labelInputDraft, setLabelInputDraft] = useState<string>('100');
  const [labelDropdownOpen, setLabelDropdownOpen] = useState<boolean>(false);
  const [cropMode, setCropMode] = useState<'all' | 'custom'>('all');

  const labelScale: ExportLabelScale = labelScalePercent / 100;
  const labelComboRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!labelDropdownOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (labelComboRef.current && !labelComboRef.current.contains(e.target as Node)) {
        setLabelDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [labelDropdownOpen]);

  const applyLabelPercent = (percent: number) => {
    setLabelScalePercent(percent);
    setLabelInputDraft(percent === 0 ? 'Aus' : String(percent));
    setLabelDropdownOpen(false);
  };

  const commitLabelInputDraft = () => {
    const parsed = parseExportLabelPercentInput(labelInputDraft);
    if (parsed !== null) {
      setLabelScalePercent(parsed);
      setLabelInputDraft(parsed === 0 ? 'Aus' : String(parsed));
    } else {
      setLabelInputDraft(labelScalePercent === 0 ? 'Aus' : String(labelScalePercent));
    }
  };

  const [includeFloorPlan, setIncludeFloorPlan] = useState(true);
  const [includeZones, setIncludeZones] = useState(true);
  const [includeClearance, setIncludeClearance] = useState(true);
  const [includeDimensions, setIncludeDimensions] = useState(true);
  const [includeGrid, setIncludeGrid] = useState(false);
  const [includeTitleBlock, setIncludeTitleBlock] = useState(true);
  const [includeLegend, setIncludeLegend] = useState(true);

  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [author, setAuthor] = useState('');
  const [planNote, setPlanNote] = useState('');

  const [floorPlanImg, setFloorPlanImg] = useState<HTMLImageElement | null>(null);
  const [photoImages, setPhotoImages] = useState<Map<string, HTMLImageElement>>(new Map());
  const [previewInfo, setPreviewInfo] = useState<{
    geometry: SheetGeometry;
    itemCount: number;
    zoneCount: number;
  } | null>(null);
  const [busy, setBusy] = useState<'pdf' | 'png' | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  // Beim Öffnen aktuelle Projekt-Defaults & Ausschnitt übernehmen
  useEffect(() => {
    if (!isOpen) return;
    setTitle(project.meta.name);
    setLocation(project.meta.location ?? '');
    setAuthor(project.meta.author ?? '');
    setIncludeClearance(showClearance);
    setCropMode(exportCropRect ? 'custom' : 'all');

    let cancelled = false;
    void loadImageAsync(project.floorPlan.imageDataUrl).then((img) => {
      if (!cancelled) setFloorPlanImg(img);
    });
    void loadPhotoImagesAsync(project).then((map) => {
      if (!cancelled) setPhotoImages(map);
    });
    return () => {
      cancelled = true;
    };
  }, [
    exportCropRect,
    isOpen,
    project,
    project.floorPlan.imageDataUrl,
    project.meta.author,
    project.meta.location,
    project.meta.name,
    showClearance,
  ]);

  const currentOptions: ExportOptions = {
    paperFormat,
    orientation,
    scaleMode,
    exportStyle,
    labelScale,
    cropMode: cropMode === 'custom' && exportCropRect ? 'custom' : 'all',
    cropRect: exportCropRect,
    includeFloorPlan,
    includeZones,
    includeClearance,
    includeDimensions,
    includeGrid,
    includeTitleBlock,
    includeLegend,
    title,
    location,
    author,
    planNote,
  };

  // Live-Vorschau des fertigen Druckbogens rendern
  useEffect(() => {
    if (!isOpen) return;
    const targetCanvas = previewCanvasRef.current;
    if (!targetCanvas) return;

    const previewW = orientation === 'landscape' ? 920 : 660;
    const { canvas, geometry, legend } = renderCompleteSheetToCanvas(
      project,
      resolveTemplate,
      floorPlanImg,
      currentOptions,
      previewW,
      photoImages,
    );

    targetCanvas.width = canvas.width;
    targetCanvas.height = canvas.height;
    const ctx = targetCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
      ctx.drawImage(canvas, 0, 0);
    }

    setPreviewInfo({
      geometry,
      itemCount: legend.totalItems,
      zoneCount: legend.zones.length,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    project,
    floorPlanImg,
    photoImages,
    paperFormat,
    orientation,
    scaleMode,
    exportStyle,
    labelScale,
    cropMode,
    exportCropRect,
    includeFloorPlan,
    includeZones,
    includeClearance,
    includeDimensions,
    includeGrid,
    includeTitleBlock,
    includeLegend,
    title,
    location,
    author,
    planNote,
  ]);

  if (!isOpen) return null;

  const persistMetaFields = () => {
    setProjectMeta({
      name: title.trim() || project.meta.name,
      location: location.trim() || undefined,
      author: author.trim() || undefined,
    });
  };

  const handleExportPdf = async () => {
    setBusy('pdf');
    persistMetaFields();
    try {
      await exportPlanToPdf(project, resolveTemplate, currentOptions);
      showToast('PDF-Stellplan erfolgreich erstellt', 'success', `${project.meta.name || 'Stellplan'}.pdf`);
    } catch {
      showToast('PDF-Export fehlgeschlagen', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleExportPng = async () => {
    setBusy('png');
    persistMetaFields();
    try {
      await exportPlanToPng(project, resolveTemplate, currentOptions);
      showToast('PNG-Bild erfolgreich gespeichert', 'success', `${project.meta.name || 'Stellplan'}.png`);
    } catch {
      showToast('PNG-Export fehlgeschlagen', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleExportCsv = () => {
    persistMetaFields();
    exportBillOfMaterialsCsv(project, resolveTemplate, currentOptions);
    showToast('Stückliste (CSV) erfolgreich gespeichert', 'success', `${project.meta.name || 'Stellplan'}-stueckliste.csv`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-6xl rounded-xl bg-white shadow-2xl border-2 border-slate-300 overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 bg-slate-800 text-white border-b border-slate-700">
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-amber-300" />
            <h2 className="font-semibold text-sm tracking-wide">
              Stellplan exportieren &amp; drucken (PDF · PNG · CSV-Stückliste)
            </h2>
          </div>
          <button
            type="button"
            onClick={closeExportModal}
            className="p-1 rounded hover:bg-slate-700 text-slate-300 hover:text-white"
            title="Schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Inhalt: Links Live-Druckbogen, Rechts Optionen */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_340px] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
          {/* Links: Live-Vorschau */}
          <div className="bg-slate-200/90 p-5 flex flex-col items-center justify-center min-h-0 overflow-auto gap-3">
            <div className="flex-1 min-h-0 w-full flex items-center justify-center">
              <canvas
                ref={previewCanvasRef}
                className="max-w-full max-h-[68vh] w-auto h-auto bg-white shadow-xl border border-slate-400 rounded-xs"
              />
            </div>

            {previewInfo && (
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-700 bg-white/90 border border-slate-300 rounded-lg px-3.5 py-1.5 shadow-2xs">
                <span>
                  <strong>DIN {paperFormat.toUpperCase()}</strong>{' '}
                  {orientation === 'landscape' ? 'Querformat' : 'Hochformat'}
                </span>
                <span className="font-mono font-semibold text-indigo-800">
                  Maßstab 1 : {Math.round(previewInfo.geometry.scaleDenom)}
                </span>
                <span className="font-mono text-slate-600">
                  Planbereich:{' '}
                  {formatLengthMm(previewInfo.geometry.worldViewRect.width, 'm')} ×{' '}
                  {formatLengthMm(previewInfo.geometry.worldViewRect.height, 'm')}
                </span>
                <span className="text-slate-500">
                  {previewInfo.itemCount} Objekte · {previewInfo.zoneCount} Zonen
                </span>
              </div>
            )}

            {previewInfo?.geometry.cropExceedsFixedScale && (
              <div className="flex items-center gap-2 text-xs text-amber-900 bg-amber-100 border border-amber-400 rounded-lg px-3 py-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
                <span>
                  Hinweis: Der gewählte Ausschnitt ist größer als das Blatt im Maßstab 1:{scaleMode}.
                  Wähle einen größeren Maßstabsfaktor, DIN A3 oder <strong>Automatisch einpassen</strong>.
                </span>
              </div>
            )}
          </div>

          {/* Rechts: Einstellungen */}
          <div className="p-4 overflow-y-auto bg-slate-50 space-y-4">
            {/* 1. Ausschnitt */}
            <div className="rounded-lg border border-emerald-300 bg-emerald-50/50 p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                1. Druckausschnitt
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setCropMode('all')}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium border ${
                    cropMode === 'all'
                      ? 'bg-emerald-700 text-white border-emerald-800'
                      : 'bg-white text-slate-700 border-emerald-300 hover:bg-emerald-100'
                  }`}
                >
                  <Maximize className="w-3.5 h-3.5" />
                  Gesamtplan
                </button>
                <button
                  type="button"
                  disabled={!exportCropRect}
                  onClick={() => setCropMode('custom')}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium border disabled:opacity-40 ${
                    cropMode === 'custom' && exportCropRect
                      ? 'bg-emerald-700 text-white border-emerald-800'
                      : 'bg-white text-slate-700 border-emerald-300 hover:bg-emerald-100'
                  }`}
                >
                  <Crop className="w-3.5 h-3.5" />
                  Ausschnitt
                </button>
              </div>

              <button
                type="button"
                onClick={startExportCropSelection}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-400 shadow-2xs"
              >
                <Crop className="w-3.5 h-3.5" />
                {exportCropRect
                  ? 'Ausschnitt auf dem Plan neu aufziehen'
                  : 'Ausschnitt auf dem Plan aufziehen (z. B. Halle)'}
              </button>

              {exportCropRect && (
                <div className="flex items-center justify-between text-[11px] text-emerald-900/80 pt-0.5">
                  <span className="font-mono">
                    Gewählt: {formatLengthMm(exportCropRect.width, 'm')} ×{' '}
                    {formatLengthMm(exportCropRect.height, 'm')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setExportCropRect(null);
                      setCropMode('all');
                    }}
                    className="text-red-700 hover:underline"
                  >
                    Löschen
                  </button>
                </div>
              )}
            </div>

            {/* 2. Papierformat & Maßstab */}
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/45 p-3 space-y-2.5">
              <div className="text-[11px] font-bold tracking-wide text-indigo-950">
                2. Blattformat &amp; Maßstab
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Format</label>
                  <div className="grid grid-cols-2 gap-1">
                    {(['a4', 'a3'] as PaperFormat[]).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setPaperFormat(f)}
                        className={`py-1 rounded text-xs font-semibold border ${
                          paperFormat === f
                            ? 'bg-indigo-700 text-white border-indigo-800'
                            : 'bg-white text-slate-700 border-indigo-200'
                        }`}
                      >
                        {f.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Ausrichtung</label>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setOrientation('landscape')}
                      className={`py-1 rounded text-xs font-semibold border ${
                        orientation === 'landscape'
                          ? 'bg-indigo-700 text-white border-indigo-800'
                          : 'bg-white text-slate-700 border-indigo-200'
                      }`}
                    >
                      Quer
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrientation('portrait')}
                      className={`py-1 rounded text-xs font-semibold border ${
                        orientation === 'portrait'
                          ? 'bg-indigo-700 text-white border-indigo-800'
                          : 'bg-white text-slate-700 border-indigo-200'
                      }`}
                    >
                      Hoch
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 mb-1">Maßstab</label>
                <select
                  value={String(scaleMode)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setScaleMode(v === 'fit' ? 'fit' : (Number(v) as ScaleMode));
                  }}
                  className="w-full rounded-md border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:border-indigo-600"
                >
                  {SCALE_OPTIONS.map((opt) => (
                    <option key={String(opt.value)} value={String(opt.value)}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 mb-1">Darstellungsstil</label>
                <select
                  value={exportStyle}
                  onChange={(e) => setExportStyle(e.target.value as ExportStyle)}
                  className="w-full rounded-md border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:border-indigo-600"
                >
                  <option value="color">Farbe (Original)</option>
                  <option value="bw">Schwarz-Weiß (Druck)</option>
                  <option value="blueprint">Blaupause (Technisch)</option>
                </select>
              </div>
            </div>

            {/* 3. Titelblock-Angaben */}
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                3. Titelblock &amp; Angaben
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Plan-Titel"
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Standort / Halle"
                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Planer / Autor"
                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={planNote}
                onChange={(e) => setPlanNote(e.target.value)}
                placeholder="Zusatzhinweis (z. B. Umbau KW 14)"
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* 4. Inhalte */}
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                4. Sichtbare Elemente im Druck
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeFloorPlan}
                    onChange={(e) => setIncludeFloorPlan(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  Grundriss
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeZones}
                    onChange={(e) => setIncludeZones(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  Bereiche / Zonen
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeClearance}
                    onChange={(e) => setIncludeClearance(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  Arbeitsbereiche
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDimensions}
                    onChange={(e) => setIncludeDimensions(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  Maßlinien
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeTitleBlock}
                    onChange={(e) => setIncludeTitleBlock(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  Titelblock
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLegend}
                    onChange={(e) => setIncludeLegend(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  Legende
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer col-span-2">
                  <input
                    type="checkbox"
                    checked={includeGrid}
                    onChange={(e) => setIncludeGrid(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  Dezentes Meterraster im Hintergrund
                </label>
              </div>

              <div className="pt-2 mt-1.5 border-t border-slate-200 flex items-center justify-between gap-2">
                <label
                  htmlFor="export-label-scale-input"
                  className="text-xs font-medium text-slate-700"
                  title="Skalierung aller Plan-Beschriftungen (0 % = Aus, frei eintippbar bis 250 %)"
                >
                  Beschriftungen
                </label>
                <div ref={labelComboRef} className="relative w-32">
                  <div
                    className={`flex items-center rounded-md border bg-white text-xs overflow-hidden transition-colors ${
                      labelDropdownOpen
                        ? 'border-indigo-600 ring-1 ring-indigo-500/30'
                        : 'border-slate-300 focus-within:border-indigo-600'
                    }`}
                  >
                    <input
                      id="export-label-scale-input"
                      type="text"
                      inputMode="numeric"
                      value={labelInputDraft}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setLabelInputDraft(e.target.value)}
                      onBlur={commitLabelInputDraft}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitLabelInputDraft();
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          setLabelInputDraft(
                            labelScalePercent === 0 ? 'Aus' : String(labelScalePercent),
                          );
                          setLabelDropdownOpen(false);
                        } else if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setLabelDropdownOpen(true);
                        }
                      }}
                      className="w-full min-w-0 px-2 py-1 text-right font-mono font-semibold text-slate-800 focus:outline-none"
                      aria-label="Beschriftungs-Skalierung in Prozent"
                      title="Freier Prozentwert (0–250) oder „Aus“ eingeben"
                    />
                    {labelInputDraft.trim().toLowerCase() !== 'aus' && (
                      <span className="pr-1 text-[11px] font-mono text-slate-400 select-none">
                        %
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setLabelDropdownOpen((o) => !o)}
                      className="px-1.5 py-1 border-l border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      title="Voreinstellungen für Beschriftungsgröße öffnen"
                      aria-label="Beschriftungs-Presets öffnen"
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          labelDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {labelDropdownOpen && (
                    <div className="absolute right-0 bottom-full mb-1 w-40 rounded-lg border border-slate-300 bg-white shadow-lg py-1 z-30">
                      {LABEL_SCALE_PRESETS.map((preset) => {
                        const active = labelScalePercent === preset.percent;
                        return (
                          <button
                            key={preset.percent}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyLabelPercent(preset.percent);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 text-xs flex items-center justify-between transition-colors ${
                              active
                                ? 'bg-indigo-50 text-indigo-800 font-semibold'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span>{preset.label}</span>
                            {active && <span className="text-[10px] text-indigo-600">●</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer: Export-Buttons */}
        <div className="px-5 py-3 bg-slate-100 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs"
            title="Excel-kompatible Stückliste (Betriebsmittel, Arbeitsplätze & Zonen-m²)"
          >
            <Table2 className="w-4 h-4" />
            Stückliste als CSV (Excel)
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={closeExportModal}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200"
            >
              Schließen
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleExportPng}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white shadow-xs disabled:opacity-50"
            >
              <ImageIcon className="w-4 h-4" />
              {busy === 'png' ? 'Erzeuge PNG…' : 'Als PNG speichern'}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              {busy === 'pdf' ? 'Erzeuge PDF…' : 'Stellplan als PDF speichern'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
