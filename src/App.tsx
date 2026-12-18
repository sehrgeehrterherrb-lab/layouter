import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { useLayoutStore } from './store/useLayoutStore';
import {
  useWorkspaceLayout,
  type PanelId,
  type PanelLayoutConfig,
} from './store/useWorkspaceLayout';
import { showToast } from './store/useToastStore';
import { PANEL_DRAG_MIME } from './components/PanelBox';
import { Toolbar } from './components/Toolbar';
import {
  getPanelRegistration,
  isGrowingPanel,
  renderRegisteredPanel,
  type PanelRenderContext,
} from './registry/panels';
import { CanvasStage, type CanvasStageHandle } from './components/CanvasStage';
import { CalibrationModal } from './components/CalibrationModal';
import { SaveToLibraryModal } from './components/SaveToLibraryModal';
import { ExportModal } from './components/ExportModal';
import { ToastHost } from './components/ToastHost';
import { ZspImportModal } from './components/ZspImportModal';
import { ChangelogModal } from './components/ChangelogModal';
import { StandardLayerPromptModal } from './components/StandardLayerPromptModal';
import { ExternalWindowProvider } from './components/ExternalPanelsWindow';
import { TimeMachineBar } from './components/TimeMachineBar';
import { STANDARD_TEMPLATES } from './data/defaultTemplates';
import { compressPhotoFile, computeInitialPhotoSizeMm } from './utils/photoUtils';
import {
  APP_VERSION,
  markChangelogVersionSeen,
  readSeenChangelogVersion,
  shouldShowChangelogOnStartup,
} from './data/changelog';
import { clearCurrentProjectFileHandle } from './utils/storage';
import { type ZspImportResult } from './utils/zspImport';
import {
  isExternalFileDrag,
  loadOpenedFile,
  TEMPLATE_DRAG_MIME,
} from './utils/projectFileLoader';

interface DockColumnProps {
  side: 'left' | 'right';
  width: number;
  panelIds: PanelId[];
  renderPanel: (id: PanelId) => React.ReactNode;
}

const DockColumn: React.FC<DockColumnProps> = ({ side, width, panelIds, renderPanel }) => {
  const panels = useWorkspaceLayout((s) => s.panels);
  const draggingPanelId = useWorkspaceLayout((s) => s.draggingPanelId);
  const movePanelToDock = useWorkspaceLayout((s) => s.movePanelToDock);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const isDragging = draggingPanelId !== null;
  const isEmpty = panelIds.length === 0;

  // Wenn leer und gerade nichts gezogen wird: Spalte schmal ausblenden für maximale Zeichenfläche
  if (isEmpty && !isDragging) {
    return null;
  }

  return (
    <div
      style={{ width: isEmpty ? '88px' : `${width}px` }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(PANEL_DRAG_MIME)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dropIndex === null) setDropIndex(panelIds.length);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDropIndex(null);
        }
      }}
      onDrop={(e) => {
        const panelId = e.dataTransfer.getData(PANEL_DRAG_MIME) as PanelId;
        if (!panelId) return;
        e.preventDefault();
        movePanelToDock(panelId, side, dropIndex ?? panelIds.length);
        setDropIndex(null);
      }}
      className={`shrink-0 flex flex-col gap-1.5 h-full min-h-0 transition-colors rounded-lg ${
        isEmpty && isDragging
          ? 'border-2 border-dashed border-blue-400 bg-blue-100/50 items-center justify-center text-xs font-medium text-blue-800 text-center p-2'
          : isDragging && dropIndex !== null
            ? 'ring-2 ring-blue-400/70'
            : ''
      }`}
    >
      {isEmpty && isDragging ? (
        <span>Hier {side === 'left' ? 'links' : 'rechts'} andocken</span>
      ) : (
        panelIds.map((id, idx) => {
          const shouldGrow = panels[id]?.open && isGrowingPanel(id);
          return (
            <div
              key={id}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(PANEL_DRAG_MIME)) return;
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect();
                const before = e.clientY < rect.top + rect.height / 2;
                setDropIndex(before ? idx : idx + 1);
              }}
              className={`flex flex-col gap-1.5 ${shouldGrow ? 'flex-1 min-h-0' : 'shrink-0'}`}
            >
              {isDragging && dropIndex === idx && (
                <div className="h-1.5 rounded-full bg-blue-500 shrink-0 shadow-xs" />
              )}
              {renderPanel(id)}
              {isDragging && idx === panelIds.length - 1 && dropIndex === panelIds.length && (
                <div className="h-1.5 rounded-full bg-blue-500 shrink-0 shadow-xs" />
              )}
            </div>
          );
        })
      )}
    </div>
  );
};

export const App: React.FC = () => {
  const canvasRef = useRef<CanvasStageHandle>(null);

  const hydrated = useLayoutStore((s) => s.hydrated);
  const initFromStorage = useLayoutStore((s) => s.initFromStorage);
  const loadProject = useLayoutStore((s) => s.loadProject);
  const importLibraryTemplates = useLayoutStore((s) => s.importLibraryTemplates);
  const placeItem = useLayoutStore((s) => s.placeItem);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);
  const duplicateSelection = useLayoutStore((s) => s.duplicateSelection);
  const copySelection = useLayoutStore((s) => s.copySelection);
  const pasteClipboard = useLayoutStore((s) => s.pasteClipboard);
  const deleteSelectedItems = useLayoutStore((s) => s.deleteSelectedItems);
  const deleteDimension = useLayoutStore((s) => s.deleteDimension);
  const selectDimension = useLayoutStore((s) => s.selectDimension);
  const deleteAnnotation = useLayoutStore((s) => s.deleteAnnotation);
  const selectAnnotation = useLayoutStore((s) => s.selectAnnotation);
  const addAnnotation = useLayoutStore((s) => s.addAnnotation);
  const selectPhoto = useLayoutStore((s) => s.selectPhoto);
  const addPhoto = useLayoutStore((s) => s.addPhoto);
  const deletePhoto = useLayoutStore((s) => s.deletePhoto);
  const duplicatePhoto = useLayoutStore((s) => s.duplicatePhoto);
  const toggleTimeMachine = useLayoutStore((s) => s.toggleTimeMachine);
  const tickTimeMachineAutoCheck = useLayoutStore((s) => s.tickTimeMachineAutoCheck);
  const requestStandardLayerAction = useLayoutStore((s) => s.requestStandardLayerAction);
  const requestObjectLayerAction = useLayoutStore((s) => s.requestObjectLayerAction);
  const deleteSelectedPolygons = useLayoutStore((s) => s.deleteSelectedPolygons);
  const selectPolygons = useLayoutStore((s) => s.selectPolygons);
  const duplicateSelectedPolygons = useLayoutStore((s) => s.duplicateSelectedPolygons);
  const placeTemplateAsShapes = useLayoutStore((s) => s.placeTemplateAsShapes);
  const groupSelectedItems = useLayoutStore((s) => s.groupSelectedItems);
  const ungroupSelected = useLayoutStore((s) => s.ungroupSelected);
  const undo = useLayoutStore((s) => s.undo);
  const redo = useLayoutStore((s) => s.redo);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const selectItems = useLayoutStore((s) => s.selectItems);
  const exitGroupEdit = useLayoutStore((s) => s.exitGroupEdit);

  // Flexibles Workspace-Layout
  const leftWidth = useWorkspaceLayout((s) => s.leftWidth);
  const rightWidth = useWorkspaceLayout((s) => s.rightWidth);
  const panels = useWorkspaceLayout((s) => s.panels);
  const externalPanelIds = useWorkspaceLayout((s) => s.externalPanelIds);
  const draggingPanelId = useWorkspaceLayout((s) => s.draggingPanelId);
  const setLeftWidth = useWorkspaceLayout((s) => s.setLeftWidth);
  const setRightWidth = useWorkspaceLayout((s) => s.setRightWidth);
  const floatPanel = useWorkspaceLayout((s) => s.floatPanel);

  const lastInternalCopyAtRef = useRef<number>(0);
  const lastWindowBlurAtRef = useRef<number>(0);

  useEffect(() => {
    void initFromStorage();
  }, [initFromStorage]);

  // Periodischer Hintergrund-Check (60s) für automatische Zeitreise-Stände (nur bei echter Aktivität!)
  useEffect(() => {
    const id = window.setInterval(() => {
      tickTimeMachineAutoCheck();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [tickTimeMachineAutoCheck]);

  const placePhotoBlob = useCallback(
    async (blob: Blob, labelHint?: string) => {
      try {
        const compressed = await compressPhotoFile(blob);
        const { widthMm, heightMm } = computeInitialPhotoSizeMm(
          compressed.widthPx,
          compressed.heightPx,
        );
        requestStandardLayerAction('annotations', 'Referenzfotos', (targetLayerId) => {
          const center = canvasRef.current?.getViewportCenterMm() ?? { x: 2000, y: 2000 };
          addPhoto({
            dataUrl: compressed.dataUrl,
            widthMm,
            heightMm,
            xMm: center.x,
            yMm: center.y,
            caption: labelHint,
            layerId: targetLayerId,
          });
          showToast(
            'Foto eingefügt',
            'success',
            'Über die Eckgriffe skalierbar · Zuschnitt & Zeiger im Inspektor rechts.',
          );
        });
      } catch {
        showToast('Foto konnte nicht verarbeitet werden', 'error');
      }
    },
    [addPhoto, requestStandardLayerAction],
  );

  const handleQuickAddPhoto = useCallback(
    async (file: File) => {
      const baseName = file.name.replace(/\.[^.]+$/, '').trim();
      await placePhotoBlob(file, baseName || undefined);
    },
    [placePhotoBlob],
  );

  // Globales Strg+V Paste-Event (unterstützt SOWOHL interne Kopien ALS AUCH OS-Screenshots wie Win+Shift+S!)
  useEffect(() => {
    const onBlur = () => {
      lastWindowBlurAtRef.current = Date.now();
    };
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (inInput) return;

      const items = Array.from(e.clipboardData?.items ?? []);
      const imgItem = items.find((it) => it.kind === 'file' && it.type.startsWith('image/'));
      const internalClip = useLayoutStore.getState().clipboard;
      const hasInternal = Boolean(
        internalClip && (internalClip.items.length > 0 || internalClip.photo),
      );

      // Wenn ein Screenshot/Bild aus dem Betriebssystem vorliegt und keine neuere interne Kopie existiert -> Foto einfügen
      if (imgItem && (!hasInternal || lastWindowBlurAtRef.current >= lastInternalCopyAtRef.current)) {
        const blob = imgItem.getAsFile();
        if (blob) {
          e.preventDefault();
          void placePhotoBlob(blob);
          return;
        }
      }

      if (hasInternal) {
        e.preventDefault();
        pasteClipboard();
      }
    };

    window.addEventListener('blur', onBlur);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('paste', onPaste);
    };
  }, [pasteClipboard, placePhotoBlob]);

  // Globale Tastenkürzel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (inInput) return;

      const mod = e.ctrlKey || e.metaKey;

      if (e.key === 'Escape') {
        const st = useLayoutStore.getState();
        if (st.timeMachineOpen) {
          toggleTimeMachine(false);
        } else if (st.editingGroupId) {
          exitGroupEdit();
        } else {
          setActiveTool('select');
          selectItems([]);
          selectDimension(null);
          selectAnnotation(null);
          selectPhoto(null);
          selectPolygons([]);
        }
        return;
      }

      if (mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if (mod && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        redo();
        return;
      }

      if (mod && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        lastInternalCopyAtRef.current = Date.now();
        copySelection();
        return;
      }

      if (mod && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        const st = useLayoutStore.getState();
        if (st.selectedPhotoId) {
          duplicatePhoto(st.selectedPhotoId);
        } else if (st.selectedPolygonIds.length > 0 && st.selectedItemIds.length === 0) {
          duplicateSelectedPolygons();
        } else {
          duplicateSelection();
        }
        return;
      }

      if (mod && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        if (e.shiftKey) ungroupSelected();
        else groupSelectedItems();
        return;
      }

      if (!mod && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        rotateSelectionBy(e.shiftKey ? -90 : 90);
        return;
      }

      if (!mod && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        const curTool = useLayoutStore.getState().activeTool;
        setActiveTool(curTool === 'ruler' ? 'select' : 'ruler');
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        const state = useLayoutStore.getState();
        // Während des Polygon-Zeichnens nimmt Backspace im Canvas den letzten Punkt zurück
        if (state.activeTool === 'polygon') return;
        e.preventDefault();
        if (state.selectedPhotoId) {
          deletePhoto(state.selectedPhotoId);
        } else if (state.selectedAnnotationId) {
          deleteAnnotation(state.selectedAnnotationId);
        } else if (state.selectedDimensionId) {
          deleteDimension(state.selectedDimensionId);
        } else {
          if (state.selectedPolygonIds.length > 0) deleteSelectedPolygons();
          if (state.selectedItemIds.length > 0) deleteSelectedItems();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    copySelection,
    deleteAnnotation,
    deleteDimension,
    deletePhoto,
    deleteSelectedItems,
    deleteSelectedPolygons,
    duplicatePhoto,
    duplicateSelectedPolygons,
    duplicateSelection,
    exitGroupEdit,
    groupSelectedItems,
    redo,
    rotateSelectionBy,
    selectAnnotation,
    selectDimension,
    selectItems,
    selectPhoto,
    selectPolygons,
    setActiveTool,
    toggleTimeMachine,
    undo,
    ungroupSelected,
  ]);

  const handleQuickPlace = (templateId: string) => {
    requestObjectLayerAction(() => {
      const center = canvasRef.current?.getViewportCenterMm() ?? { x: 2000, y: 2000 };
      placeItem(templateId, center.x, center.y);
    });
  };

  const handleEditTemplateAsShapes = (templateId: string) => {
    const center = canvasRef.current?.getViewportCenterMm() ?? { x: 2000, y: 2000 };
    placeTemplateAsShapes(templateId, center.x, center.y);
  };

  const handleQuickAddAnnotation = (preset: 'plain' | 'box' | 'filled' | 'callout') => {
    requestStandardLayerAction('annotations', 'Beschriftungen', () => {
      const center = canvasRef.current?.getViewportCenterMm() ?? { x: 2000, y: 2000 };
      addAnnotation(preset === 'callout' ? 'callout' : 'text', center.x, center.y, preset);
    });
  };

  const [pendingZspFile, setPendingZspFile] = useState<File | null>(null);
  const [isFileDragActive, setIsFileDragActive] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [changelogAutoPopup, setChangelogAutoPopup] = useState(false);
  const checkedChangelogRef = useRef(false);

  useEffect(() => {
    if (!hydrated || checkedChangelogRef.current) return;
    checkedChangelogRef.current = true;
    if (shouldShowChangelogOnStartup(readSeenChangelogVersion(), APP_VERSION)) {
      setChangelogAutoPopup(true);
      setChangelogOpen(true);
    }
  }, [hydrated]);

  const handleCloseChangelog = useCallback(() => {
    markChangelogVersionSeen(APP_VERSION);
    setChangelogOpen(false);
    setChangelogAutoPopup(false);
  }, []);

  const handleResetView = useCallback(() => {
    canvasRef.current?.resetView();
  }, []);

  const handleOpenProjectFile = useCallback(
    async (
      file: File,
      options?: { displayName?: string; allowLibraryImport?: boolean },
    ) => {
      try {
        const result = await loadOpenedFile(file);
        if (result.kind === 'zsp') {
          clearCurrentProjectFileHandle();
          setPendingZspFile(result.file);
          return;
        }
        if (result.kind === 'library') {
          if (options?.allowLibraryImport) {
            const added = importLibraryTemplates(result.templates);
            showToast(
              'Bibliothek importiert',
              'success',
              `${added} neue Vorlage(n) in „Eigene“ hinzugefügt.`,
            );
          } else {
            showToast(
              'Das ist eine Bibliotheksdatei (.layouter-bib)',
              'error',
              'Bitte im Bibliothek-Panel über „Import“ laden.',
            );
          }
          return;
        }
        if (result.kind === 'floorplan-hint') {
          showToast(
            'Grundriss-Datei erkannt',
            'info',
            'Bitte Grundrisse im Ebenen-Panel über „Grundriss laden“ einfügen.',
          );
          return;
        }

        loadProject(result.project, result.snapshots);
        handleResetView();
        const snapCount = result.snapshots?.length ?? 0;
        const loadSubtitle =
          snapCount > 0
            ? `${options?.displayName ?? file.name} (${snapCount} Zeitreise-${snapCount === 1 ? 'Stand' : 'Stände'})`
            : options?.displayName ?? file.name;
        showToast('Projekt geladen', 'success', loadSubtitle);
      } catch {
        showToast(
          'Ungültige Projektdatei',
          'error',
          'Unterstützt werden .layouter, .zsplayout / .zip (und .layouter-bib).',
        );
      }
    },
    [handleResetView, importLibraryTemplates, loadProject],
  );

  // Globales Datei-Drag-&-Drop auf das App-Fenster (Browser & Tauri)
  useEffect(() => {
    const internalMimes = [PANEL_DRAG_MIME, TEMPLATE_DRAG_MIME];

    const onDragOver = (e: DragEvent) => {
      if (!isExternalFileDrag(e.dataTransfer, internalMimes)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
      setIsFileDragActive(true);
    };

    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) {
        setIsFileDragActive(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!isExternalFileDrag(e.dataTransfer, internalMimes)) {
        setIsFileDragActive(false);
        return;
      }
      e.preventDefault();
      setIsFileDragActive(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        clearCurrentProjectFileHandle();
        void handleOpenProjectFile(file, { allowLibraryImport: true });
      }
    };

    const onResetDrag = () => setIsFileDragActive(false);

    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', onResetDrag);
    window.addEventListener('blur', onResetDrag);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', onResetDrag);
      window.removeEventListener('blur', onResetDrag);
    };
  }, [handleOpenProjectFile]);

  const startResizeSide = (side: 'left' | 'right', e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = side === 'left' ? leftWidth : rightWidth;
    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      if (side === 'left') setLeftWidth(startW + dx);
      else setRightWidth(startW - dx);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const { leftIds, rightIds, floatingIds } = useMemo(() => {
    const extSet = new Set(externalPanelIds);
    const all = (Object.values(panels) as PanelLayoutConfig[]).filter(
      (p) => Boolean(getPanelRegistration(p.id)) && !extSet.has(p.id),
    );
    return {
      leftIds: all
        .filter((p) => p.dock === 'left')
        .sort((a, b) => a.order - b.order)
        .map((p) => p.id),
      rightIds: all
        .filter((p) => p.dock === 'right')
        .sort((a, b) => a.order - b.order)
        .map((p) => p.id),
      floatingIds: all.filter((p) => p.dock === 'floating').map((p) => p.id),
    };
  }, [externalPanelIds, panels]);

  const panelContext: PanelRenderContext = {
    onFloorPlanImported: handleResetView,
    onQuickPlace: handleQuickPlace,
    onEditTemplateAsShapes: handleEditTemplateAsShapes,
    onQuickAddAnnotation: handleQuickAddAnnotation,
    onQuickAddPhoto: handleQuickAddPhoto,
  };

  const renderPanel = (id: PanelId) => renderRegisteredPanel(id, panelContext);

  if (!hydrated) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-200 text-slate-700 text-sm font-medium">
        Lade lokale Projektdaten…
      </div>
    );
  }

  return (
    <ExternalWindowProvider renderPanel={renderPanel}>
      <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-300/90">
      <Toolbar
        onResetView={handleResetView}
        onOpenProjectFile={handleOpenProjectFile}
        onOpenChangelog={() => {
          setChangelogAutoPopup(false);
          setChangelogOpen(true);
        }}
      />
      <div className="flex-1 flex min-h-0 overflow-hidden p-1.5 gap-0">
        {/* Linke andockbare Spalte */}
        <DockColumn
          side="left"
          width={leftWidth}
          panelIds={leftIds}
          renderPanel={renderPanel}
        />

        {/* Ziehbarer Trenner links */}
        {(leftIds.length > 0 || draggingPanelId !== null) && (
          <div
            onMouseDown={(e) => startResizeSide('left', e)}
            className="w-2 shrink-0 cursor-col-resize flex items-center justify-center group"
            title="Spaltenbreite ziehen"
          >
            <div className="w-0.5 h-12 rounded-full bg-slate-400/70 group-hover:bg-blue-500 group-hover:w-1 transition-all" />
          </div>
        )}

        {/* Mitte: Zeichenfläche (Panel hierher ziehen = abdocken als schwebendes Fenster!) */}
        <div
          className="flex-1 flex min-w-0 min-h-0 relative"
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(PANEL_DRAG_MIME)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
          }}
          onDrop={(e) => {
            const panelId = e.dataTransfer.getData(PANEL_DRAG_MIME) as PanelId;
            if (!panelId) return;
            e.preventDefault();
            floatPanel(panelId, e.clientX - 140, e.clientY - 20);
          }}
        >
          <CanvasStage ref={canvasRef} />
          <TimeMachineBar />
          {draggingPanelId && (
            <div className="pointer-events-none absolute inset-3 rounded-lg border-2 border-dashed border-blue-400/70 bg-blue-50/20 flex items-end justify-center pb-4 z-20">
              <span className="px-3 py-1 rounded-full bg-blue-600/90 text-white text-xs font-medium shadow">
                Hier ablegen zum Abdocken (frei verschiebbares Fenster)
              </span>
            </div>
          )}
        </div>

        {/* Ziehbarer Trenner rechts */}
        {(rightIds.length > 0 || draggingPanelId !== null) && (
          <div
            onMouseDown={(e) => startResizeSide('right', e)}
            className="w-2 shrink-0 cursor-col-resize flex items-center justify-center group"
            title="Spaltenbreite ziehen"
          >
            <div className="w-0.5 h-12 rounded-full bg-slate-400/70 group-hover:bg-blue-500 group-hover:w-1 transition-all" />
          </div>
        )}

        {/* Rechte andockbare Spalte */}
        <DockColumn
          side="right"
          width={rightWidth}
          panelIds={rightIds}
          renderPanel={renderPanel}
        />
      </div>

      {/* Schwebende (abgedockte) Fenster */}
      {floatingIds.map((id) => renderPanel(id))}

      <CalibrationModal />
      <SaveToLibraryModal />
      <ExportModal />
      <StandardLayerPromptModal />
      <ToastHost />

      {changelogOpen && (
        <ChangelogModal isAutoPopup={changelogAutoPopup} onClose={handleCloseChangelog} />
      )}

      {pendingZspFile && (
        <ZspImportModal
          file={pendingZspFile}
          libraryTemplates={STANDARD_TEMPLATES}
          onClose={() => setPendingZspFile(null)}
          onImported={(result: ZspImportResult) => {
            clearCurrentProjectFileHandle();
            loadProject(result.project);
            setPendingZspFile(null);
            handleResetView();
            const { variantCount, totalItems, matchedItems } = result.stats;
            showToast(
              'ZSP-Projekt importiert',
              'success',
              `${variantCount} ${variantCount === 1 ? 'Variante' : 'Varianten'} · ${totalItems} Objekte (${matchedItems} aus Standardbibliothek)`,
            );
          }}
        />
      )}

      {isFileDragActive && (
        <div className="pointer-events-none fixed inset-0 z-[120] bg-neutral-950/55 backdrop-blur-[2px] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border-2 border-dashed border-[#FFCC00] bg-neutral-900/95 text-white px-8 py-7 text-center shadow-2xl space-y-2">
            <div className="mx-auto w-12 h-12 rounded-full bg-[#FFCC00] text-[#D40511] flex items-center justify-center shadow">
              <FolderOpen className="w-6 h-6" />
            </div>
            <div className="text-base font-bold tracking-tight">
              Datei hier ablegen zum Öffnen
            </div>
            <p className="text-xs text-neutral-300">
              Stellplan (<code className="text-[#FFCC00]">.layouter</code>), ZSP-Archiv (
              <code className="text-[#FFCC00]">.zsplayout</code> /{' '}
              <code className="text-[#FFCC00]">.zip</code>) oder Bibliothek (
              <code className="text-[#FFCC00]">.layouter-bib</code>)
            </p>
          </div>
        </div>
      )}
      </div>
    </ExternalWindowProvider>
  );
};

export default App;
