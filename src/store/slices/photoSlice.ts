import type { PlanPhoto } from "../../types/layout";
import { normalizeAngleDeg } from "../../utils/units";
import { isLayerEffectivelyLocked } from "../../utils/layerTree";
import { makeId } from "./helpers";
import type { LayoutState, StoreGet, StoreHelpers, StoreSet } from "./types";

type SliceKeys =
  | "selectPhoto"
  | "addPhoto"
  | "updatePhoto"
  | "replacePhotoAsset"
  | "deletePhoto"
  | "duplicatePhoto";

export function createPhotoSlice(
  set: StoreSet,
  get: StoreGet,
  helpers: StoreHelpers,
): Pick<LayoutState, SliceKeys> {
  const { commitProject, bringElementsToFront, ensureUnlockedTargetLayer } = helpers;

  return {
    // --- Referenzfotos auf Ebenen (v3.0+) ---
    selectPhoto: (photoId) => {
      if (photoId) {
        bringElementsToFront({ photoId });
      }
      set({
        selectedPhotoId: photoId,
        selectedItemIds: photoId ? [] : get().selectedItemIds,
        selectedDimensionId: photoId ? null : get().selectedDimensionId,
        selectedAnnotationId: photoId ? null : get().selectedAnnotationId,
        selectedPolygonIds: photoId ? [] : get().selectedPolygonIds,
        editingGroupId: photoId ? null : get().editingGroupId,
      });
    },

    addPhoto: ({ dataUrl, widthMm, heightMm, xMm, yMm, caption, layerId }) => {
      const state = get();
      const targetLayerId = ensureUnlockedTargetLayer(layerId ?? state.activeLayerId);
      if (!targetLayerId) return null;

      const assetId = makeId('img');
      const newPhoto: PlanPhoto = {
        id: makeId('photo'),
        layerId: targetLayerId,
        assetId,
        x: Math.round(xMm),
        y: Math.round(yMm),
        width: Math.max(200, Math.round(widthMm)),
        height: Math.max(200, Math.round(heightMm)),
        rotation: 0,
        opacity: 1,
        caption: caption?.trim() || undefined,
        borderColor: '#334155',
        borderWidth: 2,
        hasPointer: false,
      };

      commitProject(
        (prev) => ({
          ...prev,
          photos: [...(prev.photos ?? []), newPhoto],
          photoAssets: {
            ...(prev.photoAssets ?? {}),
            [assetId]: dataUrl,
          },
        }),
        true,
        3,
      );
      set({
        selectedPhotoId: newPhoto.id,
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        selectedPolygonIds: [],
        editingGroupId: null,
        activeTool: 'select',
      });
      return newPhoto;
    },

    updatePhoto: (photoId, patch, recordHistory = true) => {
      commitProject(
        (prev) => ({
          ...prev,
          photos: (prev.photos ?? []).map((ph) =>
            ph.id === photoId
              ? {
                  ...ph,
                  ...patch,
                  width: patch.width !== undefined ? Math.max(200, Math.round(patch.width)) : ph.width,
                  height: patch.height !== undefined ? Math.max(200, Math.round(patch.height)) : ph.height,
                  rotation:
                    patch.rotation !== undefined
                      ? normalizeAngleDeg(patch.rotation)
                      : ph.rotation,
                }
              : ph,
          ),
        }),
        recordHistory,
      );
    },

    replacePhotoAsset: (photoId, newDataUrl, newWidthMm, newHeightMm) => {
      const newAssetId = makeId('img');
      commitProject((prev) => ({
        ...prev,
        photoAssets: {
          ...(prev.photoAssets ?? {}),
          [newAssetId]: newDataUrl,
        },
        photos: (prev.photos ?? []).map((ph) =>
          ph.id === photoId
            ? {
                ...ph,
                assetId: newAssetId,
                crop: undefined,
                width: newWidthMm !== undefined ? Math.max(200, Math.round(newWidthMm)) : ph.width,
                height: newHeightMm !== undefined ? Math.max(200, Math.round(newHeightMm)) : ph.height,
              }
            : ph,
        ),
      }));
    },

    deletePhoto: (photoId) => {
      commitProject((prev) => ({
        ...prev,
        photos: (prev.photos ?? []).filter((ph) => ph.id !== photoId),
      }));
      if (get().selectedPhotoId === photoId) {
        set({ selectedPhotoId: null });
      }
    },

    duplicatePhoto: (photoId) => {
      const state = get();
      const src = (state.project.photos ?? []).find((ph) => ph.id === photoId);
      if (!src) return;
      if (isLayerEffectivelyLocked(src.layerId, state.project.layers)) return;
      const copy: PlanPhoto = {
        ...structuredClone(src),
        id: makeId('photo'),
        x: Math.round(src.x + 400),
        y: Math.round(src.y + 400),
        pointerX: src.pointerX !== undefined ? Math.round(src.pointerX + 400) : undefined,
        pointerY: src.pointerY !== undefined ? Math.round(src.pointerY + 400) : undefined,
      };
      commitProject((prev) => ({
        ...prev,
        photos: [...(prev.photos ?? []), copy],
      }));
      set({
        selectedPhotoId: copy.id,
        selectedItemIds: [],
        selectedDimensionId: null,
        selectedAnnotationId: null,
        selectedPolygonIds: [],
      });
    },
  };
}
