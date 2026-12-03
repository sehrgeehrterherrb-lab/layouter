import React, { useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  ExternalLink,
  PanelLeft,
  PanelRight,
  Monitor,
  ArrowLeftToLine,
} from 'lucide-react';
import { useWorkspaceLayout, type PanelId } from '../store/useWorkspaceLayout';
import { useExternalWindow } from './ExternalPanelsWindow';

export type PanelTone = 'indigo' | 'amber' | 'emerald' | 'rose' | 'violet' | 'sky' | 'stone';

const TONE_STYLES: Record<
  PanelTone,
  {
    wrapper: string;
    header: string;
    title: string;
    iconBtn: string;
    body: string;
  }
> = {
  indigo: {
    wrapper: 'border-amber-400/90 bg-white/95 shadow-xs',
    header: 'bg-[#FFCC00] border-b border-amber-500/70 hover:bg-[#f5c400]',
    title: 'text-neutral-900',
    iconBtn: 'text-neutral-800 hover:bg-black/10',
    body: 'bg-white/95',
  },
  amber: {
    wrapper: 'border-amber-400/90 bg-white/95 shadow-xs',
    header: 'bg-[#FFCC00] border-b border-amber-500/70 hover:bg-[#f5c400]',
    title: 'text-neutral-900',
    iconBtn: 'text-neutral-800 hover:bg-black/10',
    body: 'bg-white/95',
  },
  sky: {
    wrapper: 'border-neutral-700/80 bg-white/95 shadow-xs',
    header: 'bg-neutral-800 border-b-2 border-[#D40511] hover:bg-neutral-700',
    title: 'text-white',
    iconBtn: 'text-neutral-200 hover:bg-white/15',
    body: 'bg-white/95',
  },
  emerald: {
    wrapper: 'border-neutral-400/80 bg-white/95 shadow-xs',
    header: 'bg-neutral-800 border-b border-neutral-700 hover:bg-neutral-700',
    title: 'text-white',
    iconBtn: 'text-neutral-300 hover:bg-white/15',
    body: 'bg-white/95',
  },
  rose: {
    wrapper: 'border-neutral-400/80 bg-white/95 shadow-xs',
    header: 'bg-neutral-800 border-b border-neutral-700 hover:bg-neutral-700',
    title: 'text-white',
    iconBtn: 'text-neutral-300 hover:bg-white/15',
    body: 'bg-white/95',
  },
  violet: {
    wrapper: 'border-neutral-400/80 bg-white/95 shadow-xs',
    header: 'bg-neutral-800 border-b border-neutral-700 hover:bg-neutral-700',
    title: 'text-white',
    iconBtn: 'text-neutral-300 hover:bg-white/15',
    body: 'bg-white/95',
  },
  stone: {
    wrapper: 'border-neutral-400/80 bg-white/95 shadow-xs',
    header: 'bg-neutral-800 border-b border-neutral-700 hover:bg-neutral-700',
    title: 'text-white',
    iconBtn: 'text-neutral-300 hover:bg-white/15',
    body: 'bg-neutral-50/95',
  },
};

export const PANEL_DRAG_MIME = 'application/x-layouter-panel-id';

interface PanelBoxProps {
  panelId: PanelId;
  title: string;
  icon?: React.ReactNode;
  tone: PanelTone;
  /** Wenn true wird, klappt sich das Panel automatisch auf */
  autoOpenWhen?: boolean;
  headerRight?: React.ReactNode;
  /** Wenn true, nimmt der Bereich im angedockten & geöffneten Zustand freien Flex-Platz ein */
  growWhenOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const PanelBox: React.FC<PanelBoxProps> = ({
  panelId,
  title,
  icon,
  tone,
  autoOpenWhen = false,
  headerRight,
  growWhenOpen = false,
  className = '',
  children,
}) => {
  const cfg = useWorkspaceLayout((s) => s.panels[panelId]);
  const floatingZOrder = useWorkspaceLayout((s) => s.floatingZOrder);
  const externalPanelIds = useWorkspaceLayout((s) => s.externalPanelIds);
  const togglePanelOpen = useWorkspaceLayout((s) => s.togglePanelOpen);
  const setPanelOpen = useWorkspaceLayout((s) => s.setPanelOpen);
  const floatPanel = useWorkspaceLayout((s) => s.floatPanel);
  const movePanelToDock = useWorkspaceLayout((s) => s.movePanelToDock);
  const updateFloatingRect = useWorkspaceLayout((s) => s.updateFloatingRect);
  const bringFloatingToFront = useWorkspaceLayout((s) => s.bringFloatingToFront);
  const setDraggingPanelId = useWorkspaceLayout((s) => s.setDraggingPanelId);
  const { popOutPanel, returnPanel } = useExternalWindow();

  const styles = TONE_STYLES[tone];
  const isExternal = externalPanelIds.includes(panelId);
  const isFloating = !isExternal && cfg.dock === 'floating';
  const open = cfg.open;

  useEffect(() => {
    if (autoOpenWhen) setPanelOpen(panelId, true);
  }, [autoOpenWhen, panelId, setPanelOpen]);

  // Frei verschiebbares schwebendes Fenster (Mouse Drag an Titelleiste)
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);
  const startFloatingDrag = (e: React.MouseEvent) => {
    if (!isFloating || e.button !== 0) return;
    e.preventDefault();
    bringFloatingToFront(panelId);
    dragOffsetRef.current = { dx: e.clientX - cfg.x, dy: e.clientY - cfg.y };

    const onMove = (ev: MouseEvent) => {
      if (!dragOffsetRef.current) return;
      updateFloatingRect(panelId, {
        x: ev.clientX - dragOffsetRef.current.dx,
        y: ev.clientY - dragOffsetRef.current.dy,
      });
    };
    const onUp = () => {
      dragOffsetRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Größenänderung unten rechts im schwebenden Zustand
  const startFloatingResize = (e: React.MouseEvent) => {
    if (!isFloating || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    bringFloatingToFront(panelId);
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = cfg.width;
    const startH = cfg.height;

    const onMove = (ev: MouseEvent) => {
      updateFloatingRect(panelId, {
        width: startW + (ev.clientX - startX),
        height: startH + (ev.clientY - startY),
      });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const zIndex = isFloating ? 30 + Math.max(0, floatingZOrder.indexOf(panelId)) : undefined;

  return (
    <section
      onMouseDown={() => {
        if (isFloating) bringFloatingToFront(panelId);
      }}
      style={
        isFloating
          ? {
              position: 'fixed',
              left: `${cfg.x}px`,
              top: `${cfg.y}px`,
              width: `${cfg.width}px`,
              height: open ? `${cfg.height}px` : 'auto',
              zIndex,
            }
          : undefined
      }
      className={`rounded-lg border-2 overflow-hidden flex flex-col backdrop-blur-[2px] ${
        styles.wrapper
      } ${
        isFloating
          ? 'shadow-2xl ring-1 ring-slate-900/10'
          : open && growWhenOpen
            ? 'flex-1 min-h-0'
            : 'shrink-0'
      } ${className}`}
    >
      {/* Titelleiste: Drag-Griff für Dock-Tausch ODER freies Verschieben im Floating-Modus */}
      <div
        draggable={!isFloating && !isExternal}
        onDragStart={(e) => {
          if (isFloating || isExternal) return;
          e.dataTransfer.setData(PANEL_DRAG_MIME, panelId);
          e.dataTransfer.effectAllowed = 'move';
          setDraggingPanelId(panelId);
        }}
        onDragEnd={() => setDraggingPanelId(null)}
        onMouseDown={isFloating ? startFloatingDrag : undefined}
        className={`flex items-center justify-between gap-1 px-2 py-1.5 select-none transition-colors ${
          styles.header
        } ${!open ? 'border-b-0' : ''} ${
          isExternal
            ? ''
            : isFloating
              ? 'cursor-move'
              : 'cursor-grab active:cursor-grabbing'
        }`}
        title={
          isExternal
            ? 'Im 2.-Monitor-Fenster · Klick auf Zurück-Icon holt Panel ins Hauptfenster'
            : isFloating
              ? 'Ziehen zum Verschieben · Andocken über die Icons rechts'
              : 'Ziehen zum Verschieben (links/rechts/Reihenfolge) oder auf den Plan ziehen zum Abdocken'
        }
      >
        <div className={`flex items-center gap-1 min-w-0 flex-1 ${styles.title}`}>
          {!isExternal && <GripVertical className="w-3.5 h-3.5 shrink-0 opacity-45" />}
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => togglePanelOpen(panelId)}
            className="flex items-center gap-1 font-semibold text-xs tracking-wide min-w-0 flex-1 text-left"
          >
            {open ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-75" />
            )}
            {icon && <span className="shrink-0">{icon}</span>}
            <span className="truncate">{title}</span>
          </button>
        </div>

        <div
          className="shrink-0 flex items-center gap-0.5"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {headerRight}

          {/* 2.-Monitor-Fenster / Abdocken / Links- oder Rechts-Andocken */}
          {isExternal ? (
            <button
              type="button"
              onClick={() => returnPanel(panelId)}
              className={`p-1 rounded opacity-80 hover:opacity-100 ${styles.iconBtn}`}
              title="Zurück ins Hauptfenster docken"
            >
              <ArrowLeftToLine className="w-3 h-3" />
            </button>
          ) : isFloating ? (
            <>
              <button
                type="button"
                onClick={() => movePanelToDock(panelId, 'left')}
                className={`p-1 rounded ${styles.iconBtn}`}
                title="Links andocken"
              >
                <PanelLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => movePanelToDock(panelId, 'right')}
                className={`p-1 rounded ${styles.iconBtn}`}
                title="Rechts andocken"
              >
                <PanelRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => popOutPanel(panelId)}
                className={`p-1 rounded opacity-75 hover:opacity-100 ${styles.iconBtn}`}
                title="In 2. Fenster (Monitor 2) auslagern"
              >
                <Monitor className="w-3 h-3" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => popOutPanel(panelId)}
                className={`p-1 rounded opacity-75 hover:opacity-100 ${styles.iconBtn}`}
                title="In 2. Fenster (Monitor 2) auslagern"
              >
                <Monitor className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => floatPanel(panelId)}
                className={`p-1 rounded opacity-75 hover:opacity-100 ${styles.iconBtn}`}
                title="Fenster abdocken (frei verschiebbar)"
              >
                <ExternalLink className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      </div>

      {open && (
        <div className={`flex-1 min-h-0 flex flex-col relative ${styles.body}`}>
          {children}
          {/* Resize-Ecke im schwebenden Zustand */}
          {isFloating && (
            <div
              onMouseDown={startFloatingResize}
              className="absolute bottom-0 right-0 w-3.5 h-3.5 cursor-nwse-resize flex items-end justify-end p-0.5 opacity-60 hover:opacity-100"
              title="Größe anpassen"
            >
              <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 text-slate-600">
                <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.6" />
              </svg>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
