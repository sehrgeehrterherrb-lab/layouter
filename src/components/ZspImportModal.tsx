import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileArchive,
  ImagePlus,
  Layers,
  Loader2,
  PackageCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { EquipmentTemplate } from '../types/layout';
import { DecimalInput } from './DecimalInput';
import {
  convertZspToProject,
  DEFAULT_ZSP_SCALE_MM_PER_UNIT,
  DEFAULT_ZSP_TOLERANCE_MM,
  parseZspFile,
  readImageDimensionsFromBytes,
  type ZspImportResult,
  type ZspParsedDocument,
} from '../utils/zspImport';

interface ZspImportModalProps {
  file: File;
  libraryTemplates: EquipmentTemplate[];
  onClose: () => void;
  onImported: (result: ZspImportResult) => void;
}

interface ManualImageState {
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  fileName: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Bild konnte nicht gelesen werden.'));
    reader.readAsDataURL(file);
  });
}

function decodeImageNaturalSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = dataUrl;
  });
}

export const ZspImportModal: React.FC<ZspImportModalProps> = ({
  file,
  libraryTemplates,
  onClose,
  onImported,
}) => {
  const [parsed, setParsed] = useState<ZspParsedDocument | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [scaleMmPerUnit, setScaleMmPerUnit] = useState<number>(DEFAULT_ZSP_SCALE_MM_PER_UNIT);
  const [toleranceMm, setToleranceMm] = useState<number>(DEFAULT_ZSP_TOLERANCE_MM);
  const [manualImage, setManualImage] = useState<ManualImageState | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setParseError(null);
    setParsed(null);

    parseZspFile(file)
      .then((doc) => {
        if (!cancelled) {
          setParsed(doc);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setParseError(
            err instanceof Error
              ? err.message
              : 'Die ZSP-Datei konnte nicht gelesen werden.',
          );
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const previewResult = useMemo<ZspImportResult | null>(() => {
    if (!parsed) return null;
    return convertZspToProject(parsed, libraryTemplates, {
      scaleMmPerUnit,
      toleranceMm,
      overrideImage: manualImage,
    });
  }, [parsed, libraryTemplates, scaleMmPerUnit, toleranceMm, manualImage]);

  const handleManualImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const imgFile = e.target.files?.[0];
    e.target.value = '';
    if (!imgFile) return;

    setImageError(null);
    try {
      const [buf, dataUrl] = await Promise.all([
        imgFile.arrayBuffer(),
        readFileAsDataUrl(imgFile),
      ]);
      const headerDims = readImageDimensionsFromBytes(new Uint8Array(buf));
      const dims = headerDims ?? (await decodeImageNaturalSize(dataUrl));
      setManualImage({
        dataUrl,
        widthPx: dims.width,
        heightPx: dims.height,
        fileName: imgFile.name,
      });
    } catch {
      setImageError('Das gewählte Grundrissbild konnte nicht geladen werden.');
    }
  };

  const handleConfirmImport = () => {
    if (!previewResult) return;
    onImported(previewResult);
  };

  const containerLabel =
    parsed?.containerKind === 'export-zip'
      ? 'ZSP-Export-ZIP'
      : parsed?.containerKind === 'packed-zsplayout'
        ? 'Gepackte .zsplayout'
        : 'Unkomprimiertes ZSP-XML';

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-300 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <FileArchive className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                ZSP-Layout importieren
              </h2>
              <p className="text-[11px] text-slate-500 truncate" title={file.name}>
                {file.name}
                {parsed ? ` · ${containerLabel}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200"
            title="Schließen (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          {loading && (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              <span>Entpacke &amp; analysiere ZSP-Projekt…</span>
            </div>
          )}

          {!loading && parseError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <div className="space-y-1">
                <div className="font-semibold">Import fehlgeschlagen</div>
                <p className="text-[11px] leading-relaxed">{parseError}</p>
              </div>
            </div>
          )}

          {!loading && parsed && previewResult && (
            <>
              {/* Parameter */}
              <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">
                    Maßstab (mm / Einheit)
                  </span>
                  <DecimalInput
                    value={scaleMmPerUnit}
                    min={1}
                    step={1}
                    decimals={2}
                    onChangeValue={setScaleMmPerUnit}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-900 font-mono text-xs focus:outline-none focus:border-indigo-500"
                    title="Standard in ZSP-Layout: 20 mm pro Einheit"
                  />
                  <span className="text-[10px] text-slate-500">Standard: 20 mm</span>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">
                    Bibliotheks-Toleranz (± mm)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    step={10}
                    value={toleranceMm}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val >= 0) {
                        setToleranceMm(Math.min(500, Math.round(val)));
                      }
                    }}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-900 font-mono text-xs focus:outline-none focus:border-indigo-500"
                    title="Maximale Maßabweichung der Möbelkörper beim Abgleich mit der Standardbibliothek"
                  />
                  <span className="text-[10px] text-slate-500">Standard: 80 mm</span>
                </label>
              </div>

              {/* Grundriss (Bild oder gezeichneter Vektor-Grundriss) */}
              <div
                className={`rounded-lg border p-3 flex items-start justify-between gap-3 ${
                  previewResult.stats.hasFloorPlanImage || previewResult.stats.hasVectorFloorPlan
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {previewResult.stats.hasFloorPlanImage || previewResult.stats.hasVectorFloorPlan ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800">
                      {previewResult.stats.hasFloorPlanImage
                        ? manualImage
                          ? 'Manuelles Grundrissbild gewählt'
                          : 'Grundrissbild im Archiv gefunden'
                        : previewResult.stats.hasVectorFloorPlan
                          ? 'Gezeichneter Vektor-Grundriss erkannt'
                          : 'Kein Grundriss im Archiv enthalten'}
                    </div>
                    <p className="text-[11px] text-slate-600 truncate">
                      {previewResult.stats.hasFloorPlanImage
                        ? previewResult.stats.floorPlanImageName
                        : previewResult.stats.hasVectorFloorPlan
                          ? `${previewResult.stats.vectorShapesCount} Räume/Wände · ${previewResult.stats.vectorElementsCount} Türen/Fenster${
                              previewResult.stats.vectorTextsCount > 0
                                ? ` · ${previewResult.stats.vectorTextsCount} Texte`
                                : ''
                            }`
                          : parsed.referencedImageName
                            ? `Referenziert: ${parsed.referencedImageName} – optional manuell hochladen.`
                            : 'Du kannst optional ein Grundrissbild (.png/.jpg) hinzufügen.'}
                    </p>
                    {previewResult.stats.hasFloorPlanImage && previewResult.stats.hasVectorFloorPlan && (
                      <p className="text-[10px] text-emerald-700 mt-0.5">
                        + {previewResult.stats.vectorShapesCount} Vektor-Formen ·{' '}
                        {previewResult.stats.vectorElementsCount} Bauelemente auf Ebene Grundriss
                      </p>
                    )}
                    {imageError && (
                      <p className="text-[11px] text-red-600 mt-0.5">{imageError}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{manualImage ? 'Ändern' : 'Bild wählen'}</span>
                  </button>
                  {manualImage && (
                    <button
                      type="button"
                      onClick={() => setManualImage(null)}
                      className="p-1 rounded border border-slate-300 bg-white hover:bg-red-50 text-slate-500 hover:text-red-600"
                      title="Manuelles Bild entfernen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <input
                  ref={imgInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
                  className="hidden"
                  onChange={handleManualImageSelected}
                />
              </div>

              {/* Live-Vorschau: Varianten & Bibliotheks-Treffer */}
              <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200">
                <div className="p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    <span>
                      {previewResult.stats.variantCount}{' '}
                      {previewResult.stats.variantCount === 1 ? 'Variante' : 'Varianten'} erkannt
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 justify-end max-w-[65%]">
                    {previewResult.stats.variantNames.map((name, i) => (
                      <span
                        key={`${name}-${i}`}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          i === 0
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                      <PackageCheck className="w-3.5 h-3.5 text-emerald-600" />
                      Bibliotheks-Abgleich
                    </span>
                    <span className="text-[11px] text-slate-600">
                      <strong className="text-emerald-700">
                        {previewResult.stats.matchedItems}
                      </strong>{' '}
                      / {previewResult.stats.totalItems} Treffer
                      {previewResult.stats.fallbackItems > 0 && (
                        <span className="text-slate-500">
                          {' '}
                          · {previewResult.stats.fallbackItems} individuell
                        </span>
                      )}
                    </span>
                  </div>

                  {previewResult.stats.matchBreakdown.length > 0 ? (
                    <div className="max-h-32 overflow-y-auto bg-slate-50 rounded border border-slate-200/80 p-2 space-y-1">
                      {previewResult.stats.matchBreakdown.map((row) => (
                        <div
                          key={row.templateName}
                          className="flex items-center justify-between text-[11px] text-slate-700"
                        >
                          <span className="truncate pr-2">{row.templateName}</span>
                          <span className="font-mono text-slate-500 shrink-0">
                            {row.count}×
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Keine direkten Bibliotheks-Treffer innerhalb der Toleranz – Objekte werden
                      als individuelle Templates übernommen.
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-200"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={loading || !previewResult}
            onClick={handleConfirmImport}
            className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white shadow-xs"
          >
            Projekt importieren
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
