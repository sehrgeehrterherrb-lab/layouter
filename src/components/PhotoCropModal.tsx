import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crop, RotateCcw, RotateCw, Undo2, X, Check } from 'lucide-react';
import type { PhotoCropNormalized, PlanPhoto } from '../types/layout';
import { rotatePhotoDataUrl90 } from '../utils/photoUtils';

interface PhotoCropModalProps {
  photo: PlanPhoto;
  dataUrl: string;
  onApplyCrop: (crop: PhotoCropNormalized | undefined, newWidthMm: number, newHeightMm: number) => void;
  onReplaceRotatedAsset: (newDataUrl: string, newWidthMm: number, newHeightMm: number) => void;
  onClose: () => void;
}

const MIN_CROP = 0.08;

/**
 * Vollbild-Modal (per React-Portal in document.body!) zum Zuschneiden und 90°-Drehen eines Fotos.
 */
export const PhotoCropModal: React.FC<PhotoCropModalProps> = ({
  photo,
  dataUrl,
  onApplyCrop,
  onReplaceRotatedAsset,
  onClose,
}) => {
  const [crop, setCrop] = useState<PhotoCropNormalized>(
    photo.crop ?? { x: 0, y: 0, width: 1, height: 1 },
  );
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [busyRotate, setBusyRotate] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const startDrag = (
    mode: 'move' | 'tl' | 'tr' | 'bl' | 'br',
    e: React.MouseEvent,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const box = stageRef.current?.getBoundingClientRect();
    if (!box || box.width < 10 || box.height < 10) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startCrop = { ...crop };

    const onMove = (ev: MouseEvent) => {
      const dx = (ev.clientX - startClientX) / box.width;
      const dy = (ev.clientY - startClientY) / box.height;

      if (mode === 'move') {
        const nx = Math.max(0, Math.min(1 - startCrop.width, startCrop.x + dx));
        const ny = Math.max(0, Math.min(1 - startCrop.height, startCrop.y + dy));
        setCrop({ ...startCrop, x: nx, y: ny });
        return;
      }

      let x1 = startCrop.x;
      let y1 = startCrop.y;
      let x2 = startCrop.x + startCrop.width;
      let y2 = startCrop.y + startCrop.height;

      if (mode === 'tl' || mode === 'bl') {
        x1 = Math.max(0, Math.min(x2 - MIN_CROP, startCrop.x + dx));
      }
      if (mode === 'tr' || mode === 'br') {
        x2 = Math.min(1, Math.max(x1 + MIN_CROP, startCrop.x + startCrop.width + dx));
      }
      if (mode === 'tl' || mode === 'tr') {
        y1 = Math.max(0, Math.min(y2 - MIN_CROP, startCrop.y + dy));
      }
      if (mode === 'bl' || mode === 'br') {
        y2 = Math.min(1, Math.max(y1 + MIN_CROP, startCrop.y + startCrop.height + dy));
      }

      setCrop({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleApply = () => {
    const isFull =
      crop.x <= 0.005 && crop.y <= 0.005 && crop.width >= 0.995 && crop.height >= 0.995;
    const targetCrop = isFull ? undefined : crop;

    // Welt-Seitenverhältnis an den neuen Ausschnitt anpassen (Breite grob stabil halten)
    const croppedPxW = imgSize.w * crop.width;
    const croppedPxH = imgSize.h * crop.height;
    const newAspect = croppedPxW / Math.max(1, croppedPxH);
    const baseLong = Math.max(photo.width, photo.height);
    const newW = newAspect >= 1 ? baseLong : Math.max(250, Math.round(baseLong * newAspect));
    const newH = newAspect >= 1 ? Math.max(250, Math.round(baseLong / newAspect)) : baseLong;

    onApplyCrop(targetCrop, Math.round(newW), Math.round(newH));
    onClose();
  };

  const handleRotate90 = async (dir: 'cw' | 'ccw') => {
    setBusyRotate(true);
    try {
      const res = await rotatePhotoDataUrl90(dataUrl, dir);
      onReplaceRotatedAsset(res.dataUrl, photo.height, photo.width);
      setCrop({ x: 0, y: 0, width: 1, height: 1 });
    } finally {
      setBusyRotate(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] rounded-xl bg-white border-2 border-neutral-300 shadow-2xl overflow-hidden flex flex-col">
        {/* Kopfzeile */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-neutral-900 text-white border-b-2 border-[#FFCC00]">
          <div className="flex items-center gap-2">
            <Crop className="w-4 h-4 text-[#FFCC00]" />
            <h2 className="text-sm font-bold">Foto zuschneiden &amp; ausrichten</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-neutral-800 text-neutral-300 hover:text-white"
            title="Schließen (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interaktive Crop-Vorschau */}
        <div className="flex-1 min-h-0 bg-neutral-900/95 p-5 flex items-center justify-center overflow-auto">
          <div
            ref={stageRef}
            className="relative inline-block select-none max-w-full max-h-[60vh]"
          >
            <img
              src={dataUrl}
              alt="Foto-Vorschau"
              draggable={false}
              onLoad={(e) => {
                setImgSize({
                  w: e.currentTarget.naturalWidth || 1,
                  h: e.currentTarget.naturalHeight || 1,
                });
              }}
              className="block max-w-full max-h-[58vh] w-auto h-auto pointer-events-none"
            />

            {/* Abgedunkelte Bereiche außerhalb des Zuschnitts */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: 'rgba(15, 23, 42, 0.58)',
                clipPath: `polygon(
                  0% 0%, 100% 0%, 100% 100%, 0% 100%,
                  0% ${crop.y * 100}%,
                  ${crop.x * 100}% ${crop.y * 100}%,
                  ${crop.x * 100}% ${(crop.y + crop.height) * 100}%,
                  ${(crop.x + crop.width) * 100}% ${(crop.y + crop.height) * 100}%,
                  ${(crop.x + crop.width) * 100}% ${crop.y * 100}%,
                  0% ${crop.y * 100}%
                )`,
              }}
            />

            {/* Ziehbarer Zuschnitt-Rahmen */}
            <div
              onMouseDown={(e) => startDrag('move', e)}
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
              }}
              className="absolute border-2 border-[#FFCC00] cursor-move shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
            >
              {/* Drittel-Hilfslinien */}
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none opacity-40">
                <div className="border-r border-b border-white/70" />
                <div className="border-r border-b border-white/70" />
                <div className="border-b border-white/70" />
                <div className="border-r border-b border-white/70" />
                <div className="border-r border-b border-white/70" />
                <div className="border-b border-white/70" />
                <div className="border-r border-white/70" />
                <div className="border-r border-white/70" />
                <div />
              </div>

              {/* 4 Eckgriffe */}
              {(
                [
                  ['tl', '-top-2 -left-2 cursor-nwse-resize'],
                  ['tr', '-top-2 -right-2 cursor-nesw-resize'],
                  ['bl', '-bottom-2 -left-2 cursor-nesw-resize'],
                  ['br', '-bottom-2 -right-2 cursor-nwse-resize'],
                ] as const
              ).map(([corner, posCls]) => (
                <div
                  key={corner}
                  onMouseDown={(e) => startDrag(corner, e)}
                  className={`absolute w-4 h-4 rounded-xs bg-[#FFCC00] border-2 border-neutral-900 shadow-xs ${posCls}`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Aktionsleiste */}
        <div className="px-4 py-3 bg-neutral-100 border-t border-neutral-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busyRotate}
              onClick={() => void handleRotate90('ccw')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white hover:bg-neutral-200 border border-neutral-300 text-xs font-medium text-neutral-800 disabled:opacity-40"
              title="Foto um 90° gegen den Uhrzeigersinn drehen"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              90° links
            </button>
            <button
              type="button"
              disabled={busyRotate}
              onClick={() => void handleRotate90('cw')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white hover:bg-neutral-200 border border-neutral-300 text-xs font-medium text-neutral-800 disabled:opacity-40"
              title="Foto um 90° im Uhrzeigersinn drehen"
            >
              <RotateCw className="w-3.5 h-3.5" />
              90° rechts
            </button>
            <button
              type="button"
              onClick={() => setCrop({ x: 0, y: 0, width: 1, height: 1 })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white hover:bg-neutral-200 border border-neutral-300 text-xs font-medium text-neutral-700"
              title="Komplettes Originalbild wiederherstellen"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Zuschnitt zurücksetzen
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-neutral-600 hover:bg-neutral-200"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-[#FFCC00] text-xs font-bold shadow-xs"
            >
              <Check className="w-3.5 h-3.5" />
              Zuschnitt übernehmen
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
