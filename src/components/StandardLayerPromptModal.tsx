import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Layers, X } from 'lucide-react';
import { useLayoutStore } from '../store/useLayoutStore';

export const StandardLayerPromptModal: React.FC = () => {
  const prompt = useLayoutStore((s) => s.pendingStandardLayerPrompt);
  const dismiss = useLayoutStore((s) => s.dismissStandardLayerPrompt);

  useEffect(() => {
    if (!prompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismiss, prompt]);

  if (!prompt) return null;

  const content = (
    <div
      className="fixed inset-0 z-[100] bg-neutral-900/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div className="bg-white rounded-xl shadow-2xl border-2 border-neutral-300 w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 bg-[#FFCC00] border-b border-amber-500/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-neutral-900 text-[#FFCC00] flex items-center justify-center shrink-0">
              <Layers className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-sm font-bold text-neutral-950">
              {prompt.mode === 'special-layer-guard'
                ? 'Unpassende Ebene aktiv'
                : 'Standardebene wechseln?'}
            </h3>
          </div>
          <button
            type="button"
            onClick={dismiss}
            className="p-1 rounded text-neutral-900 hover:bg-black/10"
            title="Abbrechen (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 text-xs text-neutral-700 leading-relaxed space-y-2">
          {prompt.mode === 'special-layer-guard' ? (
            <>
              <p>
                Die aktive Ebene{' '}
                <strong className="text-neutral-950">„{prompt.currentLayerName}“</strong> ist
                eigentlich für <strong className="text-neutral-950">{prompt.actionLabel}</strong>{' '}
                vorgesehen.
              </p>
              <p>
                {prompt.standardLayerName ? (
                  <>
                    Möchten Sie auf{' '}
                    <span className="font-semibold text-neutral-900">
                      „{prompt.standardLayerName}“
                    </span>{' '}
                    wechseln (Ampel auf Grün) oder trotzdem hier fortfahren?
                  </>
                ) : (
                  <>
                    Bitte wählen Sie zuerst eine andere Ebene über die Ampel aus – oder fahren Sie
                    bewusst hier fort.
                  </>
                )}
              </p>
            </>
          ) : (
            <>
              <p>
                In der Variante <strong className="text-neutral-950">{prompt.variantName}</strong>{' '}
                existiert eine Standardebene für{' '}
                <strong className="text-neutral-950">{prompt.actionLabel}</strong> (
                <span className="font-semibold text-neutral-900">„{prompt.standardLayerName}“</span>
                ).
              </p>
              <p>
                Wollen Sie diese Ebene aktivieren (Ampel auf Grün) oder in der aktuell aktiven Ebene{' '}
                <span className="font-semibold text-neutral-900">„{prompt.currentLayerName}“</span>{' '}
                fortfahren?
              </p>
            </>
          )}
        </div>

        <div className="px-4 py-3 bg-neutral-50 border-t border-neutral-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={prompt.onContinueHere}
            className="px-3 py-1.5 rounded-md border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-medium text-neutral-800"
          >
            {prompt.mode === 'special-layer-guard' ? 'Trotzdem hier fortfahren' : 'Hier fortfahren'}
          </button>
          {prompt.onUseStandard ? (
            <button
              type="button"
              onClick={prompt.onUseStandard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-200 ring-1 ring-white/80" />
              {prompt.mode === 'special-layer-guard' && prompt.standardLayerName
                ? `Auf „${prompt.standardLayerName}“ wechseln`
                : 'Standardebene aktivieren'}
            </button>
          ) : (
            <button
              type="button"
              onClick={dismiss}
              className="px-3 py-1.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-[#FFCC00] text-xs font-semibold shadow-2xs"
            >
              Andere Ebene wählen
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
};
