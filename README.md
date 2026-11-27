# 2D-Betriebs-Layout-Planer v2.0

Moderner, 100 % lokal im Browser laufender 2D-Stellplan- und Layout-Editor für Betriebsflächen – ganz ohne Server, ohne Login und ohne Installation.

**Live-App (GitHub Pages):** https://sehrgeehrterherrb-lab.github.io/layouter/

> **Datenschutz:** Alle Grundrisse, Stellpläne, Zonen und eigenen Betriebsmittel bleiben zu 100 % lokal auf dem Rechner des Nutzers (IndexedDB & JSON-Export). Es werden keinerlei Projektdaten an Server übertragen.

## Funktionsumfang
- **Reale Maße in Millimetern:** Grundriss-Import (`PNG`/`JPG`) mit 2-Punkt-Maßstabskalibrierung.
- **2-Namespace-Bibliothek:** Schreibgeschützte Standard-Bibliothek ([standardLibrary.json](src/data/standardLibrary.json)) + eigener lokaler Baukasten (mit physischem Körper & gestricheltem Arbeitsbereich).
- **Varianten- & Ebenen-Baum:** Root-Ebene *Grundriss* mit beliebig duplizierbaren Stellplan-Varianten, Unterebenen, Sichtbarkeit, Sperre und Z-Reihenfolge.
- **Arbeitsplätze:** Mehrfachauswahl, Gruppierung (`Strg+G`), verschiebbare Beschriftung, Doppelklick-Bearbeitung sowie Copy & Paste kompletter Arbeitsplätze.
- **Bereiche / Zonen:** Pinsel & Radiergummi (ebenengebunden) mit automatischer `m²`-Berechnung und Vektor-Glättung (*Gerade* / *Weich*, Stufen 1–3).
- **Maßlinien für Handwerker:** 2-Punkt-Bemaßung mit Objekt-Snap, `Shift`-Ortho und optionalen Zusatzlabels.
- **Druckfertiger Export:** Maßstabsgetreues PDF (DIN A4/A3 mit Ausschnittwahl, Titelblock, Maßstabsbalken & automatischer Legende), hochauflösendes PNG und Excel-fertige CSV-Stückliste.
- **Flexible Oberfläche:** Frei verschieb- und abdockbare Panels, ziehbare Spaltenbreiten und 1-Klick-GUI-Reset.

## Lokal bauen
```bash
npm install
npm run dev              # Entwicklungsserver
npm run build            # Web-Build (dist/)
npm run build:singlefile # Eigenständige Einzel-HTML-Datei (dist/index.html)
```
