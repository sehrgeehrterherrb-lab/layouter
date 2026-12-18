# Dateiformate – `.layouter`, `.layouter-bib`, `standardLibrary.json` & `.zsplayout`

Alle nativen Dateien des 2D-Betriebs-Layout-Planers sind intern lesbares **UTF-8 JSON** mit eindeutiger `fileType`-Signatur. Alle Maße und Koordinaten sind in **Millimetern (`mm`)** angegeben; Winkel in **Grad (`0–360`, im Uhrzeigersinn)**.
Alle unterstützten Formate lassen sich sowohl über die Werkzeugleiste als auch per **Drag & Drop** ins Anwendungsfenster öffnen (`src/utils/projectFileLoader.ts`).

---

## 1. Projektdatei (`.layouter`)

Speichert einen kompletten, eigenständigen Stellplan inkl. Grundrissbild, Ebenen-Baum, Varianten, platzierten Objekten, eingebetteten Vorlagen, Arbeitsplätzen, Zonen, Maßlinien, Beschriftungen, freien Formen, **Referenzfotos** und **Zeitreise-Ständen**.

### Format v3.0+: Kompakter ZIP-Container (Standard beim Speichern)
Ab **v3.0.0** speichert die App `.layouter`-Dateien als standardkonformes **ZIP-Archiv** (erkannt an den Magic-Bytes `PK\x03\x04`, umgesetzt in `src/utils/projectArchive.ts`):

```text
mein-plan.layouter (ZIP)
├── manifest.json            # { fileType: "layouter-archive", archiveVersion: 1, floorPlanAsset, photoAssetPaths, historyCount }
├── project.json             # Schlankes Project-JSON ohne Base64-Binärdaten (DEFLATE)
├── assets/
│   ├── floorplan.png        # Dedupliziertes Grundrissbild (STORE)
│   └── photo-img-xxxx.jpg   # Automatisch komprimierte Referenzfotos (STORE, nur aktiv/in History genutzte Assets)
└── history/
    ├── index.json           # Metadaten aller Zeitreise-Stände (Zeitstempel, pinned, label, summary)
    └── 000-tm-xxxx.json     # Schlanke Projekt-Snapshots ohne Bild-Duplikate (DEFLATE)
```

### Top-Level-Struktur (`Project` in `src/types/layout.ts` / Legacy-JSON)

```json
{
  "fileType": "layouter-project",
  "version": "2.5",
  "meta": {
    "name": "Halle Nord – Montage",
    "location": "Werk 1",
    "author": "Max Mustermann",
    "updatedAt": "2026-12-03T12:00:00.000Z"
  },
  "floorPlan": {
    "mode": "import",
    "imageDataUrl": "data:image/png;base64,...",
    "imageWidthPx": 2400,
    "imageHeightPx": 1600,
    "pxPerMm": 0.12,
    "offsetX": 0,
    "offsetY": 0,
    "opacity": 0.85,
    "locked": false,
    "displayMode": "color",
    "bwThreshold": 185,
    "eraserOps": []
  },
  "layers": [],
  "embeddedTemplates": {},
  "items": [],
  "workstations": [],
  "zones": {
    "cellSizeMm": 200,
    "opacity": 0.38,
    "definitions": []
  },
  "dimensions": [],
  "annotations": [],
  "polygons": [],
  "photos": [],
  "photoAssets": {}
}
```

### Validierung & Rückwärtskompatibilität
- Beim Import prüft `projectFileLoader.ts` zuerst anhand der Magic-Bytes (`PK`), ob es sich um ein `.layouter`-ZIP-Archiv (`fileType === "layouter-archive"` in `manifest.json`) handelt, und entpackt Grundriss, Foto-Assets sowie den kompletten Zeitreise-Verlauf.
- Klassische JSON-`.layouter`-Dateien (v1.x / v2.x mit `fileType === "layouter-project"` oder Legacy-`.json` mit `meta`, `items`, `layers`, `floorPlan`) werden weiterhin zu 100 % abwärtskompatibel geladen.
- Neuere optionale Felder wie `floorPlan.displayMode` (`"color" | "grayscale" | "bw"`), `floorPlan.bwThreshold`, `floorPlan.eraserOps` (zerstörungsfreie Radier-Operationen in Original-Bildpixeln), `annotations[].verticalAlign` (`"top" | "middle" | "bottom"`) sowie `polygons[].kind` / `role` / `hatched` besitzen sichere Standardwerte, sodass ältere Projekte problemlos geladen werden.
- Bibliotheksdateien (`fileType === "layouter-library"`) werden beim Projekt-Import mit einer klaren Hinweismeldung abgewiesen (beim Drag & Drop ins Fenster werden sie hingegen direkt als Bibliothek importiert).

---

## 2. Bibliotheksdatei (`.layouter-bib`)

Exportiert oder importiert eigene Betriebsmittel-Vorlagen (`EquipmentTemplate[]`), um sie zwischen Kollegen oder Projekten auszutauschen.

```json
{
  "fileType": "layouter-library",
  "version": "2.1",
  "exportedAt": "2026-11-28T12:00:00.000Z",
  "templates": [
    {
      "id": "tpl-custom-1",
      "name": "Packtisch Spezial",
      "category": "Tische",
      "scope": "local",
      "resizable": false,
      "parts": [
        {
          "id": "p-body",
          "role": "body",
          "kind": "rect",
          "x": -800,
          "y": -400,
          "width": 1600,
          "height": 800,
          "rotation": 0,
          "fill": "#fde68a",
          "stroke": "#92400e"
        },
        {
          "id": "p-clear",
          "role": "clearance",
          "kind": "rect",
          "x": -800,
          "y": 400,
          "width": 1600,
          "height": 900,
          "rotation": 0,
          "fill": "#93c5fd",
          "stroke": "#2563eb"
        }
      ]
    }
  ]
}
```

### Konventionen für `ShapePart`
- `role`: `"body"` (physischer Körper) oder `"clearance"` (gestrichelter Arbeits-/Schwenkbereich, über den Toolbar-Schalter ein-/ausblendbar).
- `kind`: `"rect"`, `"circle"`, `"polygon"` oder `"line"`.
- Koordinaten in `parts[]` sind **lokal zum Körper-Mittelpunkt `(0, 0)`** des Betriebsmittels.

---

## 3. Standardbibliothek (`src/data/standardLibrary.json`)

Die mitgelieferte, im UI schreibgeschützte Standardbibliothek unterstützt zwei Formate pro Eintrag (konvertiert in `src/data/defaultTemplates.ts`):

### Kurzform (Rechteck-Möbel / Bauelemente)
```json
{
  "id": "tpl-tuer-100",
  "name": "Tür",
  "category": "Bauelemente",
  "widthMm": 1000,
  "depthMm": 180,
  "clearanceDepthMm": 1000,
  "resizable": true,
  "clearanceScalesWithWidth": true,
  "fill": "#78350f",
  "stroke": "#451a03",
  "clearanceFill": "#fde68a",
  "clearanceStroke": "#d97706"
}
```

### Zusammengesetzte Form (`parts[]`)
Beliebige Kombinationen aus Rechtecken, Kreisen und Polygonen (identisch zu `EquipmentTemplate.parts`).

| Feld | Typ | Bedeutung |
| :--- | :--- | :--- |
| `id` | `string` | Stabile eindeutige ID (nicht ändern, wenn Bestandsprojekte darauf verweisen) |
| `name` | `string` | Anzeigename in Bibliothek & Stückliste |
| `category` | `string` | Kategorie-Filter (z. B. `"Regale"`, `"Tische"`, `"Transportmittel"`, `"Bauelemente"`) |
| `resizable` | `boolean?` | `true` erlaubt grüne Zieh-Griffe & individuelle Breite/Tiefe pro Exemplar |
| `clearanceScalesWithWidth` | `boolean?` | `true` skaliert den `clearance`-Bereich proportional zur Breite (z. B. Tür-Schwenkbereich) |
| `widthMm`, `depthMm` | `number?` | Physische Maße für die Kurzform (in `mm`) |
| `clearanceDepthMm` | `number?` | Optionaler Arbeits-/Freiraum vor dem Objekt (in `mm`) |
| `parts` | `ShapePart[]?` | Optional für mehrteilige oder runde/polygonale Standard-Vorlagen |

---

## 4. Fremdformat-Import: ZSP-Layout (`.zsplayout` & `.zip`)

Über `src/utils/zspImport.ts` und `ZspImportModal.tsx` lassen sich bestehende **ZSP-Layout-Dateien** (einzelne `.zsplayout`-Dateien oder komplette Export-`.zip`-Archive inkl. Grundriss) direkt importieren und in ein natives `Project` umwandeln – inklusive Übernahme von Vektor-Grundrissen, Objekten und Maßstab.
