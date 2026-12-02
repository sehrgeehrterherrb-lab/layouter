import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, X } from 'lucide-react';
import { APP_VERSION, CHANGELOG_ENTRIES } from '../data/changelog';

interface ChangelogModalProps {
  isAutoPopup?: boolean;
  onClose: () => void;
}

export const ChangelogModal: React.FC<ChangelogModalProps> = ({ isAutoPopup = false, onClose }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] bg-neutral-900/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl shadow-2xl border-2 border-neutral-300 w-full max-w-2xl overflow-hidden flex flex-col max-h-[86vh]">
        {/* Header */}
        <div className="px-5 py-3 bg-[#FFCC00] border-b border-amber-500/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-neutral-900 text-[#FFCC00] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-neutral-950">
                {isAutoPopup
                  ? `Neu in Version v${APP_VERSION}`
                  : `Versions-Changelog (aktuell v${APP_VERSION})`}
              </h2>
              <p className="text-[11px] text-neutral-800">
                Kurze Übersicht der letzten Änderungen am 2D-Betriebs-Layout-Planer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-neutral-900 hover:bg-black/10"
            title="Schließen (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Versionen */}
        <div className="p-4 bg-neutral-50 overflow-y-auto space-y-3 text-xs text-neutral-700">
          {CHANGELOG_ENTRIES.map((entry, idx) => {
            const isLatest = idx === 0;
            return (
              <div
                key={entry.version}
                className={`rounded-lg border p-3.5 shadow-2xs ${
                  isLatest
                    ? 'bg-white border-amber-400 ring-1 ring-amber-300/70'
                    : 'bg-white/85 border-neutral-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold shrink-0 ${
                        isLatest
                          ? 'bg-[#FFCC00] text-[#D40511] border border-amber-500/80'
                          : 'bg-neutral-100 text-neutral-700 border border-neutral-300'
                      }`}
                    >
                      v{entry.version}
                    </span>
                    <span className="font-bold text-neutral-900 truncate">{entry.title}</span>
                  </div>
                  <span className="text-[11px] font-mono text-neutral-500 shrink-0">
                    {entry.date}
                  </span>
                </div>
                <ul className="space-y-1 pl-4 list-disc text-neutral-700 leading-relaxed">
                  {entry.items.map((text, itemIdx) => (
                    <li key={itemIdx}>{text}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-white border-t border-neutral-200 flex items-center justify-between gap-3">
          <span className="text-[11px] text-neutral-500">
            Jederzeit wieder erreichbar über das gelbe Versions-Badge oben links.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-[#FFCC00] text-xs font-semibold shadow-2xs"
          >
            Verstanden
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
