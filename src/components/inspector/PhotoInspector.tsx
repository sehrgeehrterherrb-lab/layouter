import React, { useState } from 'react';
import {
  Copy,
  Crop,
  Image as ImageIcon,
  MapPin,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type { PlanPhoto } from '../../types/layout';
import type { LayerSelectOption } from '../../utils/layerTree';
import { useLayoutStore } from '../../store/useLayoutStore';
import { formatSmartMm } from '../../utils/units';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { DecimalInput } from '../DecimalInput';
import { LayerSelectOptions } from '../LayerSelectOptions';
import { PhotoCropModal } from '../PhotoCropModal';

interface PhotoInspectorProps {
  photo: PlanPhoto;
  dataUrl: string | undefined;
  layerSelectOptions: LayerSelectOption[];
}

export const PhotoInspector: React.FC<PhotoInspectorProps> = ({
  photo,
  dataUrl,
  layerSelectOptions,
}) => {
  const [cropModalOpen, setCropModalOpen] = useState(false);

  const updatePhoto = useLayoutStore((s) => s.updatePhoto);
  const replacePhotoAsset = useLayoutStore((s) => s.replacePhotoAsset);
  const duplicatePhoto = useLayoutStore((s) => s.duplicatePhoto);
  const deletePhoto = useLayoutStore((s) => s.deletePhoto);

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-white/95 border border-sky-200 p-2.5 flex items-center gap-2.5">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={photo.caption || 'Foto'}
            className="w-12 h-12 rounded object-cover border border-slate-300 shrink-0"
          />
        ) : (
          <div className="w-12 h-12 rounded bg-slate-100 border border-slate-300 flex items-center justify-center shrink-0">
            <ImageIcon className="w-5 h-5 text-slate-400" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
            Referenzfoto
          </div>
          <div className="text-xs font-semibold text-slate-900 truncate">
            {photo.caption?.trim() || 'Ohne Bildunterschrift'}
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            {formatSmartMm(photo.width)} × {formatSmartMm(photo.height)}
          </div>
        </div>
      </div>

      {dataUrl && (
        <button
          type="button"
          onClick={() => setCropModalOpen(true)}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-[#FFCC00] text-xs font-semibold shadow-2xs"
        >
          <Crop className="w-3.5 h-3.5" />
          Foto zuschneiden &amp; 90° drehen
        </button>
      )}

      {/* Bildunterschrift */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-slate-700">
          Bildunterschrift (optional)
        </label>
        <input
          type="text"
          value={photo.caption ?? ''}
          onChange={(e) =>
            updatePhoto(photo.id, { caption: e.target.value || undefined }, false)
          }
          placeholder="z. B. Montagehöhe Ladestation 1,40 m"
          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs focus:border-sky-600 focus:outline-none"
        />
      </div>

      {/* Breite & Höhe in Metern */}
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className="block text-[11px] text-slate-600 mb-0.5">Breite (m)</label>
          <DecimalInput
            value={photo.width / 1000}
            min={0.2}
            step={0.1}
            decimals={2}
            onChangeValue={(m) => {
              const aspect = photo.width / Math.max(1, photo.height);
              const newW = Math.min(50000, Math.round(m * 1000));
              updatePhoto(photo.id, {
                width: newW,
                height: Math.max(200, Math.round(newW / aspect)),
              });
            }}
            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-600 mb-0.5">Höhe (m)</label>
          <DecimalInput
            value={photo.height / 1000}
            min={0.2}
            step={0.1}
            decimals={2}
            onChangeValue={(m) => {
              const aspect = photo.width / Math.max(1, photo.height);
              const newH = Math.min(50000, Math.round(m * 1000));
              updatePhoto(photo.id, {
                height: newH,
                width: Math.max(200, Math.round(newH * aspect)),
              });
            }}
            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
          />
        </div>
      </div>

      {/* Drehung */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-slate-700">Drehung (°)</label>
        <div className="flex items-center gap-1">
          <DecimalInput
            value={photo.rotation}
            step={5}
            decimals={1}
            onChangeValue={(deg) => updatePhoto(photo.id, { rotation: deg })}
            className="flex-1 min-w-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
          />
          <button
            type="button"
            onClick={() =>
              updatePhoto(photo.id, { rotation: photo.rotation - 90 })
            }
            className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100"
            title="90° links drehen"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              updatePhoto(photo.id, { rotation: photo.rotation + 90 })
            }
            className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100"
            title="90° rechts drehen"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Deckkraft */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs text-slate-700">
          <span>Deckkraft</span>
          <span className="font-mono text-[11px]">
            {Math.round((photo.opacity ?? 1) * 100)} %
          </span>
        </div>
        <input
          type="range"
          min={20}
          max={100}
          value={Math.round((photo.opacity ?? 1) * 100)}
          onChange={(e) =>
            updatePhoto(photo.id, { opacity: Number(e.target.value) / 100 }, false)
          }
          className="w-full accent-sky-700"
        />
      </div>

      {/* Zeiger-Pfeil & Rahmen */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(photo.hasPointer)}
            onChange={(e) => {
              const enable = e.target.checked;
              updatePhoto(photo.id, {
                hasPointer: enable,
                pointerX:
                  enable && photo.pointerX === undefined
                    ? Math.round(photo.x - photo.width * 0.6)
                    : photo.pointerX,
                pointerY:
                  enable && photo.pointerY === undefined
                    ? Math.round(photo.y + photo.height * 0.7)
                    : photo.pointerY,
              });
            }}
            className="accent-sky-700"
          />
          <MapPin className="w-3.5 h-3.5 text-red-600" />
          Zeiger-Pfeil
        </label>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-slate-600">Rahmen</span>
          <ColorPickerPopover
            value={photo.borderColor ?? '#334155'}
            onChange={(c) =>
              updatePhoto(photo.id, { borderColor: c, borderWidth: 2 })
            }
            size="sm"
            title="Rahmenfarbe des Fotos"
          />
        </div>
      </div>

      {/* Ebene */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-slate-700">Ebene</label>
        <select
          value={photo.layerId}
          onChange={(e) => updatePhoto(photo.id, { layerId: e.target.value })}
          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
        >
          <LayerSelectOptions options={layerSelectOptions} />
        </select>
      </div>

      {/* Aktionen */}
      <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-200">
        <button
          type="button"
          onClick={() => duplicatePhoto(photo.id)}
          className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-slate-100 border border-slate-300 text-slate-800"
        >
          <Copy className="w-3.5 h-3.5" />
          Duplizieren
        </button>
        <button
          type="button"
          onClick={() => deletePhoto(photo.id)}
          className="inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-300 text-red-700"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Löschen
        </button>
      </div>

      {cropModalOpen && dataUrl && (
        <PhotoCropModal
          photo={photo}
          dataUrl={dataUrl}
          onApplyCrop={(crop, newWidthMm, newHeightMm) => {
            updatePhoto(photo.id, {
              crop,
              width: newWidthMm,
              height: newHeightMm,
            });
          }}
          onReplaceRotatedAsset={(newDataUrl, newWidthMm, newHeightMm) => {
            replacePhotoAsset(photo.id, newDataUrl, newWidthMm, newHeightMm);
          }}
          onClose={() => setCropModalOpen(false)}
        />
      )}
    </div>
  );
};
