import React from 'react';
import { Box, Combine, Copy, PackagePlus, Trash2 } from 'lucide-react';
import type { FreePolygon } from '../../types/layout';
import type { LayerSelectOption } from '../../utils/layerTree';
import { useLayoutStore } from '../../store/useLayoutStore';
import { LayerSelectOptions } from '../LayerSelectOptions';
import { GroupTransformControls } from './GroupTransformControls';

interface MultiPolygonInspectorProps {
  selectedPolygons: FreePolygon[];
  selectedPolygonIds: string[];
  selectedItemIds: string[];
  multiAngle: number;
  onRotateBy: (deltaDeg: number) => void;
  onSetAngle: (targetDeg: number) => void;
  layerSelectOptions: LayerSelectOption[];
}

export const MultiPolygonInspector: React.FC<MultiPolygonInspectorProps> = ({
  selectedPolygons,
  selectedPolygonIds,
  selectedItemIds,
  multiAngle,
  onRotateBy,
  onSetAngle,
  layerSelectOptions,
}) => {
  const convertSelectionToPlanObject = useLayoutStore((s) => s.convertSelectionToPlanObject);
  const openSaveLibraryModal = useLayoutStore((s) => s.openSaveLibraryModal);
  const mergeSelectedPolygons = useLayoutStore((s) => s.mergeSelectedPolygons);
  const flipSelection = useLayoutStore((s) => s.flipSelection);
  const movePolygonsToLayer = useLayoutStore((s) => s.movePolygonsToLayer);
  const moveSelectionToLayer = useLayoutStore((s) => s.moveSelectionToLayer);
  const duplicateSelectedPolygons = useLayoutStore((s) => s.duplicateSelectedPolygons);
  const duplicateSelection = useLayoutStore((s) => s.duplicateSelection);
  const deleteSelectedPolygons = useLayoutStore((s) => s.deleteSelectedPolygons);
  const deleteSelectedItems = useLayoutStore((s) => s.deleteSelectedItems);

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-white/90 border border-emerald-300 p-2.5">
        <div className="text-[11px] font-bold tracking-wide text-emerald-800">
          Mehrfachauswahl
        </div>
        <div className="text-sm font-semibold text-slate-900 mt-0.5">
          {selectedItemIds.length > 0
            ? `${selectedItemIds.length} Objekt(e) + ${selectedPolygons.length} Form(en)`
            : `${selectedPolygons.length} Formen ausgewählt`}
        </div>
        <div className="text-[10px] text-slate-500 mt-0.5">
          Gemeinsam verschieben, drehen, spiegeln oder als eigenes Betriebsmittel speichern.
        </div>
      </div>

      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => convertSelectionToPlanObject()}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold bg-neutral-800 hover:bg-neutral-900 text-[#FFCC00] shadow-xs"
          title="Auswahl als Objekt nur in diesem Plan zusammenfassen (Bibliothek bleibt unverändert)"
        >
          <Box className="w-4 h-4" />
          Zu Objekt umwandeln (nur Plan)
        </button>
        <button
          type="button"
          onClick={openSaveLibraryModal}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white shadow-xs"
          title="Alle ausgewählten Formen/Objekte dauerhaft in „Eigene“ speichern"
        >
          <PackagePlus className="w-4 h-4" />
          In Bibliothek speichern
        </button>
      </div>

      {selectedPolygons.filter((p) => (p.kind ?? 'polygon') !== 'polygon' || p.closed)
        .length >= 2 && (
        <button
          type="button"
          onClick={() => mergeSelectedPolygons()}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold bg-violet-700 hover:bg-violet-800 text-white shadow-xs"
          title="Sich berührende / überlappende Formen zu einem einzigen sauberen Polygon zusammenschweißen (z. B. L-Tisch)"
        >
          <Combine className="w-4 h-4" />
          Formen verschmelzen (Union)
        </button>
      )}

      <GroupTransformControls
        angleDeg={multiAngle}
        onRotateBy={onRotateBy}
        onSetAngle={onSetAngle}
        onFlip={flipSelection}
      />

      <div>
        <label className="block text-xs font-medium text-emerald-950/80 mb-1">
          Gemeinsame Ebene
        </label>
        <select
          value={selectedPolygons[0]?.layerId ?? ''}
          onChange={(e) => {
            movePolygonsToLayer(selectedPolygonIds, e.target.value);
            if (selectedItemIds.length > 0) moveSelectionToLayer(e.target.value);
          }}
          className="w-full rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs focus:border-emerald-600 focus:outline-none"
        >
          <LayerSelectOptions options={layerSelectOptions} />
        </select>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            duplicateSelectedPolygons();
            if (selectedItemIds.length > 0) duplicateSelection();
          }}
          className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-100 border border-emerald-300 text-slate-800"
        >
          <Copy className="w-3.5 h-3.5" />
          Duplizieren
        </button>
        <button
          type="button"
          onClick={() => {
            deleteSelectedPolygons();
            if (selectedItemIds.length > 0) deleteSelectedItems();
          }}
          className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-300 text-red-700"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Löschen
        </button>
      </div>
    </div>
  );
};
