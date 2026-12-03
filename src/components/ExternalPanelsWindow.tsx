import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftToLine, Monitor } from 'lucide-react';
import {
  useWorkspaceLayout,
  type PanelId,
  type PanelLayoutConfig,
} from '../store/useWorkspaceLayout';
import { isGrowingPanel } from '../registry/panels';
import { showToast } from '../store/useToastStore';

interface ExternalWindowContextValue {
  popOutPanel: (id: PanelId) => void;
  returnPanel: (id: PanelId) => void;
  toggleAllExternal: (allPanelIds: PanelId[]) => void;
  hasExternalPanels: boolean;
}

const ExternalWindowContext = createContext<ExternalWindowContextValue>({
  popOutPanel: () => {},
  returnPanel: () => {},
  toggleAllExternal: () => {},
  hasExternalPanels: false,
});

export function useExternalWindow(): ExternalWindowContextValue {
  return useContext(ExternalWindowContext);
}

/**
 * Kopiert alle Stylesheets (<link rel="stylesheet"> und <style>) aus dem Hauptfenster
 * in das 2.-Monitor-Popout-Fenster (funktioniert in Vite Dev, GitHub Pages, Offline-HTML & Tauri).
 */
function syncStylesToWindow(targetWin: Window): void {
  const targetHead = targetWin.document.head;
  targetHead.innerHTML = '';

  const charset = targetWin.document.createElement('meta');
  charset.setAttribute('charset', 'UTF-8');
  targetHead.appendChild(charset);

  const title = targetWin.document.createElement('title');
  title.textContent = 'Werkzeuge (Monitor 2) – 2D-Betriebs-Layout-Planer';
  targetHead.appendChild(title);

  document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
    if (node.tagName === 'LINK') {
      const link = node as HTMLLinkElement;
      const cloned = targetWin.document.createElement('link');
      cloned.rel = 'stylesheet';
      cloned.href = link.href; // Immer absolute URL
      targetHead.appendChild(cloned);
    } else if (node.tagName === 'STYLE') {
      const cloned = targetWin.document.createElement('style');
      cloned.textContent = node.textContent;
      targetHead.appendChild(cloned);
    }
  });
}

interface ExternalWindowProviderProps {
  renderPanel: (id: PanelId) => React.ReactNode;
  children: React.ReactNode;
}

export const ExternalWindowProvider: React.FC<ExternalWindowProviderProps> = ({
  renderPanel,
  children,
}) => {
  const panels = useWorkspaceLayout((s) => s.panels);
  const externalPanelIds = useWorkspaceLayout((s) => s.externalPanelIds);
  const sendPanelToExternal = useWorkspaceLayout((s) => s.sendPanelToExternal);
  const returnPanelFromExternal = useWorkspaceLayout((s) => s.returnPanelFromExternal);
  const sendAllPanelsToExternal = useWorkspaceLayout((s) => s.sendAllPanelsToExternal);
  const returnAllPanelsFromExternal = useWorkspaceLayout((s) => s.returnAllPanelsFromExternal);

  const popupRef = useRef<Window | null>(null);
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null);

  const closePopupCleanly = useCallback(() => {
    const win = popupRef.current;
    popupRef.current = null;
    setPortalRoot(null);
    if (win && !win.closed) {
      try {
        win.close();
      } catch {
        // Ignorieren
      }
    }
  }, []);

  /**
   * Öffnet das 2.-Monitor-Fenster synchron im Klick-Handler (damit Pop-up-Blocker es erlauben)
   * oder fokussiert ein bereits offenes Zweitfenster.
   */
  const ensurePopupOpen = useCallback((): boolean => {
    if (popupRef.current && !popupRef.current.closed && portalRoot) {
      popupRef.current.focus();
      return true;
    }

    const win = window.open(
      '',
      'layouter-toolboxes-window',
      'width=760,height=920,left=120,top=50,resizable=yes,scrollbars=yes',
    );
    if (!win) {
      showToast(
        '2. Fenster wurde blockiert',
        'error',
        'Bitte Pop-ups für diese Anwendung zulassen, um Toolboxes auf einen 2. Monitor auszulagern.',
      );
      return false;
    }

    syncStylesToWindow(win);
    win.document.body.innerHTML = '';
    win.document.body.className = 'm-0 h-screen w-screen overflow-hidden bg-slate-200 text-slate-900';

    const container = win.document.createElement('div');
    container.id = 'layouter-external-panels-root';
    container.className = 'h-screen w-screen flex flex-col overflow-hidden';
    win.document.body.appendChild(container);

    const handleUnload = () => {
      if (popupRef.current === win) {
        popupRef.current = null;
        setPortalRoot(null);
        useWorkspaceLayout.getState().returnAllPanelsFromExternal();
      }
    };
    win.addEventListener('beforeunload', handleUnload);

    popupRef.current = win;
    setPortalRoot(container);
    win.focus();
    return true;
  }, [portalRoot]);

  // Wenn keine Panels mehr ausgelagert sind -> Zweitfenster automatisch schließen
  useEffect(() => {
    if (externalPanelIds.length === 0 && popupRef.current) {
      closePopupCleanly();
    }
  }, [closePopupCleanly, externalPanelIds.length]);

  // Wenn das Hauptfenster geschlossen/neu geladen wird -> Zweitfenster sauber mit schließen
  useEffect(() => {
    const onMainUnload = () => {
      if (popupRef.current && !popupRef.current.closed) {
        try {
          popupRef.current.close();
        } catch {
          // Ignorieren
        }
      }
    };
    window.addEventListener('beforeunload', onMainUnload);
    return () => {
      window.removeEventListener('beforeunload', onMainUnload);
      onMainUnload();
    };
  }, []);

  const popOutPanel = useCallback(
    (id: PanelId) => {
      if (!ensurePopupOpen()) return;
      sendPanelToExternal(id);
    },
    [ensurePopupOpen, sendPanelToExternal],
  );

  const returnPanel = useCallback(
    (id: PanelId) => {
      returnPanelFromExternal(id);
    },
    [returnPanelFromExternal],
  );

  const toggleAllExternal = useCallback(
    (allPanelIds: PanelId[]) => {
      if (useWorkspaceLayout.getState().externalPanelIds.length > 0) {
        returnAllPanelsFromExternal();
        closePopupCleanly();
        return;
      }
      if (!ensurePopupOpen()) return;
      sendAllPanelsToExternal(allPanelIds);
    },
    [closePopupCleanly, ensurePopupOpen, returnAllPanelsFromExternal, sendAllPanelsToExternal],
  );

  // Panels im 2. Fenster sauber in 2 Spalten aufteilen (ursprünglich links vs. rechts/floating)
  const externalSet = new Set(externalPanelIds);
  const extLeft = (Object.values(panels) as PanelLayoutConfig[])
    .filter((p) => externalSet.has(p.id) && p.dock === 'left')
    .sort((a, b) => a.order - b.order)
    .map((p) => p.id);
  const extRight = (Object.values(panels) as PanelLayoutConfig[])
    .filter((p) => externalSet.has(p.id) && p.dock !== 'left')
    .sort((a, b) => a.order - b.order)
    .map((p) => p.id);

  const showTwoColumns = extLeft.length > 0 && extRight.length > 0;

  return (
    <ExternalWindowContext.Provider
      value={{
        popOutPanel,
        returnPanel,
        toggleAllExternal,
        hasExternalPanels: externalPanelIds.length > 0,
      }}
    >
      {children}

      {portalRoot &&
        externalPanelIds.length > 0 &&
        createPortal(
          <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-200/95">
            {/* Kompakte Corporate-Kopfzeile des 2.-Monitor-Fensters */}
            <div className="shrink-0 bg-neutral-900 text-white px-3 py-2 border-b-2 border-[#FFCC00] flex items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-[#FFCC00] text-[#D40511] font-extrabold text-[11px] shrink-0">
                  2D
                </span>
                <Monitor className="w-3.5 h-3.5 text-[#FFCC00] shrink-0" />
                <span className="text-xs font-semibold truncate">
                  Werkzeug-Fenster (Monitor 2)
                </span>
                <span className="text-[10px] font-mono text-neutral-400 shrink-0">
                  {externalPanelIds.length} {externalPanelIds.length === 1 ? 'Panel' : 'Panels'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  returnAllPanelsFromExternal();
                  closePopupCleanly();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FFCC00] hover:bg-[#f5c400] text-neutral-950 text-[11px] font-semibold shadow-2xs shrink-0 cursor-pointer"
                title="Alle Toolboxes zurück ins Hauptfenster docken"
              >
                <ArrowLeftToLine className="w-3.5 h-3.5" />
                Alle zurück
              </button>
            </div>

            {/* 1- oder 2-spaltiges Panel-Layout für Monitor 2 */}
            <div
              className={`flex-1 min-h-0 p-2 gap-2 overflow-hidden grid ${
                showTwoColumns ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {extLeft.length > 0 && (
                <div className="flex flex-col gap-2 min-h-0 overflow-y-auto pr-0.5">
                  {extLeft.map((id) => {
                    const shouldGrow = panels[id]?.open && isGrowingPanel(id);
                    return (
                      <div
                        key={id}
                        className={`flex flex-col ${shouldGrow ? 'flex-1 min-h-48' : 'shrink-0'}`}
                      >
                        {renderPanel(id)}
                      </div>
                    );
                  })}
                </div>
              )}

              {extRight.length > 0 && (
                <div className="flex flex-col gap-2 min-h-0 overflow-y-auto pr-0.5">
                  {extRight.map((id) => {
                    const shouldGrow = panels[id]?.open && isGrowingPanel(id);
                    return (
                      <div
                        key={id}
                        className={`flex flex-col ${shouldGrow ? 'flex-1 min-h-48' : 'shrink-0'}`}
                      >
                        {renderPanel(id)}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>,
          portalRoot,
        )}
    </ExternalWindowContext.Provider>
  );
};
