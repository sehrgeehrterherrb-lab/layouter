import type { Project } from '../../types/layout';
import { isLayerEffectivelyVisible } from '../layerTree';

/**
 * Lädt das Grundriss-DataURL-Bild asynchron in ein HTMLImageElement.
 */
export function loadImageAsync(dataUrl: string | undefined): Promise<HTMLImageElement | null> {
  if (!dataUrl) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function loadPhotoImagesAsync(
  project: Project,
): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  const assets = project.photoAssets ?? {};
  const neededIds = new Set<string>();
  for (const ph of project.photos ?? []) {
    if (isLayerEffectivelyVisible(ph.layerId, project.layers) && ph.assetId) {
      neededIds.add(ph.assetId);
    }
  }
  await Promise.all(
    Array.from(neededIds).map(async (assetId) => {
      const dataUrl = assets[assetId];
      if (!dataUrl) return;
      const img = await loadImageAsync(dataUrl);
      if (img) map.set(assetId, img);
    }),
  );
  return map;
}

export function makeSafeFilename(base: string, ext: string): string {
  const clean =
    base
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9äöüß_-]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'stellplan';
  return `${clean}.${ext}`;
}
