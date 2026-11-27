# 2D-Betriebs-Layout-Planer v2.1

Moderner, 100 % lokal im Browser laufender 2D-Stellplan- und Layout-Editor für Betriebsflächen – ganz ohne Server, ohne Login und ohne Installation.

**Live-App (GitHub Pages):** https://sehrgeehrterherrb-lab.github.io/layouter/

> **Datenschutz:** Alle Grundrisse, Stellpläne, Zonen und eigenen Betriebsmittel bleiben zu 100 % lokal auf dem Rechner des Nutzers (IndexedDB & JSON-Export). Es werden keinerlei Projektdaten an Server übertragen.

## Funktionsumfang
- **Reale Maße in Millimetern:** Grundriss-Import (`PNG`, `JPG`, `SVG` & mehrseitige `PDF` mit Seitenauswahl, 100 % offline) mit 2-Punkt-Maßstabskalibrierung – die Ebene *Grundriss* ist wie jede andere Ebene aktivierbar, sodass sich Wände, Bauelemente und Polygone direkt unter allen Varianten aufbauen lassen.
- **2-Namespace-Bibliothek & skalierbare Bauelemente:** Schreibgeschützte Standard-Bibliothek ([standardLibrary.json](src/data/standardLibrary.json)) inkl. frei skalierbarer **Bauelemente** (`Wand`, `Trennwand`, `Säule / Träger`, `Tür` mit mitwachsendem Schwenkbereich, `Hallentor`) + eigener lokaler Baukasten mit Rechteck, Kreis & Polygon.
- **Direktes Polygon-Werkzeug (in allen Ebenen):** Freie Polygone und Linienzüge direkt auf dem Haupt-Canvas zeichnen (z. B. schraffierte Fluchtwege, Sperrflächen, Sondermöbel oder verwinkelte Raumkonturen) mit Snap, `Shift`-Ortho, Live-Meteranzeige und nachträglich ziehbaren Eckpunkten.
- **Varianten- & Ebenen-Baum:** Root-Ebene *Grundriss* mit beliebig duplizierbaren Stellplan-Varianten, Unterebenen, Sichtbarkeit, Sperre und Z-Reihenfolge.
- **Arbeitsplätze & Beschriftungen:** Mehrfachauswahl, Gruppierung (`Strg+G`), verschiebbare Beschriftung, Einzel-Objekt-Labels, freie Textfelder & Sprechblasen-Kommentare sowie Copy & Paste kompletter Arbeitsplätze.
- **Bereiche / Zonen:** Pinsel & Radiergummi (ebenengebunden) mit automatischer `m²`-Berechnung und Vektor-Glättung (*Gerade* / *Weich*, Stufen 1–3).
- **Maßlinien für Handwerker:** 2-Punkt-Bemaßung mit Objekt- & Wand-Snap, `Shift`-Ortho und optionalen Zusatzlabels.
- **Druckfertiger Export:** Maßstabsgetreues PDF (DIN A4/A3 mit Ausschnittwahl, Titelblock, Maßstabsbalken & automatischer Legende), hochauflösendes PNG und Excel-fertige CSV-Stückliste.
- **Flexible Oberfläche:** Frei verschieb- und abdockbare Panels, Raster-Overlay mit frei einstellbarer Deckkraft (0–100 %) & Linienabstand, ziehbare Spaltenbreiten und 1-Klick-GUI-Reset.

## Lokal bauen
```bash
npm install
npm run dev              # Entwicklungsserver
npm run build            # Web-Build (dist/)
npm run build:singlefile # Eigenständige Einzel-HTML-Datei (dist/index.html)
```
