import React from 'react';
import type { ActiveTool, WorkstationGroup, ZoneDef } from '../../types/layout';
import type { RulerFloorPlanMode } from '../../utils/rulerGeometry';

interface CanvasTopBannersProps {
  activeTool: ActiveTool;
  isRulerTool: boolean;
  isExportCropTool: boolean;
  isShapeDrawTool: boolean;
  isPolygonTool: boolean;
  isDimensionTool: boolean;
  isZoneTool: boolean;
  fpVisible: boolean;
  hasFloorPlanImg: boolean;
  hasFloorPlanPxPerMm: boolean;
  rulerFloorPlanMode: RulerFloorPlanMode;
  onChangeRulerFloorPlanMode: (mode: RulerFloorPlanMode) => void;
  polyDraftCount: number;
  hasDimDraftStart: boolean;
  activeZoneDef: ZoneDef | null;
  calibrationPointCount: number;
  editingGroup: WorkstationGroup | null;
  onExitGroupEdit: () => void;
  isAltDown: boolean;
  snapEnabled: boolean;
}

export const CanvasTopBanners: React.FC<CanvasTopBannersProps> = ({
  activeTool,
  isRulerTool,
  isExportCropTool,
  isShapeDrawTool,
  isPolygonTool,
  isDimensionTool,
  isZoneTool,
  fpVisible,
  hasFloorPlanImg,
  hasFloorPlanPxPerMm,
  rulerFloorPlanMode,
  onChangeRulerFloorPlanMode,
  polyDraftCount,
  hasDimDraftStart,
  activeZoneDef,
  calibrationPointCount,
  editingGroup,
  onExitGroupEdit,
  isAltDown,
  snapEnabled,
}) => {
  return (
    <>
      {/* PowerToys-Lineal Banner inkl. Engine-Umschalter (Objekte vs. Hybrid + Grundriss) */}
      {isRulerTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 bg-rose-600/95 text-white pl-3.5 pr-2 py-1.5 rounded-full shadow-lg text-xs font-medium">
          <span className="pointer-events-none whitespace-nowrap">
            Lineal (M): Drüberfahren = Auto-Abstand · Ziehen = Punkt-zu-Punkt
          </span>
          {fpVisible && hasFloorPlanImg && hasFloorPlanPxPerMm ? (
            <div
              className="flex items-center bg-rose-800/80 rounded-full p-0.5 gap-0.5 border border-white/20"
              title="Wählen, ob das Lineal zusätzlich gezeichnete Wände im importierten Grundriss-Bild erkennt"
            >
              {(
                [
                  { id: 'off', label: 'Nur Objekte' },
                  { id: 'normal', label: '+ Grundriss' },
                  { id: 'strong', label: '+ Dicke Wände' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeRulerFloorPlanMode(opt.id)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                    rulerFloorPlanMode === opt.id
                      ? 'bg-white text-rose-700 shadow-2xs'
                      : 'text-rose-100 hover:bg-rose-700/80'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {/* Export-Ausschnitt Banner */}
      {isExportCropTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-emerald-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          Druckausschnitt auf dem Plan aufziehen (z. B. gewünschte Halle) · Loslassen öffnet Export · Esc = Abbruch
        </div>
      )}

      {/* Rechteck-/Kreis-/Linien-Zeichenwerkzeug Banner */}
      {isShapeDrawTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-emerald-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          {activeTool === 'shape-circle'
            ? 'Kreis / Oval zeichnen: Auf dem Plan aufziehen (Shift = perfekter Kreis) · Esc = Beenden'
            : activeTool === 'shape-line'
              ? 'Linie zeichnen: Startpunkt drücken & ziehen (Shift = 90°/45°, rastet an Ecken ein) · Esc = Beenden'
              : 'Rechteck zeichnen: Auf dem Plan aufziehen (Shift = Quadrat) · Maße danach exakt im Inspektor änderbar · Esc = Beenden'}
        </div>
      )}

      {/* Polygon-Zeichenwerkzeug Banner */}
      {isPolygonTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-emerald-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          {polyDraftCount === 0
            ? 'Polygon zeichnen: Ersten Punkt anklicken (rastet an Ecken & Raster ein) · Esc = Beenden'
            : polyDraftCount < 6
              ? 'Nächsten Punkt anklicken · Shift = 90°/45° · Enter = Linie beenden · Rechtsklick = zurück'
              : 'Startpunkt / Doppelklick / Enter = Polygon schließen · Shift = 90°/45° · Rechtsklick = zurück'}
        </div>
      )}

      {/* Maßlinien-Werkzeug Banner */}
      {isDimensionTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-sky-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          {!hasDimDraftStart
            ? 'Maßlinie: STARTPUNKT anklicken (rastet an Kanten/Ecken ein) · Esc = Beenden'
            : 'Maßlinie: ENDPUNKT anklicken · Shift = waagerecht/senkrecht · Rechtsklick = Abbruch'}
        </div>
      )}

      {/* Zonen-Werkzeug Banner */}
      {isZoneTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-rose-700 text-white px-4 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none flex items-center gap-2">
          {activeTool === 'zone-paint' ? (
            <>
              {activeZoneDef && (
                <span
                  className="w-3 h-3 rounded-full border border-white/80 shrink-0"
                  style={{ backgroundColor: activeZoneDef.color }}
                />
              )}
              <span>
                Zonen-Pinsel: <strong>{activeZoneDef?.name ?? 'Keine Zone'}</strong> · Ziehen zum
                Malen · Rechtsklick = Radieren · Shift+Mausrad = Größe · Esc = Fertig
              </span>
            </>
          ) : (
            <span>
              Zonen-Radiergummi · Ziehen zum Entfernen · Shift+Mausrad = Größe · Esc = Fertig
            </span>
          )}
        </div>
      )}

      {/* Kalibrierungs-Banner */}
      {activeTool === 'calibrate' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-amber-600 text-white px-4 py-2 rounded-full shadow-lg text-xs font-medium pointer-events-none">
          {calibrationPointCount === 0
            ? 'Kalibrierung: STARTPUNKT einer bekannten Wand im Grundriss anklicken'
            : 'Kalibrierung: ENDPUNKT der Wand anklicken'}
        </div>
      )}

      {/* Gruppen-Bearbeitungsmodus Banner */}
      {editingGroup && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-emerald-700 text-white pl-4 pr-2 py-1.5 rounded-full shadow-lg text-xs font-medium flex items-center gap-3">
          <span>
            Arbeitsplatz <strong>„{editingGroup.name}“</strong> geöffnet – Einzelteile nachjustieren
          </span>
          <button
            type="button"
            onClick={onExitGroupEdit}
            className="px-2.5 py-0.5 rounded-full bg-white text-emerald-800 font-semibold hover:bg-emerald-50"
          >
            Fertig (Esc)
          </button>
        </div>
      )}

      {isAltDown && snapEnabled && (
        <div className="absolute top-3 right-3 z-20 bg-slate-800/90 text-white px-2.5 py-1 rounded-md text-[11px] pointer-events-none">
          Snapping pausiert (Alt)
        </div>
      )}
    </>
  );
};

interface CanvasHudFooterProps {
  isTimeMachinePreview: boolean;
  scaleBar: { widthPx: number; label: string };
  coordContainerRef: React.RefObject<HTMLDivElement | null>;
  coordTextRef: React.RefObject<HTMLSpanElement | null>;
}

export const CanvasHudFooter: React.FC<CanvasHudFooterProps> = ({
  isTimeMachinePreview,
  scaleBar,
  coordContainerRef,
  coordTextRef,
}) => {
  return (
    <>
      {/* Oben Mitte: Dezenter Rahmen & Hinweis bei aktiver Zeitreise-Vorschau */}
      {isTimeMachinePreview && (
        <div className="pointer-events-none absolute inset-0 z-20 ring-4 ring-inset ring-[#FFCC00]/80 flex items-start justify-center pt-3">
          <div className="rounded-full bg-neutral-900/92 text-[#FFCC00] border border-[#FFCC00]/80 px-3.5 py-1 text-xs font-semibold shadow-lg">
            Zeitreise-Vorschau (Nur Ansicht) · Objekte oder Fotos anklicken &amp; mit Strg+C kopieren
          </div>
        </div>
      )}

      {/* Unten links: Maßstabsbalken & Koordinaten (Zero-Render via DOM-Ref) */}
      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-3 bg-white/95 border border-slate-300 rounded-lg px-3 py-1.5 shadow-sm text-[11px] text-slate-600 pointer-events-none">
        <div className="flex flex-col items-center">
          <span className="font-mono font-semibold text-slate-800">{scaleBar.label}</span>
          <div
            className="h-1.5 border-x-2 border-b-2 border-slate-700"
            style={{ width: `${scaleBar.widthPx}px` }}
          />
        </div>
        <div
          ref={coordContainerRef}
          style={{ display: 'none' }}
          className="border-l border-slate-300 pl-3 font-mono text-slate-600"
        >
          <span ref={coordTextRef} />
        </div>
      </div>
    </>
  );
};
