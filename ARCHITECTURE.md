# Architektur-Leitfaden – 2D-Betriebs-Layout-Planer

Dieses Dokument richtet sich an Entwicklerinnen und Entwickler, die den Code verstehen, erweitern oder eigene Toolboxes, Betriebsmittel oder Export-Funktionen ergänzen möchten.

> Für einen schnellen KI-Einstieg siehe [AGENTS.md](AGENTS.md).  
> Für die Dateiformate `.layouter` und `.layouter-bib` siehe [docs/FILE_FORMATS.md](docs/FILE_FORMATS.md).

---

## 1. Kernprinzipien

1. **100 % Local-First & Offline:** Kein Backend, kein Login, keine externen CDN-Aufrufe. Alle Projektdaten werden automatisch in `IndexedDB` (`src/utils/storage.ts`) gespeichert und lassen sich als eigenständige `.layouter`-Dateien austauschen.
2. **Reale Maße in Millimetern (`mm`):** Sämtliche Weltkoordinaten, Größen, Abstände und Pinselradien werden intern konsequent in **Millimetern** gespeichert. Zoom (`scale`) und Pan (`stagePos`) sind reine Darstellungs-Transformationen der Konva-`Stage`.
3. **Drehpunkt = Mitte des physischen `body`:** Bei zusammengesetzten Betriebsmitteln (`EquipmentTemplate`) liegt der lokale Ursprung `(0, 0)` immer im Zentrum der physischen `role: 'body'`-Teile – unabhängig von optionalen `role: 'clearance'`-Arbeitsbereichen (`centerPartsOnBody` in `src/utils/geometry.ts`).
4. **Selbstenthaltende Projektdateien:** Jedes verwendete Template wird in `project.embeddedTemplates` mitgespeichert, sodass `.layouter`-Dateien ohne dieselbe lokale Bibliothek geöffnet werden können.
5. **Dual-Build (Web & Single-File):** `npm run build` erzeugt das normale Web-Bundle für GitHub Pages; `npm run build:singlefile` verpackt alles (inkl. PDF.js-Worker) in eine einzige `dist/index.html`.

---

## 2. Verzeichnisstruktur

```text
src/
├── App.tsx                          # Haupt-Shell: Ribbon-Toolbar, DockColumns, Floating- & 2.-Monitor-Panels, Drag-&-Drop, Shortcuts
├── main.tsx                         # React-Einstiegspunkt
├── types/
│   └── layout.ts                    # Zentrales TypeScript-Datenmodell (Project, Layer, Item, ActiveTool, FloorPlanFilter ...)
├── store/
│   ├── useLayoutStore.ts            # Zustand-Store-Fassade (kombiniert alle Fach-Slices zu einem Store)
│   ├── slices/                      # Fach-Slices (projectHistory, timeMachine, floorPlan, layer, library, selectionItem, clipboard, zone, annotation, photo, polygon, templateConversion, viewSettings) + helpers/types
│   ├── useWorkspaceLayout.ts        # Zustand-Store für Panel-Docking, Floating-/External-Fenster & Spaltenbreiten
│   └── useToastStore.ts             # Globale Benachrichtigungs-Toasts (Speichern, Import, Hinweise)
├── registry/
│   ├── defaultPanelLayouts.ts       # Pure Standard-Positionen/Größen der eingebauten Panels (zyklenfrei)
│   └── panels.tsx                   # Zentrale Panel-Registry & `registerPanel()`-API für Toolboxes
├── data/
│   ├── standardLibrary.json         # Deklarative Standard-Betriebsmittel, Bauelemente & Fahrzeuge
│   ├── defaultTemplates.ts          # Lädt & konvertiert `standardLibrary.json` in `EquipmentTemplate[]`
│   └── changelog.ts                 # Versions-Historie & `APP_VERSION` (automatisch aus dem obersten Eintrag)
├── components/
│   ├── CanvasStage.tsx              # Orchestrator der 2D-Konva-Zeichenfläche (Refs, Store-Selektoren, Wheel/Drop, 5-Layer-<Stage>)
│   ├── canvas/                      # Modulare Canvas-Hooks (`useCanvasViewport`, `useCanvasSceneData`, `useSnapGuides`, `useMultiDragSession`, `useRotationInteraction`, `useRulerInteraction`, `useZoneBrushInteraction`, `useDrawingInteractions`), 5 Konva-Layer (`BackgroundLayer`, `UnderlayShapesLayer`, `ItemsLayer`, `ForegroundLayer`, `OverlayLayer`), `rulerRenderer`, `CanvasBanners` & `types`
│   ├── Toolbar.tsx                  # Kompakte Corporate-Ribbon-Leiste (Datei, Undo/Redo, Maus-Modi, Transform, Snap, Raster, Monitor-Popout)
│   ├── PanelBox.tsx                 # Gemeinsamer Container für alle andock-, abdock- & auslagerbaren Toolboxes
│   ├── ExternalPanelsWindow.tsx     # Multimonitor-Popout-Fenster (`window.open` + React-Portal + Stylesheet-Sync)
│   ├── LayerTreePanel.tsx           # Ebenen- & Variantenbaum mit Ampel-Sperre, Deckkraft-Regler, Grundriss-Import & S/W-Filter
│   ├── LayerSelectOptions.tsx       # Hierarchische Ebenen-Dropdown-Optionen mit Varianten-Pfaden
│   ├── LibrarySidebar.tsx           # 2-Namespace-Bibliothek (einklappbare Kategorien, Suche, `.layouter-bib` Import/Export)
│   ├── InspectorPanel.tsx           # Verteiler-Fassade für Eigenschaften-Inspektor & Tastenkürzel
│   ├── inspector/                   # Auswahl-spezifische Inspektor-Komponenten (Item, Workstation, MultiItem, Dimension, Annotation, Polygon, MultiPolygon, Photo, Empty, Shortcuts, GroupTransformControls)
│   ├── ShapesPanel.tsx              # Toolbox „Formen zeichnen“ (Rechteck, Kreis, Linie, Polygon, Union, Presets, Winkel-Snap)
│   ├── ToolsPanel.tsx               # Toolbox „Maße & Beschriftungen“ (Maßlinien, Text/Box/Sprechblase)
│   ├── ZonesPanel.tsx               # Toolbox „Bereiche / Zonen“ (Pinsel, Radiergummi, Vektor-Glättung, m²)
│   ├── FreePolygonShape.tsx         # Konva-Renderer für Rechtecke, Kreise, Linien & freie Polygone
│   ├── DimensionLineShape.tsx       # Konva-Renderer für Handwerker-Maßlinien
│   ├── AnnotationShape.tsx          # Konva-Renderer für Freitext, Textbox & Sprechblasen (inkl. vertikaler Ausrichtung)
│   ├── PhotoShape.tsx               # Konva-Renderer für Referenzfotos auf Ebenen (Crop, Resize, Rotate, Zeiger, Unterschrift)
│   ├── TimeMachineBar.tsx           # Einblendbare Zeitreise-Leiste (Scrubber, Meilensteine ★, Wiederherstellen)
│   ├── ColorPickerPopover.tsx       # Excel-artiger Farbwähler mit Standard- & Freifarben
│   ├── DecimalInput.tsx             # Draft-gepuffertes Zahlenfeld (erlaubt „0“, „0,8“, „1.25“ beim Tippen)
│   ├── ToastHost.tsx                # Anzeige-Overlay für globale Toast-Meldungen
│   ├── CalibrationModal.tsx         # 2-Punkt-Maßstabskalibrierung für importierte Grundrisse (per Portal)
│   ├── PdfPagePickerModal.tsx       # Seitenauswahl für mehrseitige PDF-Grundrisse (per Portal)
│   ├── PhotoCropModal.tsx           # Vollbild-Zuschneide- & 90°-Dreh-Dialog für Referenzfotos (per Portal)
│   ├── ZspImportModal.tsx           # Import-Dialog für `.zsplayout` / `.zip` Projekte (per Portal)
│   ├── SaveToLibraryModal.tsx       # Auswahl als eigene Vorlage inkl. Kategoriewahl/-anlage speichern (per Portal)
│   ├── StandardLayerPromptModal.tsx # Rückfrage-Dialog beim Zeichnen auf fachfremden Ebenen (per Portal)
│   ├── ExportModal.tsx              # Druckfertiger Export (PDF A4/A3, PNG, Farbe/SW/Blaupause, CSV-Stückliste, per Portal)
│   ├── HelpModal.tsx                # Onepager-Kurzleitfaden & Tastenkürzel-Hilfe (per Portal)
│   └── ChangelogModal.tsx           # „Was ist neu?“-Versions-Popup beim ersten Start einer neuen Version (per Portal)
└── utils/
    ├── geometry.ts                  # Bounds, Rotation, Skalierung (Bauelemente), Spiegeln, Polygon-Metriken
    ├── polygonUnion.ts              # Geometrisches Verschmelzen (Union) ausgewählter Formen/Polygone
    ├── rulerGeometry.ts             # Vektor-Raycasting für das PowerToys-Lineal (Gangbreiten & 4-Wege-Objektabstände)
    ├── layerTree.ts                 # Baum-Sichtbarkeit, Ampel-Sperre, Deckkraft-Vererbung & Painter-Order (Z-Index)
    ├── planExport.ts                # Re-Export-Fassade für PDF/PNG/CSV-Export
    ├── export/                      # Modulare Export-Pipeline (`types`, `palette`, `layout`, `assets`, `viewportRenderer`, `sheetRenderer`, `pdfExport`, `pngExport`, `csvExport`)
    ├── exportTypography.ts          # Reine DIN-Schrift- & Maßlinien-Metriken in Papier-mm (A4/A3-konsistent, skalierbar)
    ├── floorPlanImport.ts           # Offline-Import von PNG, JPG, SVG & PDF (via pdfjs-dist)
    ├── floorPlanFilter.ts           # Zerstörungsfreie Grundriss-Filter (Graustufen, S/W-Schwellwert) & Radiergummi-Renderer
    ├── zspImport.ts                 # Parser & Konverter für ZSP-Layout-Dateien (`.zsplayout` & Export-`.zip`)
    ├── projectArchive.ts            # `.layouter`-ZIP-Container v3.0 (Assets dedupliziert + Zeitreise-History, abwärtskompatibel)
    ├── timeMachine.ts               # Zeitreise-Engine (Aktivitäts-Score, Strg+S-Coalescing, Alters-Ausdünnung, Vorschau-Hydration)
    ├── photoUtils.ts                # Clientseitige Foto-Kompression (max. 1280 px JPEG) & 90°-Drehung
    ├── projectFileLoader.ts         # Vereinheitlichtes Öffnen per Dialog oder Drag & Drop (ZIP/JSON `.layouter`, `.zsplayout`, `.zip`, `.layouter-bib`)
    ├── zoneCanvas.ts                # Offscreen-Canvas-Rendering & Bresenham-Pinsel für Raster-Zonen
    ├── zoneSmoothing.ts             # Marching-Squares & Chaikin/Douglas-Peucker Vektor-Glättung für Zonen
    ├── storage.ts                   # IndexedDB-Persistenz, File-System-Handle (Strg+S) & Datei-Download/Upload-Helfer
    ├── units.ts                     # Formatierung (`mm`/`cm`/`m`), Locale-Parsing & Winkel-Normalisierung
    └── __tests__/                   # Vitest Unit-Tests für Kern-Rechenmodule, Importer, Filter & Changelog
```

---

## 3. Zeichenfläche: Die 5 Konva-Layer & Zero-Render-Architektur

`CanvasStage.tsx` rendert alle Inhalte auf einer einzelnen `<Stage>` mit **5 getrennten `<KonvaLayer>`-Ebenen** (von unten nach oben):

1. **Layer 1 (Hintergrund):** Importiertes Grundriss-Bild → Raster-Overlay (als **ein** gebatchtes `<Shape>`) → Zonen-Flächen (Offscreen-Raster oder geglättete Vektor-Polygone).
2. **Layer 2 (`bgLayerRef`):** Freie Formen auf der Ebene `Grundriss` + gestrichelte Arbeitsplatz-Rahmen.
3. **Layer 3 (`itemsLayerRef`):** Alle platzierten Betriebsmittel & skalierbaren Bauelemente (`visibleItems`).
4. **Layer 4 (`fgLayerRef`):** Freie Formen auf Vordergrund-Ebenen, Zonen-Labels, Arbeitsplatz-Beschriftungen, Maßlinien, Texte/Sprechblasen sowie der gemeinsame Dreh-Pivot für Mehrfachauswahl.
5. **Layer 5 (`listening={false}`):** Nicht-interaktive Overlays: Snap-Hilfslinien, Auswahlrahmen (Marquee), Kalibrierungspunkte, Zeichen-Vorschauen (Formen, Polygone, Maßlinien), Zonen-Pinselkreis und das **PowerToys-Lineal** (`rulerShapeRef`).

### Performance-Muster (Zero-Render bei 60 fps)
Um Verzögerungen („Gummischnur-Effekt“) bei großen Hallenplänen zu vermeiden, werden hochfrequente Maus-Interaktionen **nicht** über React-State gerendert:
- **Multi-Drag:** Alle mitbewegten Konva-Nodes (`itemNodeRefs`, `polyNodeRefs`, `wsBorderNodeRefs`, `wsLabelNodeRefs`, `pivotGroupRef`) werden in `onDragMove` direkt per `.position(...)` verschoben und über `.batchDraw()` neu gezeichnet. Erst in `onDragEnd` erfolgt ein einziger Store-Commit.
- **Live-Rotation (Einzel & Gruppe):** Dreh-Griffe transformieren die Konva-Nodes imperativ in `onDragMove`; der Store wird erst bei `onDragEnd` einmalig aktualisiert (mit exakt einem Undo-Snapshot).
- **Cursor-Koordinaten, Zonen-Pinsel & PowerToys-Lineal:** Aktualisieren direkt über DOM-/Konva-Refs (`coordTextRef`, `zoneCursorRef`, `rulerShapeRef`) ohne React-Re-Render bei Mausbewegung.
- **Snap-Cache:** Alle Snap-Zielkanten (`targetXs`/`targetYs`) werden einmalig bei `onDragStart` berechnet; `setSnapGuides` feuert nur bei geänderter Hilfslinien-Signatur.
- **Zero-Copy Undo/Redo:** `cloneProjectForHistory()` in `useLayoutStore.ts` teilt die unveränderliche `floorPlan.imageDataUrl`-Referenz zwischen Snapshots, statt mehr-MB-große Grundrisse bis zu 50× im Speicher zu kopieren.

---

## 4. Erweiterungspunkte (APIs)

### A) Neue Toolbox (Panel) über die Panel-Registry einbinden

Alle andock- und abdockbaren Panels laufen zentral über [src/registry/panels.tsx](src/registry/panels.tsx).  
Eine neue Toolbox benötigt nur eine Komponente mit `<PanelBox panelId="...">` und einen `registerPanel(...)`-Aufruf:

```tsx
import { registerPanel } from './registry/panels';
import { PanelBox } from './components/PanelBox';
import { Wrench } from 'lucide-react';

const MeinWerkzeugPanel: React.FC = () => (
  <PanelBox
    panelId="mein-panel"
    title="Mein Werkzeug"
    icon={<Wrench className="w-3.5 h-3.5 text-amber-800" />}
    tone="amber"
  >
    <div className="p-2.5 text-xs">Eigene Steuerelemente ...</div>
  </PanelBox>
);

registerPanel({
  id: 'mein-panel',
  grows: false,
  defaultLayout: {
    id: 'mein-panel',
    dock: 'right',
    order: 5,
    open: true,
    x: 460,
    y: 180,
    width: 300,
    height: 280,
  },
  render: () => <MeinWerkzeugPanel key="mein-panel" />,
});
```

Docking (links/rechts), Drag-and-Drop-Umsortierung, Abdocken als schwebendes Fenster, **Auslagern ins 2.-Monitor-Fenster (`ExternalPanelsWindow.tsx`)**, Resize und `localStorage`-Persistenz funktionieren dadurch automatisch.

> **Hinweis zum Multimonitor-Modus:** `ExternalPanelsWindow.tsx` öffnet per `window.open(...)` ein separates Browser-/WebView2-Fenster, spiegelt sämtliche Stylesheets des Hauptfensters hinein und rendert alle mit `dock: 'external'` markierten Panels über `createPortal(...)` im selben React- und Zustand-Kontext – ohne IPC-Serialisierung oder State-Duplizierung. Beim Schließen des zweiten Fensters docken alle Panels automatisch an ihrer gemerkten Position (`previousDock`) wieder im Hauptfenster an.

### B) Neue Standard-Betriebsmittel oder Bauelemente hinzufügen

Einfach einen neuen Eintrag in [src/data/standardLibrary.json](src/data/standardLibrary.json) anlegen – ganz ohne TypeScript-Änderung. Details zu allen Feldern (`widthMm`, `depthMm`, `clearanceDepthMm`, `resizable`, `clearanceScalesWithWidth`, `parts`) stehen in [docs/FILE_FORMATS.md](docs/FILE_FORMATS.md).

### C) Neues Canvas-Werkzeug (`ActiveTool`) ergänzen

1. Neuen Tool-Namen in `ActiveTool` ([src/types/layout.ts](src/types/layout.ts)) aufnehmen.
2. Button in [Toolbar.tsx](src/components/Toolbar.tsx) (für Maus-Modi/Hilfen) oder in einer Toolbox (für Plan-Inhalte) ergänzen.
3. Interaktion in `CanvasStage.tsx` (`handleStageMouseDown` / `Move` / `Up`, `listening`-Ausschluss der Objekt-Layer und ggf. Overlay auf Layer 5) anbinden.

---

## 5. Entwicklung, Tests & Build

```bash
npm install              # Abhängigkeiten installieren
npm run dev              # Lokaler Entwicklungsserver (HMR)
npm test                 # Vitest Unit-Tests einmalig ausführen
npm run test:watch       # Vitest im Watch-Modus
npm run build            # TypeScript-Prüfung (tsc -b) + Produktions-Web-Build (dist/)
npm run build:singlefile # Eigenständige Offline-Einzeldatei (dist/index.html)
```

Der GitHub-Pages-Workflow (`.github/workflows/deploy.yml`) führt bei jedem Push auf `main` automatisch `npm ci` → `npm test` → `npm run build` aus.  
Zusätzlich baut der Desktop-Workflow (`.github/workflows/desktop-build.yml`) über **Tauri v2** (`src-tauri/`) auf Knopfdruck oder bei `v*`-Tags automatisch eine portable Windows-`.exe`, einen deutschen User-Installer (`currentUser`, ohne Admin-Rechte) und die Offline-Einzeldatei (`dist/index.html`).
