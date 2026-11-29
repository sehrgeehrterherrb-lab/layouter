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
├── App.tsx                          # Haupt-Shell: Toolbar, DockColumns, Floating-Panels, Shortcuts
├── main.tsx                         # React-Einstiegspunkt
├── types/
│   └── layout.ts                    # Zentrales TypeScript-Datenmodell (Project, Layer, Item, ActiveTool ...)
├── store/
│   ├── useLayoutStore.ts            # Zustand-Store für Projekt, Bibliothek, Auswahl, Undo/Redo
│   └── useWorkspaceLayout.ts        # Zustand-Store für Panel-Docking, Floating-Fenster & Spaltenbreiten
├── registry/
│   ├── defaultPanelLayouts.ts       # Pure Standard-Positionen/Größen der eingebauten Panels (zyklenfrei)
│   └── panels.tsx                   # Zentrale Panel-Registry & `registerPanel()`-API für Toolboxes
├── data/
│   ├── standardLibrary.json         # Deklarative Standard-Betriebsmittel & skalierbare Bauelemente
│   └── defaultTemplates.ts          # Lädt & konvertiert `standardLibrary.json` in `EquipmentTemplate[]`
├── components/
│   ├── CanvasStage.tsx              # Interaktive 2D-Konva-Zeichenfläche (5 Layer, Zero-Render Drag/Rotate/Lineal)
│   ├── Toolbar.tsx                  # Obere Leiste (Datei, Undo/Redo, Maus-Modi inkl. Lineal, Transform, Snap, Raster)
│   ├── PanelBox.tsx                 # Gemeinsamer Container für alle andock- & abdockbaren Toolboxes
│   ├── LayerTreePanel.tsx           # Ebenen- & Variantenbaum (inkl. Deckkraft-Regler & Grundriss-Import)
│   ├── LibrarySidebar.tsx           # 2-Namespace-Bibliothek (Standard + Eigene, Suche, `.layouter-bib` Import/Export)
│   ├── InspectorPanel.tsx           # Eigenschaften-Inspektor (Item, Gruppe/Mehrfachauswahl, Form, Maß, Text) & Shortcuts
│   ├── ShapesPanel.tsx              # Toolbox „Formen zeichnen“ (Rechteck, Kreis, Polygon, Presets, Winkel-Snap)
│   ├── ToolsPanel.tsx               # Toolbox „Maße & Beschriftungen“ (Maßlinien mit Farbe, Text/Box/Sprechblase)
│   ├── ZonesPanel.tsx               # Toolbox „Bereiche / Zonen“ (Pinsel, Radiergummi, Vektor-Glättung, m²)
│   ├── FreePolygonShape.tsx         # Konva-Renderer für Rechtecke, Kreise & freie Polygone
│   ├── DimensionLineShape.tsx       # Konva-Renderer für Handwerker-Maßlinien
│   ├── AnnotationShape.tsx          # Konva-Renderer für Freitext, Textbox & Sprechblasen
│   ├── DecimalInput.tsx             # Draft-gepuffertes Zahlenfeld (erlaubt „0“, „0,8“, „1.25“ beim Tippen)
│   ├── CalibrationModal.tsx         # 2-Punkt-Maßstabskalibrierung für importierte Grundrisse
│   ├── PdfPagePickerModal.tsx       # Seitenauswahl für mehrseitige PDF-Grundrisse (per Portal)
│   ├── SaveToLibraryModal.tsx       # Auswahl als eigene Vorlage in die Bibliothek speichern (per Portal)
│   └── ExportModal.tsx              # Druckfertiger Export (PDF A4/A3, PNG, CSV-Stückliste, Ausschnitt)
└── utils/
    ├── geometry.ts                  # Bounds, Rotation, Skalierung (Bauelemente), Spiegeln, Polygon-Metriken
    ├── rulerGeometry.ts             # Vektor-Raycasting für das PowerToys-Lineal (Gangbreiten & 4-Wege-Objektabstände)
    ├── layerTree.ts                 # Baum-Sichtbarkeit, Sperre, Deckkraft-Vererbung & Painter-Order (Z-Index)
    ├── planExport.ts                # Maßstabsgetreuer PDF/PNG/CSV-Export
    ├── floorPlanImport.ts           # Offline-Import von PNG, JPG, SVG & PDF (via pdfjs-dist)
    ├── zoneCanvas.ts                # Offscreen-Canvas-Rendering & Bresenham-Pinsel für Raster-Zonen
    ├── zoneSmoothing.ts             # Marching-Squares & Chaikin/Douglas-Peucker Vektor-Glättung für Zonen
    ├── storage.ts                   # IndexedDB-Persistenz + Datei-Download/Upload-Helfer
    ├── units.ts                     # Formatierung (`mm`/`cm`/`m`), Locale-Parsing & Winkel-Normalisierung
    └── __tests__/                   # Vitest Unit-Tests für die Kern-Rechenmodule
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

Docking (links/rechts), Drag-and-Drop-Umsortierung, Abdocken als schwebendes Fenster, Resize, `localStorage`-Persistenz und GUI-Reset funktionieren dadurch automatisch.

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
