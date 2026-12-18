/**
 * Hilfsfunktionen zum Komprimieren, Skalieren und Verarbeiten von Referenzfotos,
 * damit `.layouter`-Archive kompakt bleiben und Undo/Redo keine Megabyte-Blobs bewegt.
 */

export interface CompressedPhotoResult {
  dataUrl: string;
  widthPx: number;
  heightPx: number;
}

const DEFAULT_MAX_EDGE_PX = 1280;
const DEFAULT_JPEG_QUALITY = 0.82;

/**
 * Berechnet die zielskalierten Pixelmaße unter Beibehaltung des Seitenverhältnisses.
 */
export function computeFitDimensions(
  srcW: number,
  srcH: number,
  maxEdgePx = DEFAULT_MAX_EDGE_PX,
): { width: number; height: number } {
  if (srcW <= 0 || srcH <= 0) return { width: 1, height: 1 };
  const longest = Math.max(srcW, srcH);
  if (longest <= maxEdgePx) {
    return { width: Math.round(srcW), height: Math.round(srcH) };
  }
  const ratio = maxEdgePx / longest;
  return {
    width: Math.max(1, Math.round(srcW * ratio)),
    height: Math.max(1, Math.round(srcH * ratio)),
  };
}

/**
 * Berechnet eine sinnvolle initiale Weltgröße (in mm) für ein neu eingefügtes Foto
 * anhand der aktuellen Viewport-Größe, damit das Foto sofort gut sichtbar platziert wird.
 */
export function computeInitialPhotoSizeMm(
  imgWidthPx: number,
  imgHeightPx: number,
  targetLongSideMm = 3200,
): { widthMm: number; heightMm: number } {
  const safeW = Math.max(1, imgWidthPx);
  const safeH = Math.max(1, imgHeightPx);
  const aspect = safeW / safeH;
  if (aspect >= 1) {
    return {
      widthMm: Math.round(targetLongSideMm),
      heightMm: Math.max(300, Math.round(targetLongSideMm / aspect)),
    };
  }
  return {
    widthMm: Math.max(300, Math.round(targetLongSideMm * aspect)),
    heightMm: Math.round(targetLongSideMm),
  };
}

/**
 * Liest eine Bild-Datei (oder Clipboard-Blob), skaliert sie clientseitig auf max. `maxEdgePx`
 * herunter und komprimiert sie als kompaktes JPEG (bzw. PNG bei Transparenzbedarf).
 */
export async function compressPhotoFile(
  file: Blob,
  maxEdgePx = DEFAULT_MAX_EDGE_PX,
  jpegQuality = DEFAULT_JPEG_QUALITY,
): Promise<CompressedPhotoResult> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Bilddatei konnte nicht gelesen werden'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Bild konnte nicht dekodiert werden'));
    el.src = rawDataUrl;
  });

  const { width, height } = computeFitDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    maxEdgePx,
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: rawDataUrl, widthPx: width, heightPx: height };
  }

  // Weißer Hintergrund für saubere JPEG-Kompression (auch bei transparenten Screenshots/PNGs)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const compressedUrl = canvas.toDataURL('image/jpeg', jpegQuality);
  return {
    dataUrl: compressedUrl,
    widthPx: width,
    heightPx: height,
  };
}

/**
 * Dreht eine bestehende Bild-Data-URL um 90° im oder gegen den Uhrzeigersinn (für Crop-Dialog).
 */
export async function rotatePhotoDataUrl90(
  dataUrl: string,
  direction: 'cw' | 'ccw',
): Promise<CompressedPhotoResult> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Bild konnte nicht geladen werden'));
    el.src = dataUrl;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(direction === 'cw' ? Math.PI / 2 : -Math.PI / 2);
  ctx.drawImage(img, -w / 2, -h / 2);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.86),
    widthPx: canvas.width,
    heightPx: canvas.height,
  };
}
