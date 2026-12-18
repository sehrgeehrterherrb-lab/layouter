/**
 * Kern-Datenmodell für den 2D-Betriebs-Layout-Planer.
 *
 * Architekturprinzip:
 * Alle Koordinaten, Längen und Größen werden intern konsequent in Millimetern (mm)
 * gespeichert. Zoom und Grundriss-Skalierung sind reine Darstellungsfaktoren.
 */

export type ShapeKind = 'rect' | 'circle' | 'polygon' | 'line';
export type ShapeRole = 'body' | 'clearance';

export interface ShapePart {
  id: string;
  kind: ShapeKind;
  role: ShapeRole;
  /** Offset in mm relativ zum Ursprung (0,0) = Mitte des physischen body */
  x: number;
  y: number;
  /** Breite in mm (bei rect/circle) */
  width: number;
  /** Höhe in mm (bei rect/circle) */
  height: number;
  /** Punkte für Polygon/Linie in mm (vorbereitet für spätere Ausbaustufen) */
  points?: number[];
  /** Rotation in Grad */
  rotation: number;
  fill: string;
  stroke: string;
}

export type TemplateScope = 'global' | 'local';

/**
 * Unveränderliche Betriebsmittel-Vorlage (Immutable Library).
 * - 'global': Zentrale Standard-Bibliothek (schreibgeschützt in der App)
 * - 'local': Eigene Vorlagen des Nutzers (lokal im Browser gespeichert)
 */
export interface EquipmentTemplate {
  id: string;
  name: string;
  category: string;
  scope?: TemplateScope;
  /** Wenn true (z. B. bei Bauelementen), darf jedes platzierte Exemplar frei in Breite & Länge angepasst werden */
  resizable?: boolean;
  /** Wenn true (z. B. bei Türen), skaliert der Schwenkbereich (clearance) automatisch mit der Türbreite mit */
  clearanceScalesWithWidth?: boolean;
  parts: ShapePart[];
  createdAt: string;
}

export type FloorPlanDisplayMode = 'color' | 'grayscale' | 'bw';

export type FloorPlanEraseOp =
  | {
      id: string;
      kind: 'rect';
      /** Koordinaten in Original-Bildpixeln des Grundrisses */
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | {
      id: string;
      kind: 'brush';
      /** Pinsel-Durchmesser in Original-Bildpixeln */
      sizePx: number;
      /** Flaches Punkte-Array [x0, y0, x1, y1, ...] in Original-Bildpixeln */
      points: number[];
    };

export interface FloorPlanData {
  mode: 'none' | 'import';
  imageDataUrl?: string;
  imageWidthPx?: number;
  imageHeightPx?: number;
  pxPerMm?: number;
  opacity: number;
  locked: boolean;
  offsetX: number;
  offsetY: number;
  /** Darstellungsmodus des Grundrissbildes (Standard: 'color') */
  displayMode?: FloorPlanDisplayMode;
  /** Schwellwert (0..255) für 'bw'-Linienmodus (Standard: 185) */
  bwThreshold?: number;
  /** Zerstörungsfreie Radier-Operationen auf dem Grundrissbild (in Bildpixeln) */
  eraserOps?: FloorPlanEraseOp[];
}

export type LayerType =
  | 'floorplan'
  | 'variant'
  | 'zones'
  | 'furniture'
  | 'mobile'
  | 'dimensions'
  | 'annotations'
  | 'custom';

/**
 * Baumartige Ebene:
 * - Die Grundriss-Ebene ist immer die Root-Ebene (parentId: null, type: 'floorplan').
 * - Darunter liegen Stellplan-Varianten und Unterebenen (parentId zeigt auf übergeordnete Ebene).
 */
export interface Layer {
  id: string;
  parentId: string | null;
  name: string;
  type: LayerType;
  visible: boolean;
  locked: boolean;
  opacity: number;
  order: number;
  collapsed?: boolean;
}

export interface PlacedItem {
  id: string;
  templateId: string;
  layerId: string;
  /** Position des Drehpunkts (= Mitte des body) in mm */
  x: number;
  y: number;
  /** Drehung in Grad (0..360) */
  rotation: number;
  /** Horizontale / vertikale Spiegelung im lokalen Objekt-Koordinatensystem */
  flipX?: boolean;
  flipY?: boolean;
  /** Optionale Exemplar-Breite in mm (nur bei skalierbaren Bauelementen) */
  customWidthMm?: number;
  /** Optionale Exemplar-Tiefe/Länge in mm (nur bei skalierbaren Bauelementen) */
  customHeightMm?: number;
  /** Optionale Einzel-Beschriftung (wird ausgeblendet, sobald das Item gruppiert ist) */
  label?: string;
  /** Optionale Zugehörigkeit zu einer Arbeitsplatz-Gruppe (immer auf derselben Ebene) */
  groupId?: string;
}

export type PolygonPreset = 'escape' | 'shape' | 'wall' | 'clearance';
export type FreeShapeKind = 'polygon' | 'rect' | 'circle';

/**
 * Frei auf dem Haupt-Canvas gezeichnete Form (Rechteck, Kreis/Ellipse oder Polygon),
 * in allen Ebenen verfügbar (z. B. für Fluchtwege, Sperrflächen, Sondermöbel, Arbeitsbereiche oder Wände).
 */
export interface FreePolygon {
  id: string;
  layerId: string;
  /** Formtyp: 'polygon' (Standard/abwärtskompatibel), 'rect' oder 'circle' */
  kind?: FreeShapeKind;
  /** Physischer Körper ('body', Standard) oder gestrichelter Arbeitsbereich ('clearance') */
  role?: ShapeRole;
  /** Bei 'polygon': Absolute Welt-Koordinaten in mm: [x0, y0, x1, y1, ...] */
  points: number[];
  /** Bei 'rect' / 'circle': Mittelpunkt in mm */
  x?: number;
  y?: number;
  /** Bei 'rect' / 'circle': Breite & Höhe in mm */
  width?: number;
  height?: number;
  /** Bei 'rect' / 'circle': Drehung in Grad (0..360) */
  rotation?: number;
  closed: boolean;
  /** null = transparent (nur Umriss) */
  fill: string | null;
  fillOpacity: number;
  stroke: string;
  /** Reale Rand- bzw. Wandstärke in mm */
  strokeWidthMm: number;
  dashed?: boolean;
  /** Diagonale Schraffur (ideal für Fluchtwege & Sperrflächen) */
  hatched?: boolean;
  label?: string;
  labelColor?: string;
}

export interface WorkstationGroup {
  id: string;
  name: string;
  layerId: string;
  itemIds: string[];
  /** Manueller Versatz des Beschriftungs-Etiketts in mm relativ zum Gruppenzentrum */
  labelOffset: { x: number; y: number };
  /** Gespeicherte Gesamtdrehung des Arbeitsplatzes in Grad (0..360) */
  rotation?: number;
  showBorder: boolean;
}

export type ZoneSmoothStyle = 'architectural' | 'organic';

export interface ZoneDef {
  id: string;
  /** Zugeordnete Ebene im Ebenen-Baum (Sichtbarkeit, Sperre, Z-Reihenfolge & Varianten-Duplizierung) */
  layerId: string;
  name: string;
  color: string;
  visible?: boolean;
  /** Bemalte Rasterzellen dieser Zone ("gx,gy") */
  cells: string[];
  /** Geglättete Vektor-Konturen in mm ([x1,y1,x2,y2,...] pro Ring/Insel) */
  smoothedPolygons?: number[][];
  /** Aktuelle Glättungsstufe (0 = Roh-Raster, 1..3 = zunehmend geglättet) */
  smoothLevel?: number;
  /** Glättungsstil: gerade Architektur-Kanten vs. weiche organische Rundungen */
  smoothStyle?: ZoneSmoothStyle;
  /** Manueller Versatz des Zonen-Labels in mm relativ zum Schwerpunkt */
  labelOffset?: { x: number; y: number };
}

export interface DimensionLine {
  id: string;
  layerId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
  /** Farbe der Maßlinie & Beschriftung (Standard: '#0369a1') */
  color?: string;
}

export type AnnotationKind = 'text' | 'callout';
export type AnnotationFontFamily = 'sans' | 'serif' | 'mono';
export type AnnotationAlign = 'left' | 'center' | 'right';
export type AnnotationVerticalAlign = 'top' | 'middle' | 'bottom';

/**
 * Freie Beschriftung / Kommentar / Sprechblase auf dem Plan (ebenengebunden).
 */
export interface Annotation {
  id: string;
  layerId: string;
  kind: AnnotationKind;
  text: string;
  /** Mittelpunkt der Textbox in mm */
  x: number;
  y: number;
  /** Breite der Textbox in mm */
  width: number;
  /** Optionale feste Höhe der Textbox in mm (undefined = automatisch aus Text) */
  height?: number;
  /** Zielpunkt der Sprechblasen-Spitze in Welt-mm (nur bei kind === 'callout') */
  pointerX?: number;
  pointerY?: number;
  fontFamily: AnnotationFontFamily;
  /** Schriftgröße in realen mm (z. B. 220 mm ≈ gut lesbar in einer Halle) */
  fontSizeMm: number;
  bold: boolean;
  italic: boolean;
  align: AnnotationAlign;
  /** Vertikale Ausrichtung innerhalb der Textbox (Standard: 'middle') */
  verticalAlign?: AnnotationVerticalAlign;
  textColor: string;
  /** null = kein Hintergrund (transparent) */
  backgroundColor: string | null;
  /** null = kein Rahmen */
  borderColor: string | null;
  borderWidth: number;
  rotation: number;
}

export interface PhotoCropNormalized {
  /** Normierte Ausschnitts-Koordinaten im Bereich 0..1 */
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Referenzfoto / Detailbild auf einer Ebene (z. B. für Rollout-Vorgaben oder Handwerker-Hinweise).
 * Die eigentlichen Bilddaten liegen dedupliziert unter `project.photoAssets[assetId]`.
 */
export interface PlanPhoto {
  id: string;
  layerId: string;
  /** Referenzschlüssel in `project.photoAssets` */
  assetId: string;
  /** Mittelpunkt des Bildes in Welt-mm */
  x: number;
  y: number;
  /** Breite & Höhe in Welt-mm */
  width: number;
  height: number;
  /** Drehung in Grad (0..360) */
  rotation: number;
  /** Deckkraft (0..1, Standard: 1) */
  opacity?: number;
  /** Optionale Bildunterschrift unter dem Foto */
  caption?: string;
  /** Rahmenfarbe (null = kein Rahmen) */
  borderColor?: string | null;
  /** Rahmenstärke in visuellen px-Einheiten (Standard: 2) */
  borderWidth?: number;
  /** Optionaler Zeiger-Pfeil auf eine konkrete Stelle im Plan */
  hasPointer?: boolean;
  pointerX?: number;
  pointerY?: number;
  /** Zerstörungsfreier Bildausschnitt (normiert 0..1) */
  crop?: PhotoCropNormalized;
}

/**
 * Einzelner Stand im Versionsverlauf („Zeitreise“).
 * Der enthaltene Projekt-Snapshot speichert keine großen Bild-Data-URLs,
 * sondern teilt sich Grundriss und Foto-Assets mit dem Projekt / ZIP-Archiv.
 */
export interface TimeMachineSnapshot {
  id: string;
  createdAt: string;
  /** Angepinnte Meilensteine werden niemals automatisch ausgedünnt */
  pinned: boolean;
  /** Optionaler manueller Name (z. B. "Vor Termin Betriebsrat") */
  label?: string;
  /** Automatische Kurz-Zusammenfassung (z. B. "+8 Objekte · 9 Varianten") */
  summary: string;
  /** Schlankes Projekt-Abbild ohne `floorPlan.imageDataUrl` und ohne `photoAssets` */
  project: Project;
}

export interface ProjectMeta {
  name: string;
  location?: string;
  author?: string;
  updatedAt: string;
}

export interface Project {
  /** Eindeutige Format-Signatur für .layouter Projektdateien */
  fileType?: 'layouter-project';
  version: string;
  meta: ProjectMeta;
  floorPlan: FloorPlanData;
  layers: Layer[];
  embeddedTemplates: Record<string, EquipmentTemplate>;
  items: PlacedItem[];
  workstations: WorkstationGroup[];
  zones: {
    cellSizeMm: number;
    opacity?: number;
    visible?: boolean;
    definitions: ZoneDef[];
    /** Veraltet (v1.0/v1.1): wird beim Laden automatisch in definitions[].cells migriert */
    cells?: Record<string, string>;
  };
  dimensions: DimensionLine[];
  annotations: Annotation[];
  polygons: FreePolygon[];
  /** Referenzfotos auf Ebenen (v3.0+) */
  photos?: PlanPhoto[];
  /** Deduplizierte Bild-Assets für Fotos (`assetId -> data:image/...;base64,...`) */
  photoAssets?: Record<string, string>;
}

export type ActiveTool =
  | 'select'
  | 'pan'
  | 'ruler'
  | 'calibrate'
  | 'floorplan-erase-rect'
  | 'floorplan-erase-brush'
  | 'zone-paint'
  | 'zone-erase'
  | 'dimension'
  | 'polygon'
  | 'shape-rect'
  | 'shape-circle'
  | 'shape-line'
  | 'annotation-text'
  | 'annotation-callout'
  | 'export-area';

export interface CropRectMm {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CalibrationPoint {
  xMm: number;
  yMm: number;
  xPx: number;
  yPx: number;
}
