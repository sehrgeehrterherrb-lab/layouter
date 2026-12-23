import React from 'react';
import { Keyboard } from 'lucide-react';
import { PanelBox } from '../PanelBox';

export const ShortcutsPanel: React.FC = () => {
  return (
    <PanelBox
      panelId="shortcuts"
      title="Tastenkürzel"
      icon={<Keyboard className="w-3.5 h-3.5 text-neutral-300" />}
      tone="stone"
    >
      <ul className="p-2.5 text-[11px] text-stone-700 space-y-1 overflow-y-auto">
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+S
          </kbd>{' '}
          /{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            +Shift
          </kbd>{' '}
          Speichern / Speichern unter
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+Z / Y
          </kbd>{' '}
          Rückgängig / Wiederholen
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            M
          </kbd>{' '}
          Lineal &amp; Auto-Abstände an/aus
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+G
          </kbd>{' '}
          /{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            +Shift
          </kbd>{' '}
          Objektgruppe bilden / aufheben
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Doppelklick
          </kbd>{' '}
          Objektgruppe-Einzelteile öffnen
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Strg+C / V / D
          </kbd>{' '}
          Kopieren, Einfügen, Duplizieren
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            R / Shift+R
          </kbd>{' '}
          90° drehen (links / rechts)
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Alt
          </kbd>{' '}
          Snap pausieren ·{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Shift
          </kbd>{' '}
          Gerade / Quadrat
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Leertaste
          </kbd>{' '}
          Plan greifen ·{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Entf
          </kbd>{' '}
          Löschen
        </li>
        <li>
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Enter
          </kbd>{' '}
          Polygon fertig ·{' '}
          <kbd className="px-1 py-0.5 bg-white border border-stone-300 rounded font-mono text-[10px]">
            Esc
          </kbd>{' '}
          Werkzeug beenden
        </li>
      </ul>
    </PanelBox>
  );
};
