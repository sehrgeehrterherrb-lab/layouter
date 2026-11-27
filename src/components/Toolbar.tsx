import React, { useRef } from 'react';
import {
  ImagePlus,
  Ruler,
  MousePointer2,
  Eye,
  EyeOff,
  Magnet,
  RotateCcw,
  RotateCw,
  Save,
  FolderOpen,
  FilePlus2,
  Maximize2,
  Undo2,
  Redo2,
  Group as GroupIcon,
  Ungroup,
  Copy,
  ClipboardPaste,
  Paintbrush,
  Eraser,
  MoveHorizontal,
  LayoutGrid,
  Printer,
} from 'lucide-react';
import type { Project } from '../types/layout';
import { useLayoutStore } from '../store/useLayoutStore';
import { useWorkspaceLayout } from '../store/useWorkspaceLayout';
import { downloadJsonFile, readJsonFile } from '../utils/storage';
import { isLayerEffectivelyVisible } from '../utils/layerTree';

interface ToolbarProps {
  onResetView: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({ onResetView }) => {
  const project = useLayoutStore((s) => s.project);
  const pastLen = useLayoutStore((s) => s.past.length);
  const futureLen = useLayoutStore((s) => s.future.length);
  const selectedItemIds = useLayoutStore((s) => s.selectedItemIds);
  const hasClipboard = useLayoutStore((s) => Boolean(s.clipboard && s.clipboard.items.length > 0));
  const activeTool = useLayoutStore((s) => s.activeTool);
  const showClearance = useLayoutStore((s) => s.showClearance);
  const showDimensions = useLayoutStore((s) => s.showDimensions);
  const snapEnabled = useLayoutStore((s) => s.snapEnabled);
  const gridSizeMm = useLayoutStore((s) => s.gridSizeMm);

  const setProjectMeta = useLayoutStore((s) => s.setProjectMeta);
  const newProject = useLayoutStore((s) => s.newProject);
  const loadProject = useLayoutStore((s) => s.loadProject);
  const importFloorPlanImage = useLayoutStore((s) => s.importFloorPlanImage);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const toggleClearance = useLayoutStore((s) => s.toggleClearance);
  const toggleDimensionsVisible = useLayoutStore((s) => s.toggleDimensionsVisible);
  const toggleSnap = useLayoutStore((s) => s.toggleSnap);
  const setGridSizeMm = useLayoutStore((s) => s.setGridSizeMm);
  const rotateSelectionBy = useLayoutStore((s) => s.rotateSelectionBy);
  const undo = useLayoutStore((s) => s.undo);
  const redo = useLayoutStore((s) => s.redo);
  const groupSelectedItems = useLayoutStore((s) => s.groupSelectedItems);
  const ungroupSelected = useLayoutStore((s) => s.ungroupSelected);
  const activeZoneId = useLayoutStore((s) => s.activeZoneId);
  const addZoneDef = useLayoutStore((s) => s.addZoneDef);
  const setActiveZoneId = useLayoutStore((s) => s.setActiveZoneId);
  const copySelection = useLayoutStore((s) => s.copySelection);
  const pasteClipboard = useLayoutStore((s) => s.pasteClipboard);
  const openExportModal = useLayoutStore((s) => s.openExportModal);
  const resetGuiLayout = useWorkspaceLayout((s) => s.resetGuiLayout);

  const floorPlanInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);

  const hasFloorPlan = Boolean(project.floorPlan.imageDataUrl);
  const hasSelection = selectedItemIds.length > 0;
  const canGroup = selectedItemIds.length >= 2;
  const hasGroupedInSelection = project.items.some(
    (it) => selectedItemIds.includes(it.id) && Boolean(it.groupId),
  );

  const handleFloorPlanFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        importFloorPlanImage(dataUrl, img.naturalWidth, img.naturalHeight);
        onResetView();
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleExportProject = () => {
    const safeName =
      project.meta.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9äöüß_-]+/gi, '-')
        .replace(/^-+|-+$/g, '') || 'stellplan';
    downloadJsonFile(`${safeName}.json`, project);
  };

  const handleImportProject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await readJsonFile<Project>(file);
      if (!parsed || !parsed.meta || !Array.isArray(parsed.items)) {
        throw new Error('Ungültiges Format');
      }
      loadProject(parsed);
      onResetView();
    } catch {
      alert('Die Datei ist keine gültige Layout-Projektdatei (.json).');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <header className="h-12 shrink-0 bg-slate-200 border-b-2 border-slate-400/70 px-2.5 flex items-center justify-between gap-2 z-20 shadow-xs">
      {/* Links: Projekt & Datei */}
      <div className="flex items-center gap-1.5 min-w-0">
        <div className="w-7 h-7 rounded-md bg-slate-800 text-amber-300 font-bold text-xs flex items-center justify-center shrink-0 border border-slate-900 shadow-xs">
          2D
        </div>
        <input
          type="text"
          value={project.meta.name}
          onChange={(e) => setProjectMeta({ name: e.target.value })}
          className="text-sm font-semibold text-slate-900 bg-white/80 hover:bg-white focus:bg-white border border-slate-300 focus:border-slate-600 rounded-md px-2 py-1 w-36 sm:w-44 truncate focus:outline-none"
          title="Projektname bearbeiten"
        />

        <div className="flex items-center bg-slate-100 rounded-md border border-slate-300 p-0.5 gap-0.5">
          <button
            type="button"
            onClick={() => {
              if (confirm('Neues leeres Projekt starten?')) {
                newProject();
                onResetView();
              }
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-slate-700 hover:bg-slate-200"
            title="Neues Projekt"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Neu</span>
          </button>
          <button
            type="button"
            onClick={() => projectInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-slate-700 hover:bg-slate-200"
            title="Projekt (.json) öffnen"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Öffnen</span>
          </button>
          <button
            type="button"
            onClick={handleExportProject}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-slate-800 hover:bg-slate-200"
            title="Projekt (.json) speichern"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Speichern</span>
          </button>
          <button
            type="button"
            onClick={openExportModal}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs"
            title="Stellplan druckfertig exportieren (PDF, PNG, CSV-Stückliste & Ausschnittwahl)"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>

        <input
          ref={projectInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleImportProject}
        />

        {/* Undo / Redo */}
        <div className="flex items-center bg-slate-100 rounded-md border border-slate-300 p-0.5 gap-0.5">
          <button
            type="button"
            disabled={pastLen === 0}
            onClick={undo}
            className="p-1 rounded text-slate-700 hover:bg-slate-200 disabled:opacity-35"
            title="Rückgängig (Strg+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={futureLen === 0}
            onClick={redo}
            className="p-1 rounded text-slate-700 hover:bg-slate-200 disabled:opacity-35"
            title="Wiederholen (Strg+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mitte: Werkzeuge, Gruppen, Drehen, Copy/Paste */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center bg-slate-100 rounded-md border border-slate-300 p-0.5 gap-0.5">
          <button
            type="button"
            onClick={() => setActiveTool('select')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition ${
              activeTool === 'select'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-200'
            }`}
            title="Auswahl-Werkzeug (Esc)"
          >
            <MousePointer2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeTool === 'zone-paint') {
                setActiveTool('select');
                return;
              }
              const visibleZones = project.zones.definitions.filter((z) =>
                isLayerEffectivelyVisible(z.layerId, project.layers),
              );
              if (visibleZones.length === 0) {
                addZoneDef();
              } else {
                const currentOk = visibleZones.some((z) => z.id === activeZoneId);
                if (!currentOk) setActiveZoneId(visibleZones[0].id);
                setActiveTool('zone-paint');
              }
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition ${
              activeTool === 'zone-paint'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-rose-800 hover:bg-rose-100'
            }`}
            title="Zonen-Pinsel (Bereiche malen · Shift+Mausrad = Pinselgröße)"
          >
            <Paintbrush className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Zonen</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setActiveTool(activeTool === 'zone-erase' ? 'select' : 'zone-erase')
            }
            className={`p-1 rounded text-xs font-medium transition ${
              activeTool === 'zone-erase'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-200'
            }`}
            title="Zonen-Radiergummi"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-slate-300 mx-0.5" />
          <button
            type="button"
            onClick={() =>
              setActiveTool(activeTool === 'dimension' ? 'select' : 'dimension')
            }
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition ${
              activeTool === 'dimension'
                ? 'bg-sky-700 text-white shadow-xs'
                : 'text-sky-900 hover:bg-sky-100'
            }`}
            title="Maßlinie für Handwerker zeichnen (2 Punkte anklicken · Shift = waagerecht/senkrecht)"
          >
            <MoveHorizontal className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Maßlinie</span>
          </button>
          <div className="w-px h-4 bg-slate-300 mx-0.5" />
          <button
            type="button"
            onClick={() => floorPlanInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-slate-700 hover:bg-slate-200"
            title="Grundriss importieren (PNG / JPG)"
          >
            <ImagePlus className="w-3.5 h-3.5 text-sky-700" />
            <span className="hidden lg:inline">Grundriss</span>
          </button>
          <button
            type="button"
            disabled={!hasFloorPlan}
            onClick={() => setActiveTool(activeTool === 'calibrate' ? 'select' : 'calibrate')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition disabled:opacity-35 ${
              activeTool === 'calibrate'
                ? 'bg-amber-600 text-white'
                : 'text-slate-700 hover:bg-slate-200'
            }`}
            title="2-Punkt-Maßstabskalibrierung"
          >
            <Ruler className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Kalibrieren</span>
          </button>
        </div>

        <input
          ref={floorPlanInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleFloorPlanFile}
        />

        {/* Arbeitsplatz-Gruppierung & Copy/Paste */}
        <div className="flex items-center bg-slate-100 rounded-md border border-slate-300 p-0.5 gap-0.5">
          <button
            type="button"
            disabled={!canGroup}
            onClick={() => groupSelectedItems()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-35"
            title="Auswahl als Arbeitsplatz gruppieren (Strg+G)"
          >
            <GroupIcon className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Arbeitsplatz</span>
          </button>
          <button
            type="button"
            disabled={!hasGroupedInSelection}
            onClick={ungroupSelected}
            className="p-1 rounded text-slate-700 hover:bg-slate-200 disabled:opacity-35"
            title="Gruppierung aufheben (Strg+Shift+G)"
          >
            <Ungroup className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-slate-300 mx-0.5" />
          <button
            type="button"
            disabled={!hasSelection}
            onClick={copySelection}
            className="p-1 rounded text-slate-700 hover:bg-slate-200 disabled:opacity-35"
            title="Kopieren (Strg+C) – auch komplette Arbeitsplätze"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!hasClipboard}
            onClick={pasteClipboard}
            className="p-1 rounded text-slate-700 hover:bg-slate-200 disabled:opacity-35"
            title="Auf aktive Ebene einfügen (Strg+V)"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-slate-300 mx-0.5" />
          <button
            type="button"
            disabled={!hasSelection}
            onClick={() => rotateSelectionBy(-90)}
            className="p-1 rounded text-slate-700 hover:bg-slate-200 disabled:opacity-35"
            title="90° links drehen (Shift+R)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!hasSelection}
            onClick={() => rotateSelectionBy(90)}
            className="p-1 rounded text-slate-700 hover:bg-slate-200 disabled:opacity-35"
            title="90° rechts drehen (R)"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Rechts: Ansicht & Snapping */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleClearance}
          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium border transition ${
            showClearance
              ? 'bg-amber-100 border-amber-400 text-amber-950'
              : 'bg-slate-100 border-slate-300 text-slate-500 hover:bg-white'
          }`}
          title="Arbeitsbereiche ein-/ausblenden"
        >
          {showClearance ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span className="hidden xl:inline">Arbeitsbereich</span>
        </button>

        <button
          type="button"
          onClick={toggleDimensionsVisible}
          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium border transition ${
            showDimensions
              ? 'bg-sky-100 border-sky-400 text-sky-950'
              : 'bg-slate-100 border-slate-300 text-slate-500 hover:bg-white'
          }`}
          title="Maßlinien global ein-/ausblenden"
        >
          <MoveHorizontal className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Maße</span>
        </button>

        <button
          type="button"
          onClick={toggleSnap}
          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium border transition ${
            snapEnabled
              ? 'bg-emerald-100 border-emerald-400 text-emerald-950'
              : 'bg-slate-100 border-slate-300 text-slate-500 hover:bg-white'
          }`}
          title="Snapping ein-/ausschalten (Alt pausiert temporär)"
        >
          <Magnet className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Snap</span>
        </button>

        <select
          value={gridSizeMm}
          onChange={(e) => setGridSizeMm(Number(e.target.value))}
          className="text-xs rounded-md border border-slate-300 bg-white px-1.5 py-1.5 text-slate-800 font-medium focus:outline-none"
          title="Rastergröße"
        >
          <option value={50}>5 cm</option>
          <option value={100}>10 cm</option>
          <option value={250}>25 cm</option>
        </select>

        <button
          type="button"
          onClick={onResetView}
          className="p-1.5 rounded-md bg-slate-100 border border-slate-300 text-slate-700 hover:bg-white"
          title="Ansicht zentrieren"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={resetGuiLayout}
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-slate-100 border border-slate-300 text-xs font-medium text-slate-700 hover:bg-white"
          title="GUI-Layout (Fensterpositionen & Breiten) auf Standard zurücksetzen"
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">GUI zurücksetzen</span>
        </button>
      </div>
    </header>
  );
};
