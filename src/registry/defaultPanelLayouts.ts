/**
 * Reine Layout-Vorgaben für die eingebauten Toolboxes/Panels (ohne React-Abhängigkeiten,
 * damit `useWorkspaceLayout` frei von zyklischen Modul-Importen bleibt).
 */

export type BuiltInPanelId =
  | 'layers'
  | 'library'
  | 'inspector'
  | 'zones'
  | 'shapes'
  | 'tools'
  | 'shortcuts';

/** Offener String-Typ (mit Autovervollständigung für Built-in-IDs), damit auch eigene Panels registriert werden können. */
export type PanelId = BuiltInPanelId | (string & {});

export type PanelDock = 'left' | 'right' | 'floating';

export interface PanelLayoutConfig {
  id: PanelId;
  dock: PanelDock;
  order: number;
  open: boolean;
  /** Position & Größe im schwebenden (floating) Zustand */
  x: number;
  y: number;
  width: number;
  height: number;
}

export function createDefaultPanelLayouts(): Record<BuiltInPanelId, PanelLayoutConfig> {
  return {
    layers: {
      id: 'layers',
      dock: 'left',
      order: 0,
      open: true,
      x: 32,
      y: 72,
      width: 310,
      height: 290,
    },
    library: {
      id: 'library',
      dock: 'left',
      order: 1,
      open: true,
      x: 32,
      y: 380,
      width: 310,
      height: 400,
    },
    inspector: {
      id: 'inspector',
      dock: 'right',
      order: 0,
      open: true,
      x: 420,
      y: 72,
      width: 310,
      height: 360,
    },
    zones: {
      id: 'zones',
      dock: 'right',
      order: 1,
      open: false,
      x: 420,
      y: 220,
      width: 310,
      height: 380,
    },
    shapes: {
      id: 'shapes',
      dock: 'right',
      order: 2,
      open: false,
      x: 430,
      y: 240,
      width: 300,
      height: 320,
    },
    tools: {
      id: 'tools',
      dock: 'right',
      order: 3,
      open: false,
      x: 440,
      y: 260,
      width: 300,
      height: 300,
    },
    shortcuts: {
      id: 'shortcuts',
      dock: 'right',
      order: 4,
      open: false,
      x: 500,
      y: 160,
      width: 280,
      height: 240,
    },
  };
}
