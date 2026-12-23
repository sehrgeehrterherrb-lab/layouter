import React from 'react';
import { ClipboardPaste, Copy, PackagePlus, Trash2 } from 'lucide-react';
import { useLayoutStore } from '../../store/useLayoutStore';

interface ItemSelectionActionsProps {
  itemCount: number;
}

export const ItemSelectionActions: React.FC<ItemSelectionActionsProps> = ({ itemCount }) => {
  const openSaveLibraryModal = useLayoutStore((s) => s.openSaveLibraryModal);
  const copySelection = useLayoutStore((s) => s.copySelection);
  const duplicateSelection = useLayoutStore((s) => s.duplicateSelection);
  const deleteSelectedItems = useLayoutStore((s) => s.deleteSelectedItems);

  return (
    <div className="space-y-1.5 pt-2 border-t border-emerald-200/80">
      {itemCount >= 2 && (
        <button
          type="button"
          onClick={openSaveLibraryModal}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white shadow-xs"
          title="Ausgewählte Objekte als neue eigene Vorlage in der Bibliothek speichern"
        >
          <PackagePlus className="w-3.5 h-3.5" />
          In Bibliothek speichern
        </button>
      )}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={copySelection}
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-slate-800"
          title="In Zwischenablage kopieren (Strg+C)"
        >
          <Copy className="w-3.5 h-3.5" />
          Kopieren
        </button>
        <button
          type="button"
          onClick={duplicateSelection}
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-slate-800"
          title="Direkt duplizieren (Strg+D)"
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          Duplizieren
        </button>
        <button
          type="button"
          onClick={deleteSelectedItems}
          className="col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-200 text-red-700"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Auswahl entfernen (Entf)
        </button>
      </div>
    </div>
  );
};
