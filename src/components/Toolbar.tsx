import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MousePointer2,
  Hand,
  Ruler,
  MoveHorizontal,
  Eye,
  EyeOff,
  Magnet,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  Save,
  SaveAll,
  FolderOpen,
  FilePlus2,
  Maximize2,
  Undo2,
  Redo2,
  Group as GroupIcon,
  Ungroup,
  Copy,
  ClipboardPaste,
  LayoutGrid,
  Printer,
  Grid3x3,
  HelpCircle,
} from 'lucide-react';
import type { Project } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import { useWorkspaceLayout } from '../store/useWorkspaceLayout';
import { showToast } from '../store/useToastStore';
import {
  clearCurrentProjectFileHandle,
  openProjectFileNative,
  readJsonFile,
  saveProjectFileNative,
} from '../utils/storage';
import { STANDARD_TEMPLATES } from '../data/defaultTemplates';
import { isZspFileName, type ZspImportResult } from '../utils/zspImport';
import { ZspImportModal } from './ZspImportModal';
import { HelpModal } from './HelpModal';

interface ToolbarProps {
  onResetView: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({ onResetView }) => {
  const project = useLayoutStore((s) => s.project);
  const pastLen = useLayoutStore((s) => s.past.length);
  const futureLen = useLayoutStore((s) => s.future.length);
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const selectedPolygonIds = useLayoutStore((s) => s.selectedPolygonIds);
  const hasClipboard = useLayoutStore((s) => Boolean(s.clipboard && s.clipboard.items.length > 0));
  const activeTool = useLayoutStore((s) => s.activeTool);
  const showClearance = useLayoutStore((s) => s.showClearance);
  const snapEnabled = useLayoutStore((s) => s.snapEnabled);
  const showLiveDragDistances = useLayoutStore((s) => s.showLiveDragDistances);
  const gridSizeMm = useLayoutStore((s) => s.gridSizeMm);
  const showGrid = useLayoutStore((s) => s.showGrid);
  const gridOpacity = useLayoutStore((s) => s.gridOpacity);
  const gridLineStepMm = useLayoutStore((s) => s.gridLineStepMm);

  const setProjectMeta = useLayoutStore((s) => s.setProjectMeta);
  const newProject = useLayoutStore((s) => s.newProject);
  const loadProject = useLayoutStore((s) => s.loadProject);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const toggleClearance = useLayoutStore((s) => s.toggleClearance);
  const toggleSnap = useLayoutStore((s) => s.toggleSnap);
  const toggleLiveDragDistances = useLayoutStore((s) => s.toggleLiveDragDistances);
  const setGridSizeMm = useLayoutStore((s) => s.setGridSizeMm);
  const toggleGrid = useLayoutStore((s) => s.toggleGrid);
  const setGridOpacity = useLayoutStore((s) => s.setGridOpacity);
  const setGridLineStepMm = useLayoutStore((s) => s.setGridLineStepMm);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);
  const flipSelection = useLayoutStore((s) => s.flipSelection);
  const undo = useLayoutStore((s) => s.undo);
  const redo = useLayoutStore((s) => s.redo);
  const groupSelectedItems = useLayoutStore((s) => s.groupSelectedItems);
  const ungroupSelected = useLayoutStore((s) => s.ungroupSelected);
  const copySelection = useLayoutStore((s) => s.copySelection);
  const pasteClipboard = useLayoutStore((s) => s.pasteClipboard);
  const openExportModal = useLayoutStore((s) => s.openExportModal);
  const resetGuiLayout = useWorkspaceLayout((s) => s.resetGuiLayout);

  const projectInputRef = useRef<HTMLInputElement>(null);
  const [pendingZspFile, setPendingZspFile] = useState<File | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  const hasSelection = selectedItemIds.length > 0;
  const canTransform = hasSelection || selectedPolygonIds.length > 0;
  const canGroup = selectedItemIds.length >= 2;
  const hasGroupedInSelection = project.items.some(
    (it) => selectedItemIds.includes(it.id) && Boolean(it.groupId),
  );

  const handleSaveProject = useCallback(async (saveAs: boolean) => {
    const curProject = useLayoutStore.getState().project;
    const safeName =
      curProject.meta.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9äöüß_-]+/gi, '-')
        .replace(/^-+|-+$/g, '') || 'stellplan';
    const res = await saveProjectFileNative(
      `${safeName}.layouter`,
      {
        ...curProject,
        fileType: 'layouter-project' as const,
      },
      saveAs,
    );
    if (res.status === 'saved') {
      showToast(
        res.overwritten ? 'Projekt erfolgreich überschrieben' : 'Projekt erfolgreich gespeichert',
        'success',
        res.filename,
      );
    }
  }, []);

  // Globales Strg+S (Speichern) & Strg+Shift+S (Speichern unter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        void handleSaveProject(e.shiftKey);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveProject]);

  const parseAndLoadProjectFile = async (file: File, displayName?: string) => {
    if (isZspFileName(file.name)) {
      clearCurrentProjectFileHandle();
      setPendingZspFile(file);
      return;
    }
    try {
      const parsed = await readJsonFile<
        Omit<Partial<Project>, 'fileType'> & { type?: string; fileType?: string }
      >(file);

      if (
        parsed?.fileType === 'layouter-library' ||
        parsed?.type === 'layouter-library'
      ) {
        showToast(
          'Das ist eine Bibliotheksdatei (.layouter-bib)',
          'error',
          'Bitte im Bibliothek-Panel über „Import“ laden.',
        );
        return;
      }

      const isSignedProject = parsed?.fileType === 'layouter-project';
      const isLegacyProject =
        Boolean(parsed?.meta?.name !== undefined) &&
        Array.isArray(parsed?.items) &&
        Array.isArray(parsed?.layers) &&
        Boolean(parsed?.floorPlan);

      if (!parsed || (!isSignedProject && !isLegacyProject)) {
        throw new Error('Ungültiges Format');
      }

      loadProject(parsed as Project);
      onResetView();
      showToast('Projekt geladen', 'success', displayName ?? file.name);
    } catch {
      showToast(
        'Ungültige Projektdatei',
        'error',
        'Die Datei ist keine gültige Stellplan-Projektdatei (.layouter).',
      );
    }
  };

  const handleOpenProjectClick = async () => {
    const native = await openProjectFileNative();
    if (native.status === 'ok') {
      await parseAndLoadProjectFile(native.file, native.filename);
      return;
    }
    if (native.status === 'cancelled') return;
    projectInputRef.current?.click();
  };

  const handleImportProject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      clearCurrentProjectFileHandle();
      await parseAndLoadProjectFile(file);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <header className="h-14 shrink-0 bg-white border-b-2 border-neutral-300 px-2.5 flex items-stretch justify-between gap-2 z-20 shadow-xs">
      {/* Ribbon-Gruppe 1: Datei & Projekt */}
      <div className="flex flex-col justify-between pt-1 pb-0.5 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <div
            className="h-7 px-2 rounded-md bg-[#FFCC00] text-[#D40511] font-extrabold text-xs flex items-center gap-1 shrink-0 border border-amber-500/80 shadow-2xs"
            title="2D-Betriebs-Layout-Planer Release 2.1"
          >
            <span className="tracking-tight">2D</span>
            <span className="text-[10px] font-mono text-neutral-800 font-semibold">v2.1</span>
          </div>
          <input
            type="text"
            value={project.meta.name}
            onChange={(e) => setProjectMeta({ name: e.target.value })}
            className="text-sm font-semibold text-neutral-900 bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-300 focus:border-amber-500 rounded-md px-2 py-0.5 w-32 sm:w-40 truncate focus:outline-none"
            title="Projektname bearbeiten"
          />

          <div className="flex items-center bg-neutral-100 rounded-md border border-neutral-300 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => {
                if (confirm('Neues leeres Projekt starten?')) {
                  clearCurrentProjectFileHandle();
                  newProject();
                  onResetView();
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-neutral-700 hover:bg-neutral-200"
              title="Neues Projekt"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Neu</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOpenProjectClick()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-neutral-700 hover:bg-neutral-200"
              title="Stellplan-Projekt (.layouter) oder ZSP-Layout (.zsplayout / .zip) öffnen"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Öffnen</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveProject(false)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-neutral-800 hover:bg-neutral-200"
              title="Stellplan speichern (Strg+S – überschreibt bestehende Datei)"
            >
              <Save className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Speichern</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveProject(true)}
              className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-xs font-medium text-neutral-700 hover:bg-neutral-200"
              title="Speichern unter… (Strg+Shift+S – neuen Namen/Ordner wählen)"
            >
              <SaveAll className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={openExportModal}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-[#D40511] hover:bg-[#b5040e] text-white shadow-2xs"
              title="Stellplan druckfertig exportieren (PDF, PNG, CSV-Stückliste & Ausschnittwahl)"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
          </div>

          <input
            ref={projectInputRef}
            type="file"
            accept=".layouter,.zsplayout,.zip"
            className="hidden"
            onChange={handleImportProject}
          />

          {/* Undo / Redo */}
          <div className="flex items-center bg-neutral-100 rounded-md border border-neutral-300 p-0.5 gap-0.5">
            <button
              type="button"
              disabled={pastLen === 0}
              onClick={undo}
              className="p-1 rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-35"
              title="Rückgängig (Strg+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={futureLen === 0}
              onClick={redo}
              className="p-1 rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-35"
              title="Wiederholen (Strg+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-neutral-400 select-none leading-none">
          <FolderOpen className="w-2.5 h-2.5" />
          <span>Datei &amp; Projekt</span>
        </div>
      </div>

      {/* Ribbon-Trennlinie */}
      <div className="w-px self-stretch bg-neutral-300 my-1.5 shrink-0" />

      {/* Ribbon-Gruppe 2: Werkzeug & Objekt */}
      <div className="flex flex-col justify-between pt-1 pb-0.5">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center bg-neutral-100 rounded-md border border-neutral-300 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setActiveTool('select')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold transition ${
                activeTool === 'select'
                  ? 'bg-[#FFCC00] text-neutral-950 shadow-xs ring-1 ring-amber-500/70'
                  : 'text-neutral-700 hover:bg-neutral-200'
              }`}
              title="Auswählen & Bearbeiten (Esc)"
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Auswählen</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTool(activeTool === 'pan' ? 'select' : 'pan')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition ${
                activeTool === 'pan'
                  ? 'bg-neutral-800 text-white shadow-xs'
                  : 'text-neutral-700 hover:bg-neutral-200'
              }`}
              title="Hand-Werkzeug: Plan mit linker Maustaste greifen & verschieben (wie Leertaste)"
            >
              <Hand className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Verschieben</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTool(activeTool === 'ruler' ? 'select' : 'ruler')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition ${
                activeTool === 'ruler'
                  ? 'bg-[#D40511] text-white shadow-xs'
                  : 'text-neutral-700 hover:bg-neutral-200'
              }`}
              title="Lineal (M): Automatische Abstände zu Nachbarelementen beim Drüberfahren & Punkt-zu-Punkt messen per Ziehen"
            >
              <Ruler className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Lineal</span>
            </button>
            <div className="w-px h-4 bg-neutral-300 mx-0.5" />
            <button
              type="button"
              onClick={toggleLiveDragDistances}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition ${
                showLiveDragDistances
                  ? 'bg-amber-100 text-neutral-900 ring-1 ring-amber-400 shadow-2xs'
                  : 'text-neutral-600 hover:bg-neutral-200'
              }`}
              title="Live-Abstände beim Verschieben ein-/ausschalten (zeigt Abstände zu Nachbarn & Wänden direkt beim Platzieren)"
            >
              <MoveHorizontal className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Abstände</span>
            </button>
          </div>

          {/* Arbeitsplatz-Gruppierung, Copy/Paste & Drehen */}
          <div className="flex items-center bg-neutral-100 rounded-md border border-neutral-300 p-0.5 gap-0.5">
            <button
              type="button"
              disabled={!canGroup}
              onClick={() => groupSelectedItems()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-neutral-800 hover:bg-amber-100 disabled:opacity-35"
              title="Auswahl als Arbeitsplatz gruppieren (Strg+G)"
            >
              <GroupIcon className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Arbeitsplatz</span>
            </button>
            <button
              type="button"
              disabled={!hasGroupedInSelection}
              onClick={ungroupSelected}
              className="p-1 rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-35"
              title="Gruppierung aufheben (Strg+Shift+G)"
            >
              <Ungroup className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-neutral-300 mx-0.5" />
            <button
              type="button"
              disabled={!hasSelection}
              onClick={copySelection}
              className="p-1 rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-35"
              title="Kopieren (Strg+C) – auch komplette Arbeitsplätze"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!hasClipboard}
              onClick={pasteClipboard}
              className="p-1 rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-35"
              title="Auf aktive Ebene einfügen (Strg+V)"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-neutral-300 mx-0.5" />
            <button
              type="button"
              disabled={!canTransform}
              onClick={() => rotateSelectionBy(-90)}
              className="p-1 rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-35"
              title="90° links drehen (Shift+R)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canTransform}
              onClick={() => rotateSelectionBy(90)}
              className="p-1 rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-35"
              title="90° rechts drehen (R)"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-neutral-300 mx-0.5" />
            <button
              type="button"
              disabled={!canTransform}
              onClick={() => flipSelection('x')}
              className="p-1 rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-35"
              title="Horizontal spiegeln (links ↔ rechts)"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canTransform}
              onClick={() => flipSelection('y')}
              className="p-1 rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-35"
              title="Vertikal spiegeln (oben ↕ unten)"
            >
              <FlipVertical2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-neutral-400 select-none leading-none">
          <MousePointer2 className="w-2.5 h-2.5" />
          <span>Werkzeug &amp; Objekt</span>
        </div>
      </div>

      {/* Ribbon-Trennlinie */}
      <div className="w-px self-stretch bg-neutral-300 my-1.5 shrink-0" />

      {/* Ribbon-Gruppe 3: Ansicht & Hilfen */}
      <div className="flex flex-col justify-between pt-1 pb-0.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleClearance}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium border transition ${
              showClearance
                ? 'bg-emerald-600 border-emerald-700 text-white shadow-2xs'
                : 'bg-neutral-100 border-neutral-300 text-neutral-500 hover:bg-neutral-200'
            }`}
            title="Arbeitsbereiche ein-/ausblenden"
          >
            {showClearance ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span className="hidden xl:inline">Arbeitsbereich</span>
          </button>

          {/* Snap-Steuerung */}
          <div className="flex items-center bg-neutral-100 rounded-md border border-neutral-300 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={toggleSnap}
              className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-xs font-medium transition ${
                snapEnabled
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-neutral-500 hover:bg-neutral-200'
              }`}
              title="Snapping ein-/ausschalten (Alt pausiert temporär)"
            >
              <Magnet className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Snap</span>
            </button>
            <select
              value={gridSizeMm}
              onChange={(e) => setGridSizeMm(Number(e.target.value))}
              className="text-[11px] rounded bg-white border border-neutral-300 px-1 py-0.5 text-neutral-800 font-mono focus:outline-none"
              title="Snap-Schrittweite"
            >
              <option value={50}>5 cm</option>
              <option value={100}>10 cm</option>
              <option value={250}>25 cm</option>
            </select>
          </div>

          {/* Visuelles Raster über dem Grundriss: An/Aus + Abstand + Deckkraft 0–100 % */}
          <div className="flex items-center bg-neutral-100 rounded-md border border-neutral-300 p-0.5 gap-1">
            <button
              type="button"
              onClick={toggleGrid}
              className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-xs font-medium transition ${
                showGrid
                  ? 'bg-neutral-800 text-white shadow-2xs'
                  : 'text-neutral-500 hover:bg-neutral-200'
              }`}
              title={showGrid ? 'Raster ausblenden' : 'Raster über Grundriss einblenden'}
            >
              <Grid3x3 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Raster</span>
            </button>

            {showGrid && (
              <>
                <select
                  value={gridLineStepMm}
                  onChange={(e) => setGridLineStepMm(Number(e.target.value))}
                  className="text-[11px] rounded bg-white border border-neutral-300 px-1 py-0.5 text-neutral-800 font-mono focus:outline-none"
                  title="Linienabstand des sichtbaren Rasters"
                >
                  <option value={250}>25 cm</option>
                  <option value={500}>50 cm</option>
                  <option value={1000}>1 m</option>
                  <option value={2000}>2 m</option>
                  <option value={5000}>5 m</option>
                </select>
                <div
                  className="flex items-center gap-1 px-1"
                  title={`Raster-Sichtbarkeit: ${Math.round(gridOpacity * 100)} %`}
                >
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={gridOpacity}
                    onChange={(e) => setGridOpacity(Number(e.target.value))}
                    className="w-14 accent-neutral-700 cursor-pointer"
                  />
                  <span className="text-[10px] font-mono text-neutral-600 w-7 text-right">
                    {Math.round(gridOpacity * 100)}%
                  </span>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onResetView}
            className="p-1.5 rounded-md bg-neutral-100 border border-neutral-300 text-neutral-700 hover:bg-neutral-200"
            title="Ansicht zentrieren"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={resetGuiLayout}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-neutral-100 border border-neutral-300 text-xs font-medium text-neutral-700 hover:bg-neutral-200"
            title="GUI-Layout (Fensterpositionen & Breiten) auf Standard zurücksetzen"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">GUI zurücksetzen</span>
          </button>

          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-[#FFCC00] hover:bg-[#f5c400] border border-amber-500/80 text-xs font-semibold text-neutral-950 shadow-2xs"
            title="Grundphilosophie & Kurzleitfaden öffnen"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Hilfe</span>
          </button>
        </div>
        <div className="flex items-center justify-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-neutral-400 select-none leading-none">
          <Eye className="w-2.5 h-2.5" />
          <span>Ansicht &amp; Hilfen</span>
        </div>
      </div>

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

      {pendingZspFile && (
        <ZspImportModal
          file={pendingZspFile}
          libraryTemplates={STANDARD_TEMPLATES}
          onClose={() => setPendingZspFile(null)}
          onImported={(result: ZspImportResult) => {
            clearCurrentProjectFileHandle();
            loadProject(result.project);
            setPendingZspFile(null);
            onResetView();
            const { variantCount, totalItems, matchedItems } = result.stats;
            showToast(
              'ZSP-Projekt importiert',
              'success',
              `${variantCount} ${variantCount === 1 ? 'Variante' : 'Varianten'} · ${totalItems} Objekte (${matchedItems} aus Standardbibliothek)`,
            );
          }}
        />
      )}
    </header>
  );
};
