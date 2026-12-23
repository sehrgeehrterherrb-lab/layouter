import type { EquipmentTemplate, PlacedItem } from "../../types/layout";
import {
  centerPartsOnBody,
  convertFreeShapeToShapePart,
  convertPlacedItemToWorldShapeParts,
  convertWorldShapePartToFreePolygon,
} from "../../utils/geometry";
import {
  findDefaultActiveLayerId,
  isLayerEffectivelyLocked,
} from "../../utils/layerTree";
import { showToast } from "../useToastStore";
import { makeId } from "./helpers";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "openSaveLibraryModal"
  | "closeSaveLibraryModal"
  | "saveSelectionToLibrary"
  | "convertSelectionToPlanObject"
  | "explodeItemToShapes"
  | "placeTemplateAsShapes";

export function createTemplateConversionSlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { commitProject, ensureUnlockedTargetLayer, replaceSelectionWithItem } = helpers;

  return {
    // --- Direkt aus der Auswahl im Plan in die Bibliothek speichern, im Plan zu Objekt bündeln & zerlegen ---
    openSaveLibraryModal: () => set({ saveLibraryModalOpen: true }),
    closeSaveLibraryModal: () => set({ saveLibraryModalOpen: false }),

    saveSelectionToLibrary: (name, category, replaceOnCanvas) => {
      const state = get();
      const selPolys = (state.project.polygons ?? []).filter((p) =>
        state.selectedPolygonIds.includes(p.id),
      );
      const selItems = state.project.items.filter((it) =>
        state.selectedItemIds.includes(it.id),
      );
      if (selPolys.length === 0 && selItems.length === 0) return null;

      const worldParts = [
        ...selItems.flatMap((it) => {
          const tpl = state.resolveTemplate(it.templateId);
          return tpl ? convertPlacedItemToWorldShapeParts(tpl, it) : [];
        }),
        ...selPolys.map((p) => convertFreeShapeToShapePart(p)),
      ];
      if (worldParts.length === 0) return null;

      const newTpl = state.addTemplateToLibrary({
        name: name.trim() || 'Eigenes Betriebsmittel',
        category: category.trim() || 'Allgemein',
        parts: worldParts,
      });

      if (replaceOnCanvas) {
        replaceSelectionWithItem(newTpl, worldParts, selPolys, selItems);
      }
      set({ saveLibraryModalOpen: false });
      return newTpl;
    },

    convertSelectionToPlanObject: (name) => {
      const state = get();
      const selPolys = (state.project.polygons ?? []).filter((p) =>
        state.selectedPolygonIds.includes(p.id),
      );
      const selItems = state.project.items.filter((it) =>
        state.selectedItemIds.includes(it.id),
      );
      if (selPolys.length === 0 && selItems.length === 0) return null;

      const targetLayerId =
        selPolys[0]?.layerId ??
        selItems[0]?.layerId ??
        state.activeLayerId ??
        findDefaultActiveLayerId(state.project.layers);
      if (!ensureUnlockedTargetLayer(targetLayerId)) return null;

      const worldParts = [
        ...selItems.flatMap((it) => {
          const tpl = state.resolveTemplate(it.templateId);
          return tpl ? convertPlacedItemToWorldShapeParts(tpl, it) : [];
        }),
        ...selPolys.map((p) => convertFreeShapeToShapePart(p)),
      ];
      if (worldParts.length === 0) return null;

      const defaultName =
        name?.trim() ||
        selPolys.find((p) => p.label?.trim())?.label?.trim() ||
        'Sonderobjekt';

      const newTpl: EquipmentTemplate = {
        id: makeId('tpl'),
        name: defaultName,
        category: 'Allgemein',
        scope: 'local',
        createdAt: new Date().toISOString(),
        parts: centerPartsOnBody(worldParts),
      };

      replaceSelectionWithItem(newTpl, worldParts, selPolys, selItems);
      showToast(
        `Zu Objekt „${defaultName}“ umgewandelt`,
        'success',
        'Nur in diesem Plan gespeichert (Bibliothek bleibt unverändert).',
      );
      return newTpl;
    },

    explodeItemToShapes: (itemId) => {
      const state = get();
      const item = state.project.items.find((i) => i.id === itemId);
      if (!item || isLayerEffectivelyLocked(item.layerId, state.project.layers)) return;
      const tpl = state.resolveTemplate(item.templateId);
      if (!tpl) return;

      const worldParts = convertPlacedItemToWorldShapeParts(tpl, item);
      const shapes = worldParts.map((p) =>
        convertWorldShapePartToFreePolygon(
          p,
          item.layerId,
          makeId(p.kind === 'polygon' ? 'poly' : 'shape'),
        ),
      );
      if (shapes.length === 0) return;

      commitProject((prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.id !== itemId),
        workstations: prev.workstations
          .map((ws) => ({
            ...ws,
            itemIds: ws.itemIds.filter((id) => id !== itemId),
          }))
          .filter((ws) => ws.itemIds.length >= 2),
        polygons: [...(prev.polygons ?? []), ...shapes],
      }));

      set({
        selectedItemIds: [],
        selectedPolygonIds: shapes.map((s) => s.id),
        editingGroupId: null,
        activeTool: 'select',
      });
    },

    placeTemplateAsShapes: (templateId, xMm, yMm) => {
      const state = get();
      const tpl =
        state.project.embeddedTemplates[templateId] ??
        state.library.find((t) => t.id === templateId);
      if (!tpl) return;

      const targetLayerId = ensureUnlockedTargetLayer(state.activeLayerId);
      if (!targetLayerId) return;

      const dummyItem: PlacedItem = {
        id: 'tmp',
        templateId: tpl.id,
        layerId: targetLayerId,
        x: Math.round(xMm),
        y: Math.round(yMm),
        rotation: 0,
      };
      const worldParts = convertPlacedItemToWorldShapeParts(tpl, dummyItem);
      const shapes = worldParts.map((p) =>
        convertWorldShapePartToFreePolygon(
          p,
          targetLayerId,
          makeId(p.kind === 'polygon' ? 'poly' : 'shape'),
        ),
      );
      if (shapes.length === 0) return;

      commitProject((prev) => ({
        ...prev,
        polygons: [...(prev.polygons ?? []), ...shapes],
      }));
      set({
        selectedItemIds: [],
        selectedPolygonIds: shapes.map((s) => s.id),
        selectedDimensionId: null,
        selectedAnnotationId: null,
        activeTool: 'select',
      });
    },
  };
}
