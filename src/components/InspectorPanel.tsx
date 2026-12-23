import React, { useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';
import { normalizeAngleDeg } from '../utils/units';
import { PanelBox } from './PanelBox';
import { getOrderedLayerSelectOptions } from '../utils/layerTree';
import { ItemInspector } from './inspector/ItemInspector';
import { WorkstationInspector } from './inspector/WorkstationInspector';
import { MultiItemInspector } from './inspector/MultiItemInspector';
import { ItemSelectionActions } from './inspector/ItemSelectionActions';
import { DimensionInspector } from './inspector/DimensionInspector';
import { AnnotationInspector } from './inspector/AnnotationInspector';
import { PolygonInspector } from './inspector/PolygonInspector';
import { MultiPolygonInspector } from './inspector/MultiPolygonInspector';
import { PhotoInspector } from './inspector/PhotoInspector';
import { EmptyInspector } from './inspector/EmptyInspector';

export { ShortcutsPanel } from './inspector/ShortcutsPanel';

export const ObjectInspectorPanel: React.FC = () => {
  const project = useLayoutStore((s) => s.project);
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const selectedDimensionId = useLayoutStore((s) => s.selectedDimensionId);
  const selectedAnnotationId = useLayoutStore((s) => s.selectedAnnotationId);
  const selectedPhotoId = useLayoutStore((s) => s.selectedPhotoId);
  const selectedPolygonIds = useLayoutStore((s) => s.selectedPolygonIds);
  const editingGroupId = useLayoutStore((s) => s.editingGroupId);

  const resolveTemplate = useLayoutStore((s) => s.resolveTemplate);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);

  const selectedDimension = useMemo(
    () => project.dimensions.find((d) => d.id === selectedDimensionId) ?? null,
    [project.dimensions, selectedDimensionId],
  );

  const selectedAnnotation = useMemo(
    () => (project.annotations ?? []).find((a) => a.id === selectedAnnotationId) ?? null,
    [project.annotations, selectedAnnotationId],
  );

  const selectedPhoto = useMemo(
    () => (project.photos ?? []).find((ph) => ph.id === selectedPhotoId) ?? null,
    [project.photos, selectedPhotoId],
  );
  const selectedPhotoDataUrl = selectedPhoto ? project.photoAssets?.[selectedPhoto.assetId] : undefined;

  const selectedPolygons = useMemo(
    () => (project.polygons ?? []).filter((p) => selectedPolygonIds.includes(p.id)),
    [project.polygons, selectedPolygonIds],
  );
  const selectedPolygon = selectedPolygons.length === 1 ? selectedPolygons[0] : null;

  const selectedItems = useMemo(
    () => project.items.filter((i) => selectedItemIds.includes(i.id)),
    [project.items, selectedItemIds],
  );

  const activeWorkstation = useMemo(() => {
    if (selectedItems.length < 2) return null;
    const firstGid = selectedItems[0].groupId;
    if (!firstGid) return null;
    if (!selectedItems.every((it) => it.groupId === firstGid)) return null;
    const ws = project.workstations.find((w) => w.id === firstGid);
    if (!ws || ws.itemIds.length !== selectedItems.length) return null;
    return ws;
  }, [project.workstations, selectedItems]);

  const singleItem =
    selectedItems.length === 1 && selectedPolygons.length === 0 ? selectedItems[0] : null;
  const singleTemplate = singleItem ? resolveTemplate(singleItem.templateId) : undefined;
  const isMultiShapeOrMixed =
    selectedPolygons.length >= 2 ||
    (selectedPolygons.length >= 1 && selectedItems.length >= 1);

  // Laufender Referenzwinkel für ungruppierte Mehrfachauswahlen (reset bei Auswahlwechsel)
  const selectionKey = `${selectedItemIds.join(',')}|${selectedPolygonIds.join(',')}`;
  const [multiAngle, setMultiAngle] = useState(0);
  useEffect(() => {
    // Falls alle gewählten Betriebsmittel denselben Winkel haben, diesen anzeigen – sonst 0°
    if (selectedItems.length > 0 && selectedPolygons.length === 0) {
      const firstRot = selectedItems[0].rotation;
      const allSame = selectedItems.every((i) => Math.abs(i.rotation - firstRot) < 0.01);
      setMultiAngle(allSame ? firstRot : 0);
    } else {
      setMultiAngle(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);

  const rotateMultiBy = (delta: number) => {
    if (Math.abs(delta) < 1e-4) return;
    rotateSelectionBy(delta);
    setMultiAngle((prev) => normalizeAngleDeg(prev + delta));
  };

  const setMultiToAngle = (targetDeg: number) => {
    const normTarget = normalizeAngleDeg(targetDeg);
    const delta = normTarget - multiAngle;
    if (Math.abs(delta) < 1e-4) return;
    rotateSelectionBy(delta);
    setMultiAngle(normTarget);
  };

  // Alle Ebenen inkl. Grundriss exakt in Baum-Reihenfolge mit Varianten-Pfad („Variante 1 / Betriebsmittel“)
  const layerSelectOptions = useMemo(
    () => getOrderedLayerSelectOptions(project.layers, true),
    [project.layers],
  );

  return (
    <PanelBox
      panelId="inspector"
      title="Objekt & Arbeitsplatz"
      icon={<SlidersHorizontal className="w-3.5 h-3.5 text-[#FFCC00]" />}
      tone="sky"
      growWhenOpen={true}
    >
      <div className="p-3 space-y-3.5 overflow-y-auto flex-1">
        {/* Fall A: Einzelnes Betriebsmittel */}
        {singleItem && singleTemplate && (
          <ItemInspector
            item={singleItem}
            template={singleTemplate}
            editingGroupId={editingGroupId}
            layerSelectOptions={layerSelectOptions}
          />
        )}

        {/* Fall B: Vollständiger Arbeitsplatz */}
        {activeWorkstation && selectedPolygons.length === 0 && (
          <WorkstationInspector
            workstation={activeWorkstation}
            layerSelectOptions={layerSelectOptions}
          />
        )}

        {/* Fall C: Mehrfachauswahl (nur Betriebsmittel) */}
        {selectedItems.length >= 2 && !activeWorkstation && selectedPolygons.length === 0 && (
          <MultiItemInspector
            itemCount={selectedItems.length}
            multiAngle={multiAngle}
            onRotateBy={rotateMultiBy}
            onSetAngle={setMultiToAngle}
          />
        )}

        {/* Gemeinsame Aktionen für Betriebsmittel */}
        {selectedItems.length > 0 && selectedPolygons.length === 0 && (
          <ItemSelectionActions itemCount={selectedItems.length} />
        )}

        {/* Fall D: Maßlinie ausgewählt */}
        {selectedDimension && selectedItems.length === 0 && (
          <DimensionInspector
            dimension={selectedDimension}
            layerSelectOptions={layerSelectOptions}
          />
        )}

        {/* Fall D2: Freie Beschriftung / Kommentar / Sprechblase (PowerPoint-Stil) */}
        {selectedAnnotation && selectedItems.length === 0 && !selectedDimension && (
          <AnnotationInspector
            annotation={selectedAnnotation}
            layerSelectOptions={layerSelectOptions}
          />
        )}

        {/* Fall D3: Einzelne ausgewählte freie Form (Rechteck, Kreis/Ellipse oder Polygon) */}
        {selectedPolygon && selectedItems.length === 0 && !selectedDimension && !selectedAnnotation && (
          <PolygonInspector
            polygon={selectedPolygon}
            layerSelectOptions={layerSelectOptions}
          />
        )}

        {/* Fall D4: Mehrfachauswahl von freien Formen oder gemischt (Objekte + Formen) */}
        {isMultiShapeOrMixed && !selectedDimension && !selectedAnnotation && (
          <MultiPolygonInspector
            selectedPolygons={selectedPolygons}
            selectedPolygonIds={selectedPolygonIds}
            selectedItemIds={selectedItemIds}
            multiAngle={multiAngle}
            onRotateBy={rotateMultiBy}
            onSetAngle={setMultiToAngle}
            layerSelectOptions={layerSelectOptions}
          />
        )}

        {/* Fall D2: Referenzfoto */}
        {selectedPhoto && (
          <PhotoInspector
            photo={selectedPhoto}
            dataUrl={selectedPhotoDataUrl}
            layerSelectOptions={layerSelectOptions}
          />
        )}

        {/* Fall E: Nichts ausgewählt */}
        {selectedItems.length === 0 &&
          selectedPolygons.length === 0 &&
          !selectedDimension &&
          !selectedAnnotation &&
          !selectedPhoto && <EmptyInspector />}
      </div>
    </PanelBox>
  );
};
