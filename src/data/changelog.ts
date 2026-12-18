export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  items: string[];
}

/**
 * Kurze, nutzerverständliche Versions-Historie (neuester Eintrag steht immer oben).
 * `APP_VERSION` und das Start-Popup leiten sich automatisch vom ersten Eintrag ab.
 */
export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: '3.0.0',
    date: '18.12.2026',
    title: 'Zeitreise (Versionsverlauf), Fotos auf Ebenen & ZIP-Projektarchiv',
    items: [
      'Neue „Zeitreise“ (Uhr-Icon neben Rückgängig/Wiederholen): Automatische Aktivitäts-Stände, Sicherheits-Snapshots, angepinnte Meilensteine (★) und ein Schieberegler für die Zeitreise durch frühere Stände – inkl. Objekt-Kopieren aus der Vergangenheit per Strg+C → Aktuell → Strg+V.',
      'Referenzfotos direkt auf Ebenen (Toolbox „Maße & Beschriftungen“ oder direkt per Strg+V aus der Zwischenablage): frei skalier- & drehbar, mit Bildunterschrift, optionalem Zeiger-Pfeil, eigenem Zuschneide-/90°-Dreh-Dialog und vollständigem PDF-/PNG-Export.',
      'Neues, kompaktes `.layouter`-ZIP-Containerformat mit dedupliziertem Grundriss, automatisch komprimierten Fotos und integriertem Zeitreise-Verlauf (100 % abwärtskompatibel zu bisherigen `.layouter`-Dateien).',
    ],
  },
  {
    version: '2.5.1',
    date: '18.12.2026',
    title: 'Feinere Export-Schriften, Maßlinien & Beschriftungs-Skalierung',
    items: [
      'PDF- und PNG-Export nutzt jetzt reale Papier-Millimeter: Beschriftungen und Maßlinien sind auf DIN A3 und DIN A4 gleichmäßig fein und überdecken keine Details mehr.',
      'Einzel-Objekt-Labels passen sich im Export automatisch an die Objektbreite an, damit eng stehende Elemente nicht mehr ineinanderlaufen.',
      'Neue Beschriftungs-Skalierung im Export-Dialog: kompaktes Dropdown (Aus, 50 %–200 %) mit freier Prozenteingabe bis 250 % inkl. Live-Vorschau.',
    ],
  },
  {
    version: '2.5.0',
    date: '03.12.2026',
    title: 'Multimonitor-Modus (2. Werkzeug-Fenster)',
    items: [
      'Neuer Monitor-Button oben in der Leiste: lagert alle Toolboxes per 1 Klick in ein separates 2.-Monitor-Fenster aus (100 % Zeichenfläche auf Monitor 1).',
      'Einzelne Toolboxes lassen sich ebenfalls über das Monitor-Icon in der Titelleiste gezielt auslagern oder zurückholen.',
      'Beim Schließen des 2. Fensters docken alle Toolboxes automatisch wieder an ihren gewohnten Plätzen im Hauptfenster an.',
    ],
  },
  {
    version: '2.4.1',
    date: '03.12.2026',
    title: 'Einklappbare & eigene Bibliothek-Kategorien',
    items: [
      'Kategorien in der Bibliothek sind jetzt einzeln ein- und ausklappbar (inkl. Element-Zähler; bei Suche automatisch aufgeklappt).',
      'Beim Speichern neuer Objekte in die Bibliothek können bestehende Kategorien angeklickt oder direkt neue Kategorien frei eingetippt werden.',
    ],
  },
  {
    version: '2.4.0',
    date: '03.12.2026',
    title: 'Ampel-Ebenen, kompaktes Ribbon & Export-Fix',
    items: [
      'Neues Ampel-System bei Ebenen: Ein Klick schaltet genau eine Ebene auf Grün (alle anderen automatisch auf Rot); zweiter Klick sperrt alles. Schloss-Symbol entfernt, Varianten sind reine Ordner-Knoten.',
      'Rückfrage-Dialog bei Maßlinien, Text und Zonen (Wechsel auf Standardebene) sowie umgekehrt Warnung beim Ablegen von Objekten/Formen in diesen Spezial-Ebenen.',
      'Obere Werkzeugleiste auf reine Symbole (mit Tooltip) gestrafft, „Zentrieren“ & „GUI zurücksetzen“ entfernt, automatischer Zeilenumbruch bei schmalen Bildschirmen.',
      'Bugfix: Schraffierte Räume/Formen laufen im Export nicht mehr über den Grundriss; Mittelklick-Verschieben zieht den Grundriss nicht mehr mit.',
    ],
  },
  {
    version: '2.3.1',
    date: '02.12.2026',
    title: 'Objekt-Stapelung & Versions-Changelog',
    items: [
      'Selektierte bzw. angefasste Objekte, Formen, Texte und Maßlinien wandern innerhalb ihrer Ebene dauerhaft nach vorn.',
      'Neues „Was ist neu?“-Changelog beim ersten Start einer Version (jederzeit über das Versions-Badge oben links abrufbar).',
    ],
  },
  {
    version: '2.3.0',
    date: '02.12.2026',
    title: 'Fuhrpark, Parkplätze & Datei-Drop',
    items: [
      'Projektdateien (.layouter, .zsplayout, .zip) und Bibliotheken (.layouter-bib) einfach per Drag & Drop ins Fenster ziehen zum Öffnen.',
      'Neue Bauelemente: Parkplatz groß (6×3 m), Parkplatz PKW (2,5×5 m) und Ladesäule.',
      'Neue Kategorie „Fahrzeuge“ mit 9 Corporate-Zustellfahrzeugen (StreetScooter, Gigabox, Transit, E-Transit Custom, Vito, T6, Master, Maxus, Iveco).',
      'Gesperrte Ebenen lassen sich nicht mehr versehentlich auswählen; Ebenen-Dropdowns zeigen die Varianten-Pfade.',
    ],
  },
  {
    version: '2.2.0',
    date: '30.11.2026',
    title: 'Corporate-Design, ZSP-Import & Werkzeuge',
    items: [
      'Corporate-Ribbon-Oberfläche, Kurzleitfaden-Hilfe und Tastenkürzel-Übersicht.',
      'ZSP-Layout-Importer (.zsplayout / .zip) inkl. Vektor-Grundriss-Übernahme.',
      'Grundriss-Filter (S/W & Radiergummi), Blaupause/S/W-Export sowie gerundete Türanschläge.',
      'Direktes Speichern / Speichern unter (Strg+S), Formen verschmelzen, Linien-Tool und Live-Abstände beim Ziehen.',
    ],
  },
  {
    version: '2.1.0',
    date: '29.11.2026',
    title: 'Desktop-EXE, Lineal & Docking-Panels',
    items: [
      'Windows-Desktop-App (Portable-EXE & Offline-HTML) neben GitHub Pages.',
      'PowerToys-Lineal mit Auto-Abstand und Grundriss-Wand-Erkennung.',
      'Frei andockbare und abdockbare Toolboxes.',
    ],
  },
];

export const APP_VERSION = CHANGELOG_ENTRIES[0].version;
export const CHANGELOG_STORAGE_KEY = 'layouter_last_seen_version';

export function readSeenChangelogVersion(): string | null {
  try {
    return window.localStorage.getItem(CHANGELOG_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function markChangelogVersionSeen(version: string = APP_VERSION): void {
  try {
    window.localStorage.setItem(CHANGELOG_STORAGE_KEY, version);
  } catch {
    // Ignorieren, falls localStorage gesperrt ist
  }
}

export function shouldShowChangelogOnStartup(
  seenVersion: string | null,
  currentVersion: string = APP_VERSION,
): boolean {
  return seenVersion !== currentVersion;
}
