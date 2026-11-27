import * as pdfjsLib from 'pdfjs-dist';
// Worker als Roh-String einbinden -> funktioniert 100 % offline, auf GitHub Pages UND in Single-File-HTML (file://)!
import pdfWorkerCode from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';

let workerBlobUrl: string | null = null;

function ensurePdfWorker(): void {
  if (!workerBlobUrl) {
    const blob = new Blob([pdfWorkerCode], { type: 'text/javascript' });
    workerBlobUrl = URL.createObjectURL(blob);
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerBlobUrl;
  }
}

export interface LoadedPdfHandle {
  fileName: string;
  numPages: number;
  renderPage: (
    pageNumber: number,
    targetMaxPx: number,
  ) => Promise<{ dataUrl: string; widthPx: number; heightPx: number }>;
  destroy: () => void;
}

/**
 * Öffnet eine lokale PDF-Datei im Browser (komplett offline) und erlaubt
 * das Rendern beliebiger Seiten als gestochen scharfes PNG.
 */
export async function loadPdfFile(file: File): Promise<LoadedPdfHandle> {
  ensurePdfWorker();
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdfDoc = await loadingTask.promise;

  return {
    fileName: file.name,
    numPages: pdfDoc.numPages,
    renderPage: async (pageNumber: number, targetMaxPx: number) => {
      const page = await pdfDoc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const maxDim = Math.max(baseViewport.width, baseViewport.height, 1);
      const renderScale = Math.max(0.2, Math.min(5, targetMaxPx / maxDim));
      const viewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas-Kontext nicht verfügbar');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      }).promise;

      return {
        dataUrl: canvas.toDataURL('image/png'),
        widthPx: canvas.width,
        heightPx: canvas.height,
      };
    },
    destroy: () => {
      void loadingTask.destroy();
    },
  };
}

/**
 * Lädt PNG, JPG, WebP oder SVG in eine Data-URL mit verlässlichen Pixelmaßen.
 * Bei SVG ohne explizite width/height wird die viewBox ausgewertet und sauber gerendert.
 */
export async function loadImageOrSvgFile(
  file: File,
): Promise<{ dataUrl: string; widthPx: number; heightPx: number }> {
  const isSvg =
    file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

  if (isSvg) {
    const svgText = await file.text();
    let w = 2000;
    let h = 1400;
    const vbMatch = /viewBox\s*=\s*["']([^"']+)["']/i.exec(svgText);
    if (vbMatch) {
      const nums = vbMatch[1].trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && nums[2] > 0 && nums[3] > 0) {
        const aspect = nums[2] / nums[3];
        if (aspect >= 1) {
          w = 2400;
          h = Math.round(2400 / aspect);
        } else {
          h = 2400;
          w = Math.round(2400 * aspect);
        }
      }
    }

    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(svgBlob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('SVG konnte nicht geladen werden'));
        el.src = blobUrl;
      });

      const finalW = img.naturalWidth > 100 ? Math.min(3200, Math.max(img.naturalWidth, w)) : w;
      const finalH =
        img.naturalWidth > 100 && img.naturalHeight > 100
          ? Math.round((finalW * img.naturalHeight) / img.naturalWidth)
          : h;

      // SVG sauber in hochauflösendes PNG rendern für 100 % Kompatibilität mit Konva & jsPDF
      const canvas = document.createElement('canvas');
      canvas.width = finalW;
      canvas.height = finalH;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, finalW, finalH);
      ctx.drawImage(img, 0, 0, finalW, finalH);
      return {
        dataUrl: canvas.toDataURL('image/png'),
        widthPx: finalW,
        heightPx: finalH,
      };
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  // Standard-Rasterbild (PNG / JPG / WebP)
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Bild konnte nicht dekodiert werden'));
    el.src = dataUrl;
  });

  return {
    dataUrl,
    widthPx: img.naturalWidth,
    heightPx: img.naturalHeight,
  };
}
