import type { EquipmentTemplate } from "../../types/layout";
import { centerPartsOnBody } from "../../utils/geometry";
import { STANDARD_TEMPLATE_IDS } from "../../data/defaultTemplates";
import { saveLocalLibraryToDb } from "../../utils/storage";
import { makeId } from "./helpers";
import type { LayoutState, StoreGet, StoreSet } from "./types";

type SliceKeys =
  | "addTemplateToLibrary"
  | "deleteTemplateFromLibrary"
  | "importLibraryTemplates";

export function createLibrarySlice(
  set: StoreSet,
  get: StoreGet,
): Pick<LayoutState, SliceKeys> {
  return {
    // --- Bibliothek (Standard schreibgeschützt + Eigene lokal) ---
    addTemplateToLibrary: (data) => {
      const template: EquipmentTemplate = {
        id: makeId('tpl'),
        name: data.name.trim() || 'Unbenanntes Betriebsmittel',
        category: data.category.trim() || 'Allgemein',
        scope: 'local',
        parts: centerPartsOnBody(data.parts),
        createdAt: new Date().toISOString(),
      };
      set((state) => {
        const nextLib = [...state.library, template];
        const localOnly = nextLib.filter((t) => t.scope === 'local');
        void saveLocalLibraryToDb(localOnly);
        return { library: nextLib };
      });
      return template;
    },

    deleteTemplateFromLibrary: (templateId) => {
      // Zentrale Standard-Bibliothek ist schreibgeschützt
      if (STANDARD_TEMPLATE_IDS.has(templateId)) return;
      set((state) => {
        const nextLib = state.library.filter(
          (t) => t.id !== templateId || t.scope === 'global',
        );
        const localOnly = nextLib.filter((t) => t.scope === 'local');
        void saveLocalLibraryToDb(localOnly);
        return { library: nextLib };
      });
    },

    importLibraryTemplates: (incoming) => {
      const existingIds = new Set(get().library.map((t) => t.id));
      const validNew: EquipmentTemplate[] = [];
      for (const tpl of incoming) {
        if (!tpl || !tpl.id || !Array.isArray(tpl.parts)) continue;
        if (!existingIds.has(tpl.id) && !STANDARD_TEMPLATE_IDS.has(tpl.id)) {
          validNew.push({
            ...tpl,
            scope: 'local',
            parts: centerPartsOnBody(tpl.parts),
          });
          existingIds.add(tpl.id);
        }
      }
      if (validNew.length > 0) {
        set((state) => {
          const nextLib = [...state.library, ...validNew];
          const localOnly = nextLib.filter((t) => t.scope === 'local');
          void saveLocalLibraryToDb(localOnly);
          return { library: nextLib };
        });
      }
      return validNew.length;
    },
  };
}
