import React, { useEffect, useRef } from 'react';
import { useLayoutStore } from './store/useLayoutStore';
import { Toolbar } from './components/Toolbar';
import { LayerTreePanel } from './components/LayerTreePanel';
import { LibrarySidebar } from './components/LibrarySidebar';
import { InspectorPanel } from './components/InspectorPanel';
import { CanvasStage, type CanvasStageHandle } from './components/CanvasStage';
import { CalibrationModal } from './components/CalibrationModal';
import { EquipmentEditorModal } from './components/EquipmentEditorModal';

export const App: React.FC = () => {
  const canvasRef = useRef<CanvasStageHandle>(null);

  const hydrated = useLayoutStore((s) => s.hydrated);
  const initFromStorage = useLayoutStore((s) => s.initFromStorage);
  const placeItem = useLayoutStore((s) => s.placeItem);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);
  const duplicateSelection = useLayoutStore((s) => s.duplicateSelection);
  const copySelection = useLayoutStore((s) => s.copySelection);
  const pasteClipboard = useLayoutStore((s) => s.pasteClipboard);
  const deleteSelectedItems = useLayoutStore((s) => s.deleteSelectedItems);
  const deleteDimension = useLayoutStore((s) => s.deleteDimension);
  const selectDimension = useLayoutStore((s) => s.selectDimension);
  const groupSelectedItems = useLayoutStore((s) => s.groupSelectedItems);
  const ungroupSelected = useLayoutStore((s) => s.ungroupSelected);
  const undo = useLayoutStore((s) => s.undo);
  const redo = useLayoutStore((s) => s.redo);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const selectItems = useLayoutStore((s) => s.selectItems);
  const exitGroupEdit = useLayoutStore((s) => s.exitGroupEdit);

  useEffect(() => {
    void initFromStorage();
  }, [initFromStorage]);

  // Globale Tastenkürzel (Phase 1 + 2A)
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
        if (useLayoutStore.getState().editingGroupId) {
          exitGroupEdit();
        } else {
          setActiveTool('select');
          selectItems([]);
          selectDimension(null);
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
        copySelection();
        return;
      }

      if (mod && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        pasteClipboard();
        return;
      }

      if (mod && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        duplicateSelection();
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

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const dimId = useLayoutStore.getState().selectedDimensionId;
        if (dimId) {
          deleteDimension(dimId);
        } else {
          deleteSelectedItems();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    copySelection,
    deleteDimension,
    deleteSelectedItems,
    duplicateSelection,
    exitGroupEdit,
    groupSelectedItems,
    pasteClipboard,
    redo,
    rotateSelectionBy,
    selectDimension,
    selectItems,
    setActiveTool,
    undo,
    ungroupSelected,
  ]);

  const handleQuickPlace = (templateId: string) => {
    const center = canvasRef.current?.getViewportCenterMm() ?? { x: 2000, y: 2000 };
    placeItem(templateId, center.x, center.y);
  };

  const handleResetView = () => {
    canvasRef.current?.resetView();
  };

  if (!hydrated) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-200 text-slate-700 text-sm font-medium">
        Lade lokale Projektdaten…
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-300/85">
      <Toolbar onResetView={handleResetView} />
      <div className="flex-1 flex min-h-0 overflow-hidden p-1.5 gap-1.5">
        {/* Linke Spalte: Ebenen-Baum (kompakt) + Bibliothek */}
        <div className="w-72 shrink-0 flex flex-col gap-1.5 h-full min-h-0">
          <LayerTreePanel />
          <LibrarySidebar onQuickPlace={handleQuickPlace} />
        </div>

        {/* Mitte: Klar gerahmte Zeichenfläche */}
        <CanvasStage ref={canvasRef} />

        {/* Rechte Spalte: Objekt/Arbeitsplatz + eingeklappter Grundriss + eingeklappte Kürzel */}
        <InspectorPanel />
      </div>
      <CalibrationModal />
      <EquipmentEditorModal />
    </div>
  );
};

export default App;
