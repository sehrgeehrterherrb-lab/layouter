import type { FloorPlanDisplayMode, FloorPlanEraseOp } from '../types/layout';

export const DEFAULT_FLOORPLAN_BW_THRESHOLD = 185;

export type FloorPlanRenderMode = FloorPlanDisplayMode | 'blueprint';

/**
 * Berechnet den gefilterten RGBA-Pixelwert für einen Grundriss-Pixel.
 * - `color`: unverändert
 * - `grayscale`: gewichtete Luminanz (Rec. 709)
 * - `bw`: Linien-Modus mit weichem Anti-Aliasing-Übergang rund um `bwThreshold`,
 *   sodass helle Raumfüllungen (z. B. Hellblau/Hellgrün) reinweiß werden,
 *   dunkle Architektur-Linien aber gestochen scharf schwarz bleiben.
 * - `blueprint`: Dunkle Linien werden zu strahlendem Weiß/Eisblau, heller Hintergrund
 *   wird transparent, sodass das Blaupausen-Blau sauber durchscheint.
 */
export function filterFloorPlanPixel(
  r: number,
  g: number,
  b: number,
  a: number,
  mode: FloorPlanRenderMode,
  bwThreshold = DEFAULT_FLOORPLAN_BW_THRESHOLD,
): [number, number, number, number] {
  if (mode === 'color' || a === 0) {
    return [r, g, b, a];
  }

  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

  if (mode === 'grayscale') {
    const v = Math.round(lum);
    return [v, v, v, a];
  }

  // Weiche Schwellwert-Rampe [t - 22, t + 10] für saubere Kanten ohne Treppeneffekt
  const lo = Math.max(0, bwThreshold - 22);
  const hi = Math.min(255, bwThreshold + 10);
  const norm = hi > lo ? Math.max(0, Math.min(1, (lum - lo) / (hi - lo))) : lum >= bwThreshold ? 1 : 0;

  if (mode === 'bw') {
    const v = Math.round(norm * 255);
    return [v, v, v, a];
  }

  // 'blueprint': dunkle Linien -> helle weiße/eisblaue Linien, heller Grund -> transparent
  const ink = 1 - norm;
  if (ink <= 0.02) {
    return [226, 242, 255, 0];
  }
  const outAlpha = Math.round((a / 255) * ink * 255);
  return [230, 244, 255, outAlpha];
}

export interface ProcessFloorPlanOptions {
  mode: FloorPlanRenderMode;
  bwThreshold?: number;
  eraserOps?: FloorPlanEraseOp[];
}

/**
 * Erzeugt ein gecachtes Offscreen-Canvas mit zerstörungsfreiem Radiergummi und
 * optionalem Graustufen-, Schwarz-Weiß- oder Blaupausen-Filter.
 * Gibt bei unverändertem Originalbild (color + keine Radierungen) direkt das
 * Original-Image-Element zurück (Zero-Overhead).
 */
export function buildProcessedFloorPlanSource(
  img: HTMLImageElement,
  options: ProcessFloorPlanOptions,
): HTMLImageElement | HTMLCanvasElement {
  const ops = options.eraserOps ?? [];
  const mode = options.mode;
  const threshold = options.bwThreshold ?? DEFAULT_FLOORPLAN_BW_THRESHOLD;

  if (mode === 'color' && ops.length === 0) {
    return img;
  }

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) return img;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: mode !== 'color' });
  if (!ctx) return img;

  // 1. Original-Grundriss zeichnen
  ctx.drawImage(img, 0, 0, w, h);

  // 2. Radier-Operationen in reinem Weiß anwenden (vor dem Filter, damit sie in S/W
  //    weiß bleiben und im Blaupausen-Modus automatisch transparent werden!)
  if (ops.length > 0) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const op of ops) {
      if (op.kind === 'rect') {
        if (op.width > 0 && op.height > 0) {
          ctx.fillRect(op.x, op.y, op.width, op.height);
        }
      } else if (op.kind === 'brush' && op.points.length >= 2) {
        const radius = Math.max(1, op.sizePx / 2);
        if (op.points.length === 2) {
          ctx.beginPath();
          ctx.arc(op.points[0], op.points[1], radius, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.lineWidth = Math.max(2, op.sizePx);
          ctx.beginPath();
          ctx.moveTo(op.points[0], op.points[1]);
          for (let i = 2; i < op.points.length; i += 2) {
            ctx.lineTo(op.points[i], op.points[i + 1]);
          }
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // 3. Pixel-Filter anwenden (falls nicht 'color')
  if (mode !== 'color') {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const [nr, ng, nb, na] = filterFloorPlanPixel(
        data[i],
        data[i + 1],
        data[i + 2],
        data[i + 3],
        mode,
        threshold,
      );
      data[i] = nr;
      data[i + 1] = ng;
      data[i + 2] = nb;
      data[i + 3] = na;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas;
}
