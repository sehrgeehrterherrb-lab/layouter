# 2D-Betriebs-Layout-Planer v3.0

Moderner, 100 % lokal im Browser (oder als Windows-Desktop-App) laufender 2D-Stellplan- und Layout-Editor für Betriebsflächen – ganz ohne Server, ohne Login und ohne Installation.

**Live-App (GitHub Pages):** https://sehrgeehrterherrb-lab.github.io/layouter/

> **Datenschutz:** Alle Grundrisse, Stellpläne, Zonen und eigenen Betriebsmittel bleiben zu 100 % lokal auf dem Rechner des Nutzers (`IndexedDB` sowie eigene `.layouter`-Projekt- und `.layouter-bib`-Bibliotheksdateien). Es werden keinerlei Projektdaten an Server übertragen.

## Funktionsumfang
- **Reale Maße in Millimetern & Grundriss-Nachbearbeitung:** Grundriss-Import (`PNG`, `JPG`, `SVG`, mehrseitige `PDF` mit Seitenauswahl sowie **ZSP-Layout `.zsplayout` / `.zip`** inkl. Vektor-Grundriss, 100 % offline) mit 2-Punkt-Maßstabskalibrierung, **S/W- & Graustufen-Filter** und zerstörungsfreiem **Grundriss-Radiergummi**. Projekt- und Bibliotheksdateien lassen sich zudem direkt per **Drag & Drop** ins Fenster ziehen.
- **PowerToys-Lineal (`M`) & Live-Abstände:** Direkter Maus-Modus in der oberen Leiste – zeigt beim Drüberfahren automatisch die **lichte Gangbreite (`↔`) & -höhe (`↕`)** im Raum (inkl. Grundriss-Wände) sowie **4-Wege-Abstände zu Nachbarelementen** über Objekten; per Klicken & Ziehen misst es temporär jede beliebige Strecke (inkl. `ΔX`, `ΔY` und Winkel). Auch beim Verschieben von Objekten werden Live-Abstände eingeblendet.
- **2-Namespace-Bibliothek, Bauelemente & Fuhrpark:** Einklappbare Kategorien mit Suche in der schreibgeschützten Standard-Bibliothek ([standardLibrary.json](src/data/standardLibrary.json)) – inkl. frei skalierbarer **Bauelemente** (`Wand`, `Trennwand`, `Säule / Träger`, `Tür` mit rundem Schwenkbereich, `Doppeltür`, `Fenster`, `Hallentor`, `Parkplatz`, `Ladesäule`) und **Corporate-Fahrzeugen** – plus eigene lokale Vorlagen mit frei wählbaren Kategorien direkt aus dem Hauptplan speicherbar.
- **Direktes Formen-Werkzeug (in allen Ebenen):** Rechtecke, Kreise/Ellipsen, Linien und freie Polygone (als physischer Körper, gestrichelter Arbeitsbereich, schraffierter Fluchtweg oder Wand/Raum) direkt auf dem Haupt-Canvas zeichnen – mit Objekt-Snap, magnetischem Winkel-Snap (`45°`/`90°`), Live-Winkelanzeige, Spiegeln, **Formen verschmelzen (Polygon-Union)**, **1-Klick-Speichern in die Bibliothek** und **In Einzelformen zerlegen**.
- **Varianten- & Ampel-Ebenen-Baum:** Root-Ebene *Grundriss* mit beliebig duplizierbaren Stellplan-Varianten (Ordner-Knoten), Unterebenen, Sichtbarkeit, individueller **Deckkraft (0–100 %)** und intuitivem **Ampel-System** (Grün = aktiv bearbeitbar, Rot = gesperrt, keine versehentliche Auswahl auf gesperrten Ebenen) inkl. automatischer Objekt-Stapelung nach vorn.
- **Zeitreise (Versionsverlauf) & kompaktes `.layouter`-ZIP-Archiv:** Intelligente, aktivitätsbasierte Auto-Stände (ohne Spam bei schnellem `Strg+S` und ohne Leer-Snapshots bei offenem Fenster), Sicherheits-Stände vor Großaktionen, anpinnbare **Meilensteine (★)** und ein eleganter Zeitreise-Schieberegler direkt am Canvas – inkl. **Zeitreise-Copy-&-Paste** (Objekte/Fotos aus einem alten Stand mit `Strg+C` kopieren und im Live-Stand mit `Strg+V` einfügen). Alle Stände und Medien werden kompakt und dedupliziert in der `.layouter`-Datei (ZIP-Container, 100 % abwärtskompatibel zu älteren JSON-`.layouter`-Dateien) mitgespeichert.
- **Referenzfotos auf Ebenen (Rollout- & Handwerker-Hinweise):** Fotos über die Toolbox *Maße & Beschriftungen* oder direkt per **`Strg+V` aus der Zwischenablage** (z. B. nach `Win+Shift+S`) auf jeder Ebene einfügen – automatisch kompakt komprimiert, frei skalier- & drehbar, mit Bildunterschrift, optionalem **Zeiger-Pfeil**, **Zuschneide- & 90°-Dreh-Dialog** sowie vollständigem PDF-/PNG-Export.
- **Arbeitsplätze & Beschriftungen:** Mehrfachauswahl, Gruppierung (`Strg+G`), **gradgenaue Drehung** auch für Arbeitsplätze & Mehrfachauswahlen, verschiebbare Beschriftung, Einzel-Objekt-Labels, freie Textfelder (inkl. vertikaler Ausrichtung) & Sprechblasen-Kommentare sowie Copy & Paste kompletter Arbeitsplätze.
- **Bereiche / Zonen:** Pinsel & Radiergummi (ebenengebunden) mit automatischer `m²`-Berechnung und Vektor-Glättung (*Gerade* / *Weich*, Stufen 1–3).
- **Maßlinien für Handwerker:** 2-Punkt-Bemaßung mit freier Farbauswahl (Excel-Farbwähler), Objekt- & Wand-Snap, `Shift`-Ortho und optionalen Zusatzlabels.
- **Druckfertiger Export:** Maßstabsgetreues PDF (DIN A4/A3 mit Ausschnittwahl, Titelblock, Maßstabsbalken & automatischer Legende) und hochauflösendes PNG in den Stilen **Farbe**, **Schwarz-Weiß** oder **Blaupause** mit konsistenter DIN-Typografie, feinen Maßlinien und einstellbarer **Beschriftungs-Skalierung (`Aus` oder frei `0–250 %`)** sowie Excel-fertige CSV-Stückliste.
- **Flexible Oberfläche & Multimonitor-Modus:** Kompaktes Corporate-Ribbon mit Hilfe-Onepager, Tastenkürzel-Übersicht und „Was ist neu?“-Changelog; frei verschieb- und abdockbare Panels sowie **2.-Monitor-Werkzeugfenster** per 1 Klick (100 % Zeichenfläche auf Monitor 1); flüssiges Zero-Render-Verschieben & -Drehen auch bei vielen Objekten.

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
