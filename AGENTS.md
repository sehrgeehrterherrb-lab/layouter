# AGENTS.md – Leitfaden für KI-Coding-Agents

Dieses Repository enthält den **2D-Betriebs-Layout-Planer** (React 19 + TypeScript + Vite 6 + Tailwind 4 + Konva + Zustand, 100 % offline/local-first).

## Schnellstart-Befehle

```bash
npm test                 # Vitest Unit-Tests (muss grün sein)
npm run build            # tsc -b && vite build (Web-Bundle)
npm run build:singlefile # tsc -b && vite build --mode singlefile (Einzel-HTML dist/index.html)
```

> Hinweis für Deployments: Immer **sowohl** `npm test` als auch `npm run build` und `npm run build:singlefile` prüfen, da Nutzer die App sowohl über GitHub Pages als auch als einzelne Offline-HTML-Datei (`dist/index.html`) verwenden.

---

## Zentrale Architektur-Invarianten (unbedingt beachten!)

1. **Alle Koordinaten & Maße intern in Millimetern (`mm`):**
   - Niemals Pixel als gespeicherte Fachwerte verwenden. Bildschirm-Abstände im Konva-Canvas immer über `/ scale` bzw. `* (1 / scale)` skalieren.
2. **Zero-Render bei hochfrequenten Canvas-Events:**
   - In `CanvasStage.tsx` und `src/components/canvas/*` dürfen `onMouseMove`, `onDragMove` (Multi-Drag, Einzel-/Gruppen-Rotation), Cursor-Koordinaten, Zonen-Pinselvorschau und das PowerToys-Lineal **keinen** React-`useState` pro Frame triggern.
   - Stattdessen Konva-Node-Refs (`itemNodeRefs`, `polyNodeRefs`, `wsBorderNodeRefs`, `wsLabelNodeRefs`, `pivotGroupRef`, `rulerShapeRef`, `zoneCursorRef`) bzw. DOM-Refs (`coordTextRef`) direkt aktualisieren + `.batchDraw()`, und erst in `onDragEnd` einmalig in `useLayoutStore` committen.
3. **Grundrissbild & Foto-Assets nie in Undo/Redo oder Zeitreise duplizieren:**
   - In `src/store/useLayoutStore.ts` für History-Snapshots immer `cloneProjectForHistory(project)` verwenden (nicht rohes `structuredClone(project)`), damit `floorPlan.imageDataUrl` und `photoAssets` als unveränderliche String-Referenzen geteilt bleiben.
   - Zeitreise-Stände (`TimeMachineSnapshot`) strippen Binärdaten über `stripBinaryAssetsFromProject(...)` und werden bei Vorschau über `hydrateSnapshotForPreview(...)` mit Grundriss & Fotos rehydriert.
4. **Modals immer per React-Portal rendern:**
   - `PanelBox.tsx` nutzt `backdrop-blur-[2px]`, was einen CSS Containing Block erzeugt. Vollbild-Modals (`PdfPagePickerModal`, `PhotoCropModal`, `SaveToLibraryModal`, `CalibrationModal`, `ExportModal`, `ZspImportModal`, `StandardLayerPromptModal`, `HelpModal`, `ChangelogModal`) müssen daher per `createPortal(..., document.body)` mit hohem `z-index` (z. B. `z-[100]`) gerendert werden, damit sie nie im Seitenpanel abgeschnitten werden.
5. **Ampel-Ebenen, Vererbung & Grundriss-Root:**
   - `ROOT_FLOORPLAN_LAYER_ID` (`layer-floorplan`) ist der Baum-Root, aber seine Sichtbarkeit, Sperre und Deckkraft gelten nur für den Grundriss selbst – **nicht** vererbend auf die darunterliegenden Varianten (siehe `src/utils/layerTree.ts` + Tests).
   - **Ampel-System:** Varianten sind reine Ordner-Knoten; ein Klick auf eine Arbeits-Ebene schaltet genau diese Ebene auf Grün (aktiv/entsperrt) und sperrt alle übrigen (Rot), ein zweiter Klick sperrt alles. Gesperrte Ebenen dürfen auf dem Canvas weder selektierbar noch bearbeitbar sein.
   - Sichtbarkeit von Objekten, Zonen, Maßlinien, Texten und Formen wird konsequent über die Ebenen-Logik gesteuert.
6. **Zahlenfelder mit Dezimaleingabe:**
   - Für Meter-/Zentimeter-/Grad-Eingaben `DecimalInput` (`src/components/DecimalInput.tsx`) verwenden, damit Zwischenstände wie `0`, `0,` oder leeres Feld beim Tippen nicht sofort von der Validierung überschrieben werden.
7. **Toolboxes über die Panel-Registry & Multimonitor-Popout:**
   - Neue andockbare Panels in `src/registry/panels.tsx` (und Standard-Layout in `src/registry/defaultPanelLayouts.ts` bzw. dynamisch über `registerPanel()`) eintragen – keine Hardcodierung mehr in `App.tsx`.
   - Panels können über `ExternalPanelsWindow.tsx` (`dock: 'external'`) per React-Portal in ein 2.-Monitor-Fenster ausgelagert werden; Panel-Komponenten dürfen daher nicht hart von `window` im Hauptfenster ausgehen, wenn sie auf Viewport/DOM zugreifen.
   - Trennung beachten: **Obere Toolbar** = Maus-Modi & Orientierungshilfen (`Auswählen`, `Verschieben`, `Lineal`, `Snap`, `Raster`); **Toolboxes** = Werkzeuge, die Plan-Inhalte erzeugen.
8. **100 % Offline / Keine externen Requests:**
   - Keine CDN-Skripte, Google Fonts oder Telemetrie hinzufügen. PDF.js-Worker muss lokal gebündelt bleiben (`src/utils/floorPlanImport.ts`).
9. **Changelog & Dokumentation bei jedem Push sauber mitpflegen:**
   - Bei neuen Funktionen oder Fixes vor dem Push `src/data/changelog.ts` um kurze, verständliche Stichpunkte ergänzen (nicht ausufernd); `APP_VERSION` ergibt sich automatisch aus dem obersten Eintrag.
   - Bei neuen Features, neuen Modulen, Architektur-Änderungen oder Dateiformat-Erweiterungen **immer gleichzeitig** die betroffenen Dokus aktualisieren: `README.md`, `ARCHITECTURE.md`, `docs/FILE_FORMATS.md` und `AGENTS.md`.

---

## Dateikarte (Wo finde ich was?)

| Aufgabe | Dateien |
| :--- | :--- |
| Datenmodell & Typen | `src/types/layout.ts`, `docs/FILE_FORMATS.md` |
| State, Aktionen, Undo/Redo | `src/store/useLayoutStore.ts`, `src/store/slices/*.ts` |
| Panel-Docking, Toolbox-API & 2. Monitor | `src/registry/panels.tsx`, `src/registry/defaultPanelLayouts.ts`, `src/store/useWorkspaceLayout.ts`, `src/components/PanelBox.tsx`, `src/components/ExternalPanelsWindow.tsx` |
| Eigenschaften-Inspektor & Tastenkürzel | `src/components/InspectorPanel.tsx`, `src/components/inspector/*.tsx` |
| Canvas, Drag/Rotate, Snap, Lineal | `src/components/CanvasStage.tsx`, `src/components/canvas/*`, `src/components/FreePolygonShape.tsx` |
| Geometrie, Union & PowerToys-Raycasting | `src/utils/geometry.ts`, `src/utils/polygonUnion.ts`, `src/utils/rulerGeometry.ts` |
| Grundriss-Import, S/W-Filter & ZSP-Import | `src/utils/floorPlanImport.ts`, `src/utils/floorPlanFilter.ts`, `src/utils/zspImport.ts`, `src/utils/projectFileLoader.ts` |
| ZIP-Archiv, Zeitreise & Fotos auf Ebenen | `src/utils/projectArchive.ts`, `src/utils/timeMachine.ts`, `src/utils/photoUtils.ts`, `src/components/TimeMachineBar.tsx`, `src/components/PhotoShape.tsx`, `src/components/PhotoCropModal.tsx` |
| Ebenen-Baum, Ampel-Sperre & Z-Order | `src/utils/layerTree.ts`, `src/components/LayerTreePanel.tsx` |
| Standardbibliothek | `src/data/standardLibrary.json`, `src/data/defaultTemplates.ts` |
| Changelog, Hilfe & Versions-Popup | `src/data/changelog.ts`, `src/components/ChangelogModal.tsx`, `src/components/HelpModal.tsx` |
| PDF / PNG / CSV Export | `src/utils/planExport.ts`, `src/utils/export/*.ts`, `src/utils/exportTypography.ts`, `src/components/ExportModal.tsx` |
| Unit-Tests (Vitest) | `src/utils/__tests__/*.test.ts` |

Ausführliche Architekturerklärungen stehen in [ARCHITECTURE.md](ARCHITECTURE.md).
