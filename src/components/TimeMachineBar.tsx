import React, { useMemo, useState } from 'react';
import {
  History,
  Star,
  RotateCcw,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  Check,
  Copy,
} from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';
import { formatSnapshotTimestamp } from '../utils/timeMachine';
import { showToast } from '../store/useToastStore';

/**
 * Einblendbare Zeitreise-Leiste (Scrubber) am unteren Rand der Zeichenfläche.
 * Zeigt alle automatischen Stände (grau) und angepinnten Meilensteine (gelber Stern)
 * sowie rechts den Live-Stand „Aktuell“.
 */
export const TimeMachineBar: React.FC = () => {
  const isOpen = useLayoutStore((s) => s.timeMachineOpen);
  const snapshots = useLayoutStore((s) => s.timeMachineSnapshots);
  const previewId = useLayoutStore((s) => s.timeMachinePreviewId);

  const toggleTimeMachine = useLayoutStore((s) => s.toggleTimeMachine);
  const setTimeMachinePreview = useLayoutStore((s) => s.setTimeMachinePreview);
  const createMilestone = useLayoutStore((s) => s.createMilestone);
  const toggleSnapshotPin = useLayoutStore((s) => s.toggleSnapshotPin);
  const deleteSnapshot = useLayoutStore((s) => s.deleteSnapshot);
  const restoreSnapshot = useLayoutStore((s) => s.restoreSnapshot);

  const [addingMilestone, setAddingMilestone] = useState(false);
  const [milestoneDraft, setMilestoneDraft] = useState('');

  const totalStops = snapshots.length + 1; // 0..snapshots.length-1 = Stände, snapshots.length = Aktuell
  const currentIndex = useMemo(() => {
    if (!previewId) return snapshots.length;
    const idx = snapshots.findIndex((s) => s.id === previewId);
    return idx >= 0 ? idx : snapshots.length;
  }, [previewId, snapshots]);

  if (!isOpen) return null;

  const activeSnap = currentIndex < snapshots.length ? snapshots[currentIndex] : null;
  const isViewingPast = activeSnap !== null;

  const selectIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(snapshots.length, idx));
    if (clamped >= snapshots.length) {
      setTimeMachinePreview(null);
    } else {
      setTimeMachinePreview(snapshots[clamped].id);
    }
  };

  const handleSaveMilestone = () => {
    const snap = createMilestone(milestoneDraft.trim() || 'Meilenstein');
    setMilestoneDraft('');
    setAddingMilestone(false);
    showToast('Meilenstein gespeichert', 'success', snap.label ?? snap.summary);
  };

  const handleRestore = () => {
    if (!activeSnap) return;
    const label = activeSnap.label
      ? `„${activeSnap.label}“`
      : formatSnapshotTimestamp(activeSnap.createdAt);
    if (
      !confirm(
        `Stand ${label} als aktuellen Plan wiederherstellen?\n\nDer aktuelle Stand wird vorher automatisch als Sicherheits-Stand in der Zeitreise gesichert.`,
      )
    ) {
      return;
    }
    restoreSnapshot(activeSnap.id);
    showToast('Stand wiederhergestellt', 'success', `${label} ist jetzt aktiv.`);
  };

  return (
    <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(96%,860px)] rounded-xl bg-neutral-900/95 text-white border-2 border-[#FFCC00]/90 shadow-2xl backdrop-blur-xs px-3 py-2 flex flex-col gap-2">
      {/* Kopfzeile: Titel/Status + Meilenstein-Eingabe + Aktionen */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFCC00] text-neutral-950 font-bold text-[11px] shrink-0">
            <History className="w-3.5 h-3.5" />
            Zeitreise
          </span>

          {isViewingPast ? (
            <div className="flex items-center gap-1.5 min-w-0 text-xs">
              <span className="font-semibold text-[#FFCC00] truncate">
                {activeSnap.label ? `${activeSnap.label} · ` : ''}
                {formatSnapshotTimestamp(activeSnap.createdAt)}
              </span>
              <span className="text-neutral-300 font-mono text-[11px] truncate">
                ({activeSnap.summary})
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-xs text-neutral-200 min-w-0">
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="font-semibold">Aktueller Live-Stand</span>
              <span className="text-neutral-400 text-[11px] truncate">
                · {snapshots.length} {snapshots.length === 1 ? 'gesicherter Stand' : 'gesicherte Stände'}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isViewingPast &&
            (addingMilestone ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  value={milestoneDraft}
                  onChange={(e) => setMilestoneDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveMilestone();
                    if (e.key === 'Escape') {
                      setAddingMilestone(false);
                      setMilestoneDraft('');
                    }
                  }}
                  placeholder="z. B. Vor Termin Betriebsrat"
                  className="w-44 rounded bg-neutral-800 border border-[#FFCC00]/70 px-2 py-0.5 text-xs text-white placeholder:text-neutral-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveMilestone}
                  className="p-1 rounded bg-[#FFCC00] hover:bg-[#f5c400] text-neutral-950"
                  title="Meilenstein speichern"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingMilestone(false);
                    setMilestoneDraft('');
                  }}
                  className="p-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300"
                  title="Abbrechen"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAddingMilestone(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700 border border-[#FFCC00]/60 text-[#FFCC00] text-[11px] font-semibold"
                title="Aktuellen Stand dauerhaft als Meilenstein anpinnen"
              >
                <Star className="w-3 h-3 fill-[#FFCC00]" />
                Meilenstein
              </button>
            ))}

          {isViewingPast && (
            <>
              <button
                type="button"
                onClick={() => toggleSnapshotPin(activeSnap.id)}
                className={`p-1.5 rounded-md border text-xs transition ${
                  activeSnap.pinned
                    ? 'bg-[#FFCC00]/20 border-[#FFCC00] text-[#FFCC00]'
                    : 'bg-neutral-800 border-neutral-700 text-neutral-300 hover:text-[#FFCC00]'
                }`}
                title={
                  activeSnap.pinned
                    ? 'Meilenstein-Pin entfernen'
                    : 'Diesen Stand dauerhaft als Meilenstein anpinnen'
                }
              >
                <Star className={`w-3.5 h-3.5 ${activeSnap.pinned ? 'fill-[#FFCC00]' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirm('Diesen Zeitreise-Stand löschen?')) {
                    deleteSnapshot(activeSnap.id);
                  }
                }}
                className="p-1.5 rounded-md bg-neutral-800 hover:bg-red-900/60 border border-neutral-700 text-neutral-300 hover:text-red-200"
                title="Diesen Stand löschen"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRestore}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FFCC00] hover:bg-[#f5c400] text-neutral-950 text-[11px] font-bold"
                title="Diesen Stand als aktuellen Plan wiederherstellen"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Wiederherstellen
              </button>
              <button
                type="button"
                onClick={() => setTimeMachinePreview(null)}
                className="px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700 border border-neutral-600 text-neutral-100 text-[11px] font-medium"
                title="Zurück zum aktuellen Live-Stand"
              >
                Zu Aktuell
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => toggleTimeMachine(false)}
            className="p-1 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800"
            title="Zeitreise schließen (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrubber / Zeitstrahl */}
      {snapshots.length === 0 ? (
        <div className="text-[11px] text-neutral-300 bg-neutral-800/80 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
          <span>
            Noch keine früheren Stände vorhanden. Stände entstehen automatisch bei aktiver Arbeit,
            beim Speichern (<kbd className="px-1 rounded bg-neutral-700 font-mono">Strg+S</kbd>) oder
            per Klick auf <strong>★ Meilenstein</strong>.
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentIndex <= 0}
            onClick={() => selectIndex(currentIndex - 1)}
            className="p-1 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-neutral-200"
            title="Älterer Stand"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <div className="flex-1 flex flex-col gap-1">
            {/* Interaktive Marker-Punkte + Range-Slider */}
            <div className="relative flex items-center h-5">
              <div className="absolute inset-x-1.5 h-1 rounded-full bg-neutral-700" />
              <div
                className="absolute left-1.5 h-1 rounded-full bg-[#FFCC00]/80 transition-all"
                style={{
                  width:
                    totalStops > 1
                      ? `calc(${(currentIndex / (totalStops - 1)) * 100}% - 6px)`
                      : '0%',
                }}
              />

              {/* Klickbare Marker */}
              <div className="relative z-10 w-full flex items-center justify-between px-0.5 pointer-events-none">
                {snapshots.map((snap, idx) => {
                  const isActive = idx === currentIndex;
                  return (
                    <span
                      key={snap.id}
                      className={`inline-flex items-center justify-center rounded-full transition-transform ${
                        snap.pinned
                          ? isActive
                            ? 'w-4 h-4 bg-[#FFCC00] text-neutral-950 scale-110 ring-2 ring-white'
                            : 'w-3.5 h-3.5 bg-[#FFCC00] text-neutral-950'
                          : isActive
                            ? 'w-3 h-3 bg-white ring-2 ring-[#FFCC00]'
                            : 'w-2 h-2 bg-neutral-400'
                      }`}
                    >
                      {snap.pinned && <Star className="w-2.5 h-2.5 fill-current" />}
                    </span>
                  );
                })}
                {/* Ganz rechts: Live-Stand „Aktuell“ */}
                <span
                  className={`inline-block rounded-full transition-transform ${
                    currentIndex === snapshots.length
                      ? 'w-3.5 h-3.5 bg-emerald-400 ring-2 ring-white scale-110'
                      : 'w-2.5 h-2.5 bg-emerald-500/80'
                  }`}
                />
              </div>

              <input
                type="range"
                min={0}
                max={snapshots.length}
                step={1}
                value={currentIndex}
                onChange={(e) => selectIndex(Number(e.target.value))}
                aria-label="Zeitreise-Schieberegler"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
              />
            </div>

            <div className="flex items-center justify-between text-[10px] text-neutral-400 px-0.5">
              <span>{formatSnapshotTimestamp(snapshots[0].createdAt)}</span>
              {isViewingPast && (
                <span className="inline-flex items-center gap-1 text-[#FFCC00]/90">
                  <Copy className="w-2.5 h-2.5" />
                  Tipp: Elemente anklicken → Strg+C → „Zu Aktuell“ → Strg+V
                </span>
              )}
              <span className="text-emerald-400 font-semibold">Aktuell</span>
            </div>
          </div>

          <button
            type="button"
            disabled={currentIndex >= snapshots.length}
            onClick={() => selectIndex(currentIndex + 1)}
            className="p-1 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-neutral-200"
            title="Neuerer Stand"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
