import React from 'react';
import { LayerTreePanel } from '../components/LayerTreePanel';
import { LibrarySidebar } from '../components/LibrarySidebar';
import { ObjectInspectorPanel, ShortcutsPanel } from '../components/InspectorPanel';
import { ZonesPanel } from '../components/ZonesPanel';
import { ShapesPanel } from '../components/ShapesPanel';
import { ToolsPanel } from '../components/ToolsPanel';
import { useWorkspaceLayout } from '../store/useWorkspaceLayout';
import {
  createDefaultPanelLayouts,
  type PanelId,
  type PanelLayoutConfig,
} from './defaultPanelLayouts';

/**
 * Kontext-Callbacks, die die App jedem registrierten Panel beim Rendern mitgibt.
 * Panels nutzen ansonsten direkt `useLayoutStore` bzw. `useWorkspaceLayout`.
 */
export interface PanelRenderContext {
  onFloorPlanImported: () => void;
  onQuickPlace: (templateId: string) => void;
  onEditTemplateAsShapes: (templateId: string) => void;
  onQuickAddAnnotation: (preset: 'plain' | 'box' | 'filled' | 'callout') => void;
  onQuickAddPhoto: (file: File) => Promise<void>;
}

/**
 * Beschreibung einer andock- und abdockbaren Toolbox (Panel).
 * Über `registerPanel()` können neue Toolboxes an genau einer Stelle ergänzt werden,
 * ohne `App.tsx` oder `useWorkspaceLayout.ts` anfassen zu müssen.
 */
export interface PanelRegistration {
  id: PanelId;
  /** Standard-Dock, Reihenfolge und schwebende Fenstergröße */
  defaultLayout: PanelLayoutConfig;
  /** true = Panel nutzt verfügbare Resthöhe in der Dock-Spalte (`flex-1`), wenn geöffnet */
  grows?: boolean;
  /** Render-Funktion für die Panel-Komponente (sollte innen `<PanelBox panelId={id}>` verwenden) */
  render: (ctx: PanelRenderContext) => React.ReactNode;
}

const defaults = createDefaultPanelLayouts();

const BUILTIN_PANELS: PanelRegistration[] = [
  {
    id: 'layers',
    defaultLayout: defaults.layers,
    render: (ctx) => (
      <LayerTreePanel key="layers" onFloorPlanImported={ctx.onFloorPlanImported} />
    ),
  },
  {
    id: 'library',
    defaultLayout: defaults.library,
    grows: true,
    render: (ctx) => (
      <LibrarySidebar
        key="library"
        onQuickPlace={ctx.onQuickPlace}
        onEditTemplateAsShapes={ctx.onEditTemplateAsShapes}
      />
    ),
  },
  {
    id: 'inspector',
    defaultLayout: defaults.inspector,
    grows: true,
    render: () => <ObjectInspectorPanel key="inspector" />,
  },
  {
    id: 'zones',
    defaultLayout: defaults.zones,
    render: () => <ZonesPanel key="zones" />,
  },
  {
    id: 'shapes',
    defaultLayout: defaults.shapes,
    render: () => <ShapesPanel key="shapes" />,
  },
  {
    id: 'tools',
    defaultLayout: defaults.tools,
    render: (ctx) => (
      <ToolsPanel
        key="tools"
        onQuickAddAnnotation={ctx.onQuickAddAnnotation}
        onQuickAddPhoto={ctx.onQuickAddPhoto}
      />
    ),
  },
  {
    id: 'shortcuts',
    defaultLayout: defaults.shortcuts,
    render: () => <ShortcutsPanel key="shortcuts" />,
  },
];

const registry = new Map<PanelId, PanelRegistration>(
  BUILTIN_PANELS.map((panel) => [panel.id, panel]),
);

/**
 * Registriert eine neue Toolbox (oder überschreibt eine bestehende) zur Laufzeit
 * und meldet ihr Standard-Layout automatisch im `useWorkspaceLayout`-Store an.
 */
export function registerPanel(registration: PanelRegistration): void {
  registry.set(registration.id, registration);
  useWorkspaceLayout.getState().registerPanelLayout(registration.defaultLayout);
}

/** Liefert die Registrierung zu einer `PanelId` (oder `undefined`). */
export function getPanelRegistration(id: PanelId): PanelRegistration | undefined {
  return registry.get(id);
}

/** Liefert alle aktuell registrierten Panels. */
export function getRegisteredPanels(): PanelRegistration[] {
  return Array.from(registry.values());
}

/** Prüft, ob ein Panel im geöffneten Zustand flexibel mitwächst (`flex-1`). */
export function isGrowingPanel(id: PanelId): boolean {
  return Boolean(registry.get(id)?.grows);
}

/** Rendert ein registriertes Panel anhand seiner `PanelId`. */
export function renderRegisteredPanel(
  id: PanelId,
  ctx: PanelRenderContext,
): React.ReactNode {
  const reg = registry.get(id);
  return reg ? reg.render(ctx) : null;
}
