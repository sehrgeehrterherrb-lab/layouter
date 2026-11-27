import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, X, Check, Loader2 } from 'lucide-react';
import type { LoadedPdfHandle } from '../utils/floorPlanImport';

interface PdfPagePickerModalProps {
  pdfHandle: LoadedPdfHandle | null;
  onClose: () => void;
  onConfirmPage: (dataUrl: string, widthPx: number, heightPx: number) => void;
}

export const PdfPagePickerModal: React.FC<PdfPagePickerModalProps> = ({
  pdfHandle,
  onClose,
  onConfirmPage,
}) => {
  const [selectedPage, setSelectedPage] = useState(1);
  const [qualityPx, setQualityPx] = useState<number>(2600);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    if (!pdfHandle) {
      setThumbs({});
      setSelectedPage(1);
      return;
    }

    let cancelled = false;
    setSelectedPage(1);
    setThumbs({});

    const maxPreviewPages = Math.min(pdfHandle.numPages, 16);
    void (async () => {
      for (let p = 1; p <= maxPreviewPages; p++) {
        if (cancelled) break;
        try {
          const res = await pdfHandle.renderPage(p, 260);
          if (!cancelled) {
            setThumbs((prev) => ({ ...prev, [p]: res.dataUrl }));
          }
        } catch {
          // Einzelne defekte Vorschauseite überspringen
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfHandle]);

  if (!pdfHandle) return null;

  const handleConfirm = async () => {
    setRendering(true);
    try {
      const rendered = await pdfHandle.renderPage(selectedPage, qualityPx);
      onConfirmPage(rendered.dataUrl, rendered.widthPx, rendered.heightPx);
      pdfHandle.destroy();
      onClose();
    } catch (err) {
      console.error(err);
      alert('Die ausgewählte PDF-Seite konnte nicht gerendert werden.');
    } finally {
      setRendering(false);
    }
  };

  const handleCancel = () => {
    pdfHandle.destroy();
    onClose();
  };

  const pageNumbers = Array.from({ length: pdfHandle.numPages }, (_, i) => i + 1);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl border-2 border-slate-300 overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-5 py-3 bg-slate-800 text-white">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="font-semibold text-sm truncate">
              PDF-Grundriss importieren – {pdfHandle.fileName}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="p-1 rounded hover:bg-slate-700 text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              <strong>{pdfHandle.numPages}</strong>{' '}
              {pdfHandle.numPages === 1 ? 'Seite' : 'Seiten'} gefunden. Wähle die Seite mit dem
              Grundriss:
            </span>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Auflösung:</span>
              <select
                value={qualityPx}
                onChange={(e) => setQualityPx(Number(e.target.value))}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800"
              >
                <option value={1800}>Standard (schnell, ~1800 px)</option>
                <option value={2600}>Hoch (empfohlen, ~2600 px)</option>
                <option value={3600}>Sehr hoch (Detailplan, ~3600 px)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {pageNumbers.map((p) => {
              const isSel = p === selectedPage;
              const thumb = thumbs[p];
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setSelectedPage(p)}
                  className={`flex flex-col items-center p-2 rounded-lg border-2 transition ${
                    isSel
                      ? 'border-indigo-600 bg-indigo-50 shadow-sm'
                      : 'border-slate-200 bg-slate-50 hover:border-slate-400'
                  }`}
                >
                  <div className="w-full h-28 bg-white rounded border border-slate-200 flex items-center justify-center overflow-hidden">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={`Seite ${p}`}
                        className="max-w-full max-h-full object-contain"
                      />
                    ) : (
                      <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                    )}
                  </div>
                  <span
                    className={`mt-1.5 text-xs font-semibold ${
                      isSel ? 'text-indigo-800' : 'text-slate-700'
                    }`}
                  >
                    Seite {p}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-100 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={rendering}
            onClick={handleCancel}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={rendering}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
          >
            {rendering ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Rendere Seite {selectedPage}…
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Seite {selectedPage} importieren &amp; kalibrieren
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
