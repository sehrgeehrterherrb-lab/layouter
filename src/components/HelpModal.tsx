import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookOpen,
  Box,
  Combine,
  Eraser,
  Eye,
  FolderOpen,
  Group as GroupIcon,
  HelpCircle,
  ImagePlus,
  Keyboard,
  Layers,
  Lock,
  MoveHorizontal,
  PackagePlus,
  Printer,
  Ruler,
  X,
} from 'lucide-react';

interface HelpModalProps {
  onClose: () => void;
}

const InlineIcon: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = 'bg-neutral-100 text-neutral-800 border-neutral-300' }) => (
  <span
    className={`inline-flex items-center justify-center align-middle px-1 py-0.5 mx-0.5 rounded border ${className}`}
  >
    {children}
  </span>
);

export const HelpModal: React.FC<HelpModalProps> = ({ onClose }) => {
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
      <div className="bg-white rounded-xl shadow-2xl border-2 border-neutral-300 w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3 bg-[#FFCC00] border-b border-amber-500/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-neutral-900 text-[#FFCC00] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-neutral-950">
                Grundphilosophie &amp; Kurzleitfaden
              </h2>
              <p className="text-[11px] text-neutral-800">
                Vom Grundriss bis zum druckfertigen Stellplan – das Konzept auf einen Blick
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

        {/* Onepager-Raster (2x2) */}
        <div className="p-4 bg-neutral-50 overflow-y-auto space-y-3 text-xs text-neutral-700 leading-relaxed">
          {/* Hierarchie-Banner */}
          <div className="rounded-lg border border-amber-300 bg-amber-50/80 px-3.5 py-2 flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold text-neutral-900">
            <span className="px-2 py-0.5 rounded bg-white border border-neutral-300">
              Formen <span className="font-normal text-neutral-500">(freie Geometrie)</span>
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span className="px-2 py-0.5 rounded bg-neutral-800 text-[#FFCC00]">
              Objekt <span className="font-normal text-neutral-300">(festes Betriebsmittel)</span>
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span className="px-2 py-0.5 rounded bg-[#D40511] text-white">
              Objektgruppe <span className="font-normal text-rose-100">(z. B. Arbeitsplatz)</span>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Karte 1: Grundriss & ZSP-Import */}
            <section className="rounded-lg border border-neutral-200 bg-white p-3.5 space-y-2 shadow-2xs">
              <div className="flex items-center gap-2 font-bold text-neutral-900 border-b border-neutral-100 pb-1.5">
                <span className="w-5 h-5 rounded-full bg-[#FFCC00] text-neutral-950 text-[11px] flex items-center justify-center font-extrabold">
                  1
                </span>
                <span>Grundriss laden &amp; ZSP-Layout portieren</span>
              </div>
              <p>
                <strong>Bestehende ZSP-Projekte direkt importieren:</strong> Über{' '}
                <InlineIcon>
                  <FolderOpen className="w-3 h-3 mr-1" />
                  Öffnen
                </InlineIcon>{' '}
                lädst du neben <code className="font-mono text-[11px]">.layouter</code>-Dateien
                auch{' '}
                <code className="font-mono text-[11px] font-semibold">.zsplayout</code> oder
                komplette{' '}
                <code className="font-mono text-[11px] font-semibold">ZSP-Export-.zip</code>{' '}
                – inklusive Varianten, Grundrissbild und automatischem Bibliotheks-Abgleich.
              </p>
              <p>
                <strong>Neuer Grundriss:</strong> PNG, JPG, SVG oder PDF an der Grundriss-Ebene
                über{' '}
                <InlineIcon className="bg-sky-50 text-sky-700 border-sky-200">
                  <ImagePlus className="w-3 h-3" />
                </InlineIcon>{' '}
                laden. Mit <strong>S/W</strong> blendest du bunte Raumfüllungen aus; der{' '}
                <strong>Radiergummi</strong>{' '}
                <InlineIcon className="bg-rose-50 text-rose-700 border-rose-200">
                  <Eraser className="w-3 h-3" />
                </InlineIcon>{' '}
                <em>(Rechteck oder Pinsel)</em> entfernt störende Maßketten vor dem Kalibrieren{' '}
                <InlineIcon className="bg-amber-50 text-amber-700 border-amber-200">
                  <Ruler className="w-3 h-3" />
                </InlineIcon>
                .
              </p>
            </section>

            {/* Karte 2: Formen -> Objekt -> Objektgruppe */}
            <section className="rounded-lg border border-neutral-200 bg-white p-3.5 space-y-2 shadow-2xs">
              <div className="flex items-center gap-2 font-bold text-neutral-900 border-b border-neutral-100 pb-1.5">
                <span className="w-5 h-5 rounded-full bg-[#FFCC00] text-neutral-950 text-[11px] flex items-center justify-center font-extrabold">
                  2
                </span>
                <span>Formen ➔ Objekt ➔ Objektgruppe</span>
              </div>
              <p>
                <strong>Formen</strong> <em>(Rechteck, Kreis, Polygon, Linie)</em> zeichnest du
                frei für Wände, Fluchtwege oder eigene Bauteile; überlappende Formen lassen sich
                verschmelzen{' '}
                <InlineIcon className="bg-violet-50 text-violet-700 border-violet-200">
                  <Combine className="w-3 h-3" />
                </InlineIcon>
                .
              </p>
              <p>
                <strong>Objekt:</strong> Markiere eine oder mehrere Formen <em>(inkl. gelbem Arbeitsbereich)</em>{' '}
                und wähle{' '}
                <InlineIcon className="bg-neutral-800 text-[#FFCC00] border-neutral-900">
                  <Box className="w-3 h-3 mr-1" />
                  Zu Objekt (nur Plan)
                </InlineIcon>{' '}
                für einmalige Sonderteile – oder{' '}
                <InlineIcon className="bg-amber-700 text-white border-amber-800">
                  <PackagePlus className="w-3 h-3 mr-1" />
                  Bibliothek
                </InlineIcon>{' '}
                zur Wiederverwendung. Erst Objekte zählen in der Stückliste.
              </p>
              <p>
                <strong>Objektgruppe</strong> <em>(z. B. Arbeitsplatz)</em>: Mehrere platzierte
                Objekte bündelst du über{' '}
                <InlineIcon>
                  <GroupIcon className="w-3 h-3 mr-1" />
                  Arbeitsplatz
                </InlineIcon>{' '}
                zu einer Einheit mit gemeinsamer Beschriftung.
              </p>
            </section>

            {/* Karte 3: Hierarchische Ebenen & Sonderobjekte */}
            <section className="rounded-lg border border-neutral-200 bg-white p-3.5 space-y-2 shadow-2xs">
              <div className="flex items-center gap-2 font-bold text-neutral-900 border-b border-neutral-100 pb-1.5">
                <span className="w-5 h-5 rounded-full bg-[#FFCC00] text-neutral-950 text-[11px] flex items-center justify-center font-extrabold">
                  3
                </span>
                <span>Hierarchische Ebenen &amp; Sonderobjekte</span>
              </div>
              <p>
                Im Ebenen-Baum{' '}
                <InlineIcon>
                  <Layers className="w-3 h-3" />
                </InlineIcon>{' '}
                liegen unter dem <strong>Grundriss</strong> beliebig viele{' '}
                <strong>Varianten</strong> mit jeweils eigenen Unterebenen{' '}
                <em>(Zonen, Transportmittel, Betriebsmittel, Maßlinien, Beschriftungen)</em>.
              </p>
              <p>
                Jede Ebene lässt sich gezielt <strong>ausblenden</strong>{' '}
                <InlineIcon className="bg-indigo-50 text-indigo-700 border-indigo-200">
                  <Eye className="w-3 h-3" />
                </InlineIcon>{' '}
                und gegen versehentliches Bearbeiten <strong>sperren</strong>{' '}
                <InlineIcon className="bg-amber-50 text-amber-700 border-amber-200">
                  <Lock className="w-3 h-3" />
                </InlineIcon>
                . Die Grundriss-Sperre schützt nur das Hintergrundbild.
              </p>
              <p>
                <strong>Sonderobjekte:</strong> Gelbe <strong>Arbeitsbereiche</strong> schaltest du
                oben global ein/aus; <strong>Zonen</strong> berechnen m² automatisch;{' '}
                <strong>Maßlinien &amp; Texte</strong> rasten an Kanten ein.
              </p>
            </section>

            {/* Karte 4: Messen, Platzieren & Export */}
            <section className="rounded-lg border border-neutral-200 bg-white p-3.5 space-y-2 shadow-2xs">
              <div className="flex items-center gap-2 font-bold text-neutral-900 border-b border-neutral-100 pb-1.5">
                <span className="w-5 h-5 rounded-full bg-[#FFCC00] text-neutral-950 text-[11px] flex items-center justify-center font-extrabold">
                  4
                </span>
                <span>Messen, Platzieren &amp; Export</span>
              </div>
              <p>
                <strong>Lineal-Werkzeug</strong>{' '}
                <InlineIcon className="bg-[#D40511] text-white border-[#D40511]">
                  <Ruler className="w-3 h-3 mr-1" />
                  Lineal
                </InlineIcon>
                : Zeigt beim Drüberfahren automatisch Abstände zu Wänden und Nachbarobjekten –
                oder misst per Ziehen Punkt zu Punkt.
              </p>
              <p>
                <strong>Abstände beim Platzieren</strong>{' '}
                <InlineIcon className="bg-amber-100 text-neutral-900 border-amber-400">
                  <MoveHorizontal className="w-3 h-3 mr-1" />
                  Abstände
                </InlineIcon>
                : Blendet beim Verschieben von Objekten in Echtzeit die umliegenden
                Durchgangs- und Wandabstände ein.
              </p>
              <p>
                <strong>Druck &amp; Export</strong>{' '}
                <InlineIcon className="bg-[#D40511] text-white border-[#D40511]">
                  <Printer className="w-3 h-3 mr-1" />
                  Export
                </InlineIcon>
                : Exportiert Gesamtplan oder Ausschnitt als <strong>PDF</strong>{' '}
                <em>(DIN A4/A3 mit Maßstabsbalken &amp; Legende)</em>, <strong>PNG</strong> oder{' '}
                <strong>CSV-Stückliste</strong> – im Stil <em>Farbe</em>, <em>Schwarz-Weiß</em>{' '}
                oder <em>Blaupause</em>.
              </p>
            </section>
          </div>
        </div>

        {/* Footer mit Verweis auf Tastenkürzel-Toolbox */}
        <div className="px-5 py-2.5 bg-neutral-100 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-neutral-600">
            <Keyboard className="w-3.5 h-3.5 text-neutral-700 shrink-0" />
            <span>
              Alle Kurzbefehle findest du jederzeit in der einblendbaren Toolbox{' '}
              <strong className="text-neutral-900">Tastenkürzel</strong> rechts.
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-4 py-1.5 rounded-md text-xs font-semibold bg-neutral-900 hover:bg-neutral-800 text-[#FFCC00]"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Verstanden
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
