# 2D-Betriebs-Layout-Planer v2.1

Moderner, 100 % lokal im Browser laufender 2D-Stellplan- und Layout-Editor für Betriebsflächen – ganz ohne Server, ohne Login und ohne Installation.

**Live-App (GitHub Pages):** https://sehrgeehrterherrb-lab.github.io/layouter/

> **Datenschutz:** Alle Grundrisse, Stellpläne, Zonen und eigenen Betriebsmittel bleiben zu 100 % lokal auf dem Rechner des Nutzers (`IndexedDB` sowie eigene `.layouter`-Projekt- und `.layouter-bib`-Bibliotheksdateien). Es werden keinerlei Projektdaten an Server übertragen.

## Funktionsumfang
- **Reale Maße in Millimetern:** Grundriss-Import (`PNG`, `JPG`, `SVG` & mehrseitige `PDF` mit Seitenauswahl, 100 % offline) mit 2-Punkt-Maßstabskalibrierung – die Ebene *Grundriss* ist wie jede andere Ebene aktivierbar, sodass sich Wände, Bauelemente und Polygone direkt unter allen Varianten aufbauen lassen.
- **PowerToys-Lineal (`M`):** Direkter Maus-Modus in der oberen Leiste – zeigt beim Drüberfahren automatisch die **lichte Gangbreite (`↔`) & -höhe (`↕`)** im Raum sowie **4-Wege-Abstände zu Nachbarelementen** über Objekten; per Klicken & Ziehen misst es temporär jede beliebige Strecke (inkl. `ΔX`, `ΔY` und Winkel) ohne den Plan zu verändern.
- **2-Namespace-Bibliothek & skalierbare Bauelemente:** Schreibgeschützte Standard-Bibliothek ([standardLibrary.json](src/data/standardLibrary.json)) inkl. frei skalierbarer **Bauelemente** (`Wand`, `Trennwand`, `Säule / Träger`, `Tür` mit mitwachsendem Schwenkbereich, `Fenster`, `Hallentor`) + eigene lokale Vorlagen direkt aus dem Hauptplan speicherbar.
- **Direktes Formen-Werkzeug (in allen Ebenen):** Rechtecke, Kreise/Ellipsen und freie Polygone (als physischer Körper, gestrichelter Arbeitsbereich, schraffierter Fluchtweg oder Wand/Raum) direkt auf dem Haupt-Canvas zeichnen – mit Objekt-Snap, magnetischem Winkel-Snap (`45°`/`90°`), Live-Winkelanzeige, Spiegeln, Mehrfachauswahl, **1-Klick-Speichern in die Bibliothek** und **In Einzelformen zerlegen**.
- **Varianten- & Ebenen-Baum:** Root-Ebene *Grundriss* mit beliebig duplizierbaren Stellplan-Varianten, Unterebenen, Sichtbarkeit, Sperre, individueller **Deckkraft (0–100 %)** und Z-Reihenfolge.
- **Arbeitsplätze & Beschriftungen:** Mehrfachauswahl, Gruppierung (`Strg+G`), **gradgenaue Drehung** auch für Arbeitsplätze & Mehrfachauswahlen, verschiebbare Beschriftung, Einzel-Objekt-Labels, freie Textfelder & Sprechblasen-Kommentare sowie Copy & Paste kompletter Arbeitsplätze.
- **Bereiche / Zonen:** Pinsel & Radiergummi (ebenengebunden) mit automatischer `m²`-Berechnung und Vektor-Glättung (*Gerade* / *Weich*, Stufen 1–3).
- **Maßlinien für Handwerker:** 2-Punkt-Bemaßung mit freier Farbauswahl, Objekt- & Wand-Snap, `Shift`-Ortho und optionalen Zusatzlabels.
- **Druckfertiger Export:** Maßstabsgetreues PDF (DIN A4/A3 mit Ausschnittwahl, Titelblock, Maßstabsbalken & automatischer Legende), hochauflösendes PNG und Excel-fertige CSV-Stückliste.
- **Flexible Oberfläche & hohe Performance:** Frei verschieb- und abdockbare Panels (erweiterbar über eine zentrale Panel-Registry), Raster-Overlay mit einstellbarer Deckkraft & Linienabstand, flüssiges Zero-Render-Verschieben & -Drehen auch bei vielen Objekten.

## Lokal entwickeln, testen & bauen

```bash
npm install              # Abhängigkeiten installieren
npm run dev              # Entwicklungsserver
npm test                 # Unit-Tests (Vitest)
npm run build            # Web-Build (dist/)
npm run build:singlefile # Eigenständige Einzel-HTML-Datei (dist/index.html)
```

### Windows Desktop-App (`.exe` via Tauri v2)
- Der Ordner `src-tauri/` verpackt die Web-App als schlanke Windows-App (~8 MB, nutzt das eingebaute Edge WebView2 – kein Admin erforderlich).
- Der GitHub-Actions-Workflow [desktop-build.yml](.github/workflows/desktop-build.yml) baut vollautomatisch auf `windows-latest`:
  - **`Betriebs-Layout-Planer-portable.exe`** (direkt per Doppelklick startbar, ohne Installation)
  - **`Betriebs-Layout-Planer-setup.exe`** (deutscher User-Installer ohne Admin-Rechte)
  - **`Betriebs-Layout-Planer-offline.html`** (eigenständige Einzel-HTML-Datei)
- Auslöser: jederzeit per **„Run workflow“** im GitHub-Tab *Actions* oder automatisch bei jedem Versions-Tag (`v*`, erstellt direkt ein GitHub Release).

## Dokumentation für Entwickler & KI-Assistenten
- **[ARCHITECTURE.md](ARCHITECTURE.md):** Technischer Aufbau, Konva-Layer-Modell, Zero-Render-Muster und Anleitung zum Einbinden eigener Toolboxes (`PanelRegistry`).
- **[AGENTS.md](AGENTS.md):** Kompakter Einstieg & Architektur-Regeln speziell für KI-Coding-Agents.
- **[docs/FILE_FORMATS.md](docs/FILE_FORMATS.md):** Spezifikation der Dateiformate `.layouter`, `.layouter-bib` und `standardLibrary.json`.
- **[PFLICHTENHEFT.md](PFLICHTENHEFT.md):** Historische Ausgangsspezifikation aus Projektstart.
