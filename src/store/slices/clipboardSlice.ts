import type { EquipmentTemplate, PlanPhoto } from "../../types/layout";
import { isLayerEffectivelyLocked } from "../../utils/layerTree";
import { showToast } from "../useToastStore";
import { makeId } from "./helpers";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "copySelection"
  | "pasteClipboard"
  | "duplicateSelection";

export function createClipboardSlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { commitProject, cloneItemsAndGroups, ensureUnlockedTargetLayer } = helpers;

  return {
    // --- Copy / Paste & Duplizieren (inkl. kompletter Arbeitsplätze, Fotos & aus der Zeitreise!) ---
    copySelection: () => {
      const state = get();
      const sourceProject = state.timeMachinePreviewProject ?? state.project;

      if (state.selectedPhotoId) {
        const ph = (sourceProject.photos ?? []).find((p) => p.id === state.selectedPhotoId);
        if (ph) {
          const dataUrl =
            sourceProject.photoAssets?.[ph.assetId] ?? state.project.photoAssets?.[ph.assetId];
          set({
            clipboard: {
              items: [],
              workstations: [],
              templates: {},
              photo: structuredClone(ph),
              photoAssetDataUrl: dataUrl,
              pasteCount: 0,
            },
          });
          showToast('Foto kopiert', 'info', 'Mit Strg+V auf dem Plan einfügen');
          return;
        }
      }

      const selectedItems = sourceProject.items.filter((it) =>
        state.selectedItemIds.includes(it.id),
      );
      if (selectedItems.length === 0) return;

      const itemSet = new Set(selectedItems.map((i) => i.id));
      const fullGroups = sourceProject.workstations.filter(
        (ws) => ws.itemIds.length > 0 && ws.itemIds.every((id) => itemSet.has(id)),
      );

      const templates: Record<string, EquipmentTemplate> = {};
      for (const it of selectedItems) {
        const tpl =
          sourceProject.embeddedTemplates[it.templateId] ?? state.resolveTemplate(it.templateId);
        if (tpl) templates[tpl.id] = structuredClone(tpl);
      }

      set({
        clipboard: {
          items: structuredClone(selectedItems),
          workstations: structuredClone(fullGroups),
          templates,
          pasteCount: 0,
        },
      });
      if (state.timeMachinePreviewProject) {
        showToast(
          `${selectedItems.length} Objekt${selectedItems.length === 1 ? '' : 'e'} aus Zeitreise kopiert`,
          'success',
          'Zurück zu „Aktuell“ wechseln und mit Strg+V einfügen.',
        );
      }
    },

    pasteClipboard: () => {
      const state = get();
      if (state.timeMachinePreviewId !== null) {
        showToast(
          'Einfügen in der Zeitreise nicht möglich',
          'info',
          'Bitte erst zu „Aktuell“ zurückkehren und dann Strg+V drücken.',
        );
        return;
      }
      if (!state.clipboard) return;

      const targetLayerId = ensureUnlockedTargetLayer(state.activeLayerId);
      if (!targetLayerId) return;

      const nextPasteCount = state.clipboard.pasteCount + 1;
      const offset = nextPasteCount * 400; // 40 cm Versatz pro Einfügevorgang

      if (state.clipboard.photo) {
        const src = state.clipboard.photo;
        const newPhoto: PlanPhoto = {
          ...structuredClone(src),
          id: makeId('photo'),
          layerId: targetLayerId,
          x: Math.round(src.x + offset),
          y: Math.round(src.y + offset),
          pointerX: src.pointerX !== undefined ? Math.round(src.pointerX + offset) : undefined,
          pointerY: src.pointerY !== undefined ? Math.round(src.pointerY + offset) : undefined,
        };
        const assetUrl = state.clipboard.photoAssetDataUrl;
        commitProject((prev) => ({
          ...prev,
          photos: [...(prev.photos ?? []), newPhoto],
          photoAssets:
            assetUrl && !prev.photoAssets?.[newPhoto.assetId]
              ? { ...(prev.photoAssets ?? {}), [newPhoto.assetId]: assetUrl }
              : prev.photoAssets,
        }));
        set({
          clipboard: { ...state.clipboard, pasteCount: nextPasteCount },
          selectedPhotoId: newPhoto.id,
          selectedItemIds: [],
          selectedPolygonIds: [],
          selectedDimensionId: null,
          selectedAnnotationId: null,
          editingGroupId: null,
        });
        return;
      }

      if (state.clipboard.items.length === 0) return;

      const { newItems, newGroups } = cloneItemsAndGroups(
        state.clipboard.items,
        state.clipboard.workstations,
        targetLayerId,
        offset,
        offset,
      );

      commitProject((prev) => ({
        ...prev,
        embeddedTemplates: {
          ...state.clipboard!.templates,
          ...prev.embeddedTemplates,
        },
        items: [...prev.items, ...newItems],
        workstations: [...prev.workstations, ...newGroups],
      }), true, Math.min(8, newItems.length));

      set({
        clipboard: { ...state.clipboard, pasteCount: nextPasteCount },
        selectedItemIds: newItems.map((i) => i.id),
        selectedPhotoId: null,
        editingGroupId: null,
      });
    },

    duplicateSelection: () => {
      const state = get();
      const selectedItems = state.project.items.filter(
        (it) =>
          state.selectedItemIds.includes(it.id) &&
          !isLayerEffectivelyLocked(it.layerId, state.project.layers),
      );
      if (selectedItems.length === 0) return;

      const { newItems, newGroups } = cloneItemsAndGroups(
        selectedItems,
        state.project.workstations,
        null, // Auf derselben Ebene duplizieren
        400,
        400,
      );

      commitProject((prev) => ({
        ...prev,
        items: [...prev.items, ...newItems],
        workstations: [...prev.workstations, ...newGroups],
      }));

      set({
        selectedItemIds: newItems.map((i) => i.id),
        editingGroupId: null,
      });
    },
  };
}
