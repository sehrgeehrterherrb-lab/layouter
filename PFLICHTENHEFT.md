# Projektpflichtenheft: 2D-Betriebs-Layout-Planer

> **Historisches Ausgangsdokument (Projektstart):** Dieses Dokument beschreibt die ursprüngliche Spezifikation zu Beginn der Entwicklung (einzelne Ideen wie ein separater Grundrisszeichner-Dialog wurden zugunsten des direkten Zeichnens auf dem Haupt-Canvas verworfen; zahlreiche Features wie das PowerToys-Lineal, PDF/SVG-Import, `.layouter`-Dateiformat und die Panel-Registry kamen hinzu).  
> Für den **aktuellen technischen Stand** siehe **[ARCHITECTURE.md](ARCHITECTURE.md)** und **[AGENTS.md](AGENTS.md)**.

---

## 1. Projektziel & Leitbild

Entwicklung eines modernen, intuitiven **2D-Layout-Planungstools für Betriebsflächen**, das eine veraltete 90er-Jahre-Desktop-Software ersetzt.

- **Kernidee:** Einfache geometrische Grundformen werden über klare Abstraktionsebenen zusammengefasst:  
  `Grundformen` → `Betriebsmittel (mit Bewegungsfläche)` → `Arbeitsplätze (gruppiert & benannt)` → `Bereiche/Zonen` → `Druckfertiger Stellplan`.
- **Hauptzweck der Ausgabe:** Saubere, maßstabsgetreue **Stellpläne mit Legende und gezielten Maßlinien**, die direkt an Handwerker, Umzugsteams oder Projektleiter weitergegeben werden können.
- **Einsatzszenario:** Entwicklung als privates Lern-/Architekturprojekt, aber mit dem Anspruch, produktiv nutzbar und einfach an Kollegen weitergebbar zu sein (ohne Installation, ohne Admin-Rechte, 100 % offline).

---

## 2. Architekturprinzipien

1. **Reale Maße statt Pixel:** Alle Koordinaten, Längen und Größen werden intern konsequent in **Millimetern (`mm`)** (Anzeige in `cm` oder `m`) gespeichert. Der Bildschirm-Zoom und die Grundriss-Skalierung sind reine Darstellungsfaktoren.
2. **Local-First & Offline:** Keine Cloud, kein Server, kein Login. Alle Betriebsdaten bleiben lokal beim Nutzer.
3. **Selbstenthaltende Projektdateien (Verschickbarkeit):** Beim Export eines Projekts (`.json`) werden der Grundriss (als Base64/Vektor) **und alle im Projekt verwendeten Betriebsmittel-Vorlagen** mit eingebettet. Ein Kollege kann die Datei öffnen, ohne vorher dieselbe Bibliothek importiert zu haben.
4. **Klare Beschriftungs-Disziplin:** Einzelne Betriebsmittel tragen keine störenden Labels. Beschriftungen erfolgen erst auf den höheren Ebenen (**Arbeitsplätze** und **Bereiche/Zonen**) sowie bei **Maßlinien**.
5. **Single-File-Deployment:** Die Web-App lässt sich zusätzlich als **eine einzige, eigenständige `.html`-Datei** bauen, die auf jedem Firmen- oder Privatrechner per Doppelklick im Browser läuft.

---

## 2a. Geklärte Architektur- & Design-Entscheidungen

1. **Drehpunkt & Snapping:**
   - Der Ursprung/Drehpunkt (`0, 0`) eines Betriebsmittels liegt in der **Mitte des physischen `body`** (ohne Berücksichtigung der `clearance`-Flächen).
   - Snapping greift an **Body-Kanten, Bewegungsflächen-Kanten, Wänden und Raster** – mit bewusst moderater Fang-Distanz und jederzeit **abschaltbar** (Toggle + temporäres Aussetzen per `Alt`-Taste), damit in der Praxis gezielt in Bewegungsflächen hineingeplant werden kann.
2. **Arbeitsplätze & Ebenen:**
   - Ein Arbeitsplatz (Gruppe) gehört immer zu **genau einer Ebene** (keine ebenenübergreifenden Gruppen). Ebenen dienen primär zum Ein-/Ausblenden von Teilbereichen.
3. **Unveränderliche Betriebsmittel-Vorlagen (Immutable Library):**
   - Einmal angelegte Betriebsmittel-Vorlagen werden geometrisch **nicht nachträglich editiert**, sondern über **„Als Vorlage kopieren“** als Basis für neue Varianten genutzt.
   - Änderungen oder Löschungen in der globalen Bibliothek beeinflussen bestehende Projekte nicht (Snapshot-Prinzip über `embeddedTemplates`).
4. **Große Hallen & Performance:**
   - Ausgelegt auf Betriebsflächen mit **mehreren 100 m²** (inkl. großflächiger Gesamtpläne mit Hof/Stellplätzen).
   - Das Zonen-Raster wird performant über ein **Offscreen-Canvas** statt tausender einzelner Canvas-Nodes gerendert.
5. **PDF-Export mit Ausschnittwahl:**
   - Vor dem Export kann ein **Druckausschnitt** auf dem Plan gewählt werden, um gezielt einzelne Hallen oder Räume statt des gesamten Geländes auszugeben.
6. **Single-File-HTML & `pdf.js`:**
   - Beim Single-File-Build wird der `pdf.js`-Worker direkt eingebettet bzw. im Einzeldatei-Modus betrieben, sodass der PDF-Import auch per Doppelklick über `file://` ohne Server funktioniert.

---

## 3. Funktionale Anforderungen

### F1. Grundriss: Importieren ODER selbst erstellen
- **Import-Formate:** `PNG`, `JPG`, `PDF` (Seitenauswahl bei mehrseitigen PDFs, Rendering via `pdf.js`) und `SVG`.
- **Maßstabskalibrierung (bei Bild/PDF):**
  - 2-Punkt-Werkzeug: Nutzer klickt Anfangs- und Endpunkt einer bekannten Wand an und gibt die reale Länge ein (z. B. `12,50 m` oder `1250 cm`).
  - Daraus wird der Faktor `pixelProMm` berechnet.
  - Grundriss-Deckkraft regelbar (z. B. 20–100 %), Ebene standardmäßig sperrbar.
- **Grundriss selbst zeichnen (wenn kein Plan vorliegt):**
  - Einfacher Raum-/Wandzeichner auf der Grundriss-Ebene:
    - Schnellstart: Rechteck-Raum über Breite × Länge anlegen.
    - Wand-Werkzeug: Wände als Linienzug mit exakter Längeneingabe und Winkel-Snap (0°/45°/90°).
    - Einfache Bauelemente: **Türen/Tore** (mit Öffnungsrichtung), **Säulen/Stützen**, **Fenster/Wandöffnungen**.

### F2. Betriebsmittel-Baukasten & Bibliothek
- **Eigener Editor (Modal/Ansicht)** zum einmaligen Erstellen von Betriebsmittel-Vorlagen:
  - Zusammensetzen aus Grundformen: **Rechteck, Kreis/Ellipse, Polygon/Linie**.
  - Exakte Bemaßung jeder Teilform über Eingabefelder (`Breite`, `Höhe`, `X`, `Y`, `Rotation`), unterstützt durch Raster- & Kanten-Snapping (z. B. zwei Rechtecke `120×60` + `160×60` L-förmig zu einem Eckschreibtisch).
  - **Freie Farbwahl** (Füllfarbe & Rahmenfarbe) pro Teilform.
- **Integrierte Bewegungsflächen (manuell im Baukasten):**
  - Jede Teilform innerhalb eines Betriebsmittels hat eine Rolle:
    - `body` (physisches Betriebsmittel, z. B. Schreibtisch, Regal, Wagen)
    - `clearance` (Bewegungs-/Freifläche, z. B. Stuhlbereich, Schubladenauszug, Bedienfläche – dargestellt z. B. gestrichelt & halbtransparent).
  - *Wichtig:* Bewegungsflächen werden **nicht** automatisch/algorithmisch berechnet, sondern bewusst einmalig beim Erstellen des Betriebsmittels mitkonstruiert.
  - Auf der Zeichenfläche gibt es einen globalen Schalter: **„Bewegungsflächen anzeigen / ausblenden“**.
- **Projektübergreifende Bibliothek:**
  - Einmal erstellte und benannte Betriebsmittel (optional mit Kategorie wie *Möbel*, *Wägen*, *Regale*) stehen in jedem Projekt sofort in der Seitenleiste bereit.
  - Bibliothek lässt sich separat als `.json` exportieren/importieren (zum Teilen oder Sichern).

### F3. Platzieren, Verschieben & Drehen
- **Drag & Drop** aus der Bibliothek direkt auf die Zeichenfläche.
- **Drehung:**
  - **90°-Schritte:** Per Tastenkürzel `R` (und `Shift+R` rückwärts) oder Button in der Toolbar.
  - **Gradgenaue Drehung:** Über den Dreh-Griff am Objekt (mit `Shift` in 15°-Schritten) **und** direktes Zahlenfeld (z. B. `37°`).
- **Ausrichten & Snapping:**
  - Abschaltbares Raster (z. B. 5 cm / 10 cm) und magnetisches Einrasten an Kanten/Ecken anderer Betriebsmittel und Wände.
  - Mehrfachauswahl (Rahmen aufziehen oder `Shift+Klick`), Kopieren/Einfügen (`Strg+C`/`Strg+V`), Duplizieren (`Strg+D`).

### F4. Arbeitsplätze (Gruppierung & Benennung)
- Mehrere platzierte Betriebsmittel lassen sich zu einem **Arbeitsplatz gruppieren** (`Strg+G`) und benennen (z. B. *„Verteilkreis 1“*, *„Bezirk 85435-01“*).
- **Verhalten von Gruppen:**
  - Gemeinsam verschiebbar, drehbar, **duplizierbar (`Strg+D`)** und **per Copy & Paste (`Strg+C`/`Strg+V`) einfügbar** (für wiederkehrende, standardisierte Arbeitsplätze wie z. B. ein AP aus 4 Regalen).
  - Dezente optionale Gruppen-Umrandung + automatisch zentriertes, gut lesbares **Beschriftungs-Etikett** (Position bei Bedarf manuell verschiebbar).
  - Doppelklick „betritt“ die Gruppe, um einzelne Möbel darin nachzujustieren, ohne die Gruppierung aufzulösen.

### F5. Baumartiges Ebenen-System (Varianten-Baum)
- **Platzierung:** Kompakter Bereich auf der **linken Seite** (oberhalb der Bibliothek, einklappbar).
- **Baumstruktur:**
  - Der **Grundriss** bildet immer die **Root-Ebene**.
  - Darunter liegen frei anlegbare, umbenennbare **Varianten-Ebenen** (z. B. *„Variante 1“*, *„Variante 2“*) mit beliebigen **Unterebenen** (z. B. *„Möbel“*, *„Transportmittel“*, *„Bemaßung“*).
  - **Teilbaum duplizieren:** Eine komplette Variante inkl. aller Unterebenen, platzierten Betriebsmittel und Arbeitsplätze lässt sich mit einem Klick duplizieren, um alternative Stellplan-Ideen durchzuspielen und per Auge direkt zu vergleichen.
- Pro Ebene steuerbar (vererbt sich auf Unterebenen):
  - **Sichtbarkeit** (Auge: ein/aus)
  - **Sperre** (Schloss: schützt vor versehentlichem Verschieben)
  - **Deckkraft** (z. B. für Grundriss oder Zonen)

### F6. Bereichseinteilung / Zonen (*Cities: Skylines*-Prinzip)
- Zonen lassen sich anlegen mit **Name** und **Farbe**.
- **Pinsel- & Radiergummi-Werkzeug** auf Basis eines feinen **Raster-Overlays** (z. B. `20×20 cm` oder `25×25 cm` Zellen):
  - Pinselgröße stufenlos verstellbar (z. B. Mausrad oder Slider).
  - Sauberes Bemalen, Erweitern und Korrigieren beliebiger Raumformen ohne komplexe Polygon-Bearbeitung.
  - Zonenname wird automatisch im Schwerpunkt der bemalten Fläche angezeigt (optional verschiebbar).
  - **Bonus:** Automatische Berechnung der ungefähren Zonenfläche in `m²`.

### F7. Bemaßung für Handwerker (Maßlinien)
- Eigenes **Bemaßungs-Werkzeug** auf einer (ein-/ausblendbaren) Bemaßungs-Ebene:
  - Zwei beliebige Punkte anklicken (mit Snap an Wände, Ecken und Betriebsmittel-Kanten) → zeichnet eine saubere **technische Maßlinie** mit Pfeilen/Ticks und automatischer Längenangabe (z. B. `1,45 m` oder `145 cm`).
  - Optionales kurzes Zusatzlabel (z. B. *„Durchgang“*, *„Fluchtweg“*).
  - Ideal, um neuralgische Abstände für Handwerker verbindlich im Stellplan zu dokumentieren.

### F8. Export & Weitergabe
1. **Stellplan als PDF (Priorität 1):**
   - Maßstabsgetreuer Export (z. B. DIN A4 / A3, Quer- oder Hochformat) mit:
     - **Titelblock** (Projektname, Datum, Maßstab z. B. `1:100`, optional Autor/Standort)
     - **Grafischem Maßstabsbalken**
     - **Automatischer Legende** (aktive Zonen mit Farben, ggf. m², sowie verwendete Betriebsmittel)
     - Sichtbare Ebenen & Maßlinien genau wie im Plan eingestellt.
2. **Stellplan als PNG:** Hochauflösendes Bild für E-Mails, Präsentationen oder schnelle Abstimmungen.
3. **Projektdatei (`.json`):** Komplettes, selbstenthaltendes Projektpaket zum Speichern, Archivieren und Verschicken an Kollegen.
4. **Stückliste als CSV (nachrangig / Phase 4):** Automatische Zählung aller platzierten Betriebsmittel (gesamt und optional pro Zone/Arbeitsplatz) für Excel.

### F9. Allgemeine Bedienung (UX)
- **Zoom & Pan:** Mausrad zum Zoomen (zum Mauszeiger), mittlere Maustaste oder `Leertaste + Ziehen` zum Verschieben der Fläche.
- **Undo / Redo** (`Strg+Z` / `Strg+Y`) für alle Aktionen.
- **Aufgeräumte Oberfläche:** Links kompakte Werkzeugleiste + Betriebsmittel-Bibliothek, Mitte große Zeichenfläche, rechts Ebenen- & Eigenschaften-Panel (kontextabhängig).

---

## 4. Konzeptionelles Datenmodell

Alle Koordinaten und Maße in **Millimetern (`mm`)**.

```typescript
// --- Globale Bibliothek ---
interface ShapePart {
  id: string;
  kind: 'rect' | 'circle' | 'polygon' | 'line';
  role: 'body' | 'clearance'; // physisches Objekt vs. Bewegungsfläche
  x: number;                  // Offset in mm relativ zum Item-Ursprung
  y: number;
  width?: number;             // mm
  height?: number;            // mm
  points?: number[];          // für Polygon/Linie in mm
  rotation: number;           // Grad
  fill: string;
  stroke: string;
}

interface EquipmentTemplate {
  id: string;
  name: string;               // z. B. "Eckschreibtisch 160x120"
  category: string;           // z. B. "Möbel", "Wägen"
  parts: ShapePart[];
}

// --- Projekt (vollständig als JSON exportierbar) ---
interface Project {
  version: string;
  meta: {
    name: string;
    location?: string;
    author?: string;
    updatedAt: string;
  };
  floorPlan: {
    mode: 'import' | 'drawn' | 'hybrid';
    imageDataUrl?: string;    // eingebettetes PNG/JPG/gerendertes PDF/SVG
    pxPerMm?: number;         // aus 2-Punkt-Kalibrierung
    walls: WallSegment[];     // selbst gezeichnete Wände/Türen/Säulen
  };
  layers: Layer[];            // id, name, type, visible, locked, opacity, order
  embeddedTemplates: Record<string, EquipmentTemplate>; // für Verschickbarkeit
  items: PlacedItem[];        // id, templateId, layerId, x, y, rotation, groupId?
  workstations: WorkstationGroup[]; // id, name, itemIds[], labelOffset, showBorder
  zones: {
    cellSizeMm: number;       // z. B. 200 (20x20 cm)
    definitions: ZoneDef[];   // id, name, color
    cells: Record<string, string>; // "gridX,gridY" -> zoneId
  };
  dimensions: DimensionLine[]; // id, layerId, x1, y1, x2, y2, label?
}
```

---

## 5. Tech-Stack & Projektstruktur (für die Umsetzung)

Bewusst gewählt für **maximale Wartbarkeit durch KI-gestützte Entwicklung** (klare Typen, reifes Ökosystem, offline-fähig):

- **Framework:** React 18+ mit **TypeScript** (strenge Typisierung als Architektur-Leitplanke)
- **Build-Tool:** **Vite** (+ `vite-plugin-singlefile` für optionalen Single-File-HTML-Export)
- **2D-Canvas:** **Konva.js (`react-konva`)** – nativ stark bei Layern, Drag & Drop, Gruppen, Rotation und Zoom/Pan
- **UI & Styling:** **Tailwind CSS** + **Lucide Icons** (sauber, modern, leichtgewichtig)
- **State Management:** **Zustand** (sehr übersichtlich, inkl. einfachem Undo/Redo-Middleware-Pattern)
- **Speicherung:** **IndexedDB** (via `idb` oder Dexie) für automatische lokale Speicherung + JSON-Datei-Import/Export
- **PDF-Import & -Export:** `pdfjs-dist` (PDF-Grundriss einlesen) + `jsPDF` (maßstabsgetreuen Stellplan mit Titelblock & Legende erzeugen)

---

## 6. Empfohlener Meilenstein-Plan

| Phase | Ziel | Konkreter Umfang |
| :--- | :--- | :--- |
| **Phase 1: MVP** | Erste lauffähige Basis | Grundriss-Import (PNG/JPG) + 2-Punkt-Kalibrierung, einfacher Betriebsmittel-Baukasten (Rechteck/Kreis + Bewegungsfläche), Bibliothek, Drag & Drop, 90° & gradgenaue Drehung, JSON-Speichern/Laden |
| **Phase 2: Struktur & Planung** | Alltagstauglichkeit | Ebenen-System (Auge/Schloss/Deckkraft), Arbeitsplatz-Gruppierung & Beschriftung, Undo/Redo, Snapping, Grundriss selbst zeichnen (Wände/Räume), PDF/SVG-Import |
| **Phase 3: Zonen & Handwerker-Plan** | Vollständiger Funktionsumfang | *Cities: Skylines*-Zonenpinsel (Raster-Overlay + m²), Bemaßungs-Werkzeug (Maßlinien), druckfertiger PDF- & PNG-Export mit Maßstab, Titelblock & Legende |
| **Phase 4: Feinschliff & Verteilung** | Produktiv & teilbar | Single-File-HTML-Build für den Einsatz ohne Installation, CSV-Stückliste, Tastenkürzel-Übersicht, Fehler- & Performance-Optimierung |

---

## 7. Start-Anweisung für zuhause (für Antigravity)

> Lege diese Datei als `PFLICHTENHEFT.md` in deinen lokalen Projektordner (und dein privates GitHub-Repo) und starte einen neuen Chat mit folgendem Prompt:
>
> *„Lies bitte `PFLICHTENHEFT.md` vollständig durch. Ich möchte das Projekt gemeinsam mit dir als Architektur- und Lernprojekt umsetzen. Bitte erstelle zuerst das Grundgerüst (Vite + React + TypeScript + Tailwind + Konva.js) und plane dann mit mir die Umsetzung von **Phase 1 (MVP)** Schritt für Schritt.“*
