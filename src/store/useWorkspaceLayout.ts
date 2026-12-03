import { create } from 'zustand';
import {
  createDefaultPanelLayouts,
  type BuiltInPanelId,
  type PanelDock,
  type PanelId,
  type PanelLayoutConfig,
} from '../registry/defaultPanelLayouts';

export type { BuiltInPanelId, PanelDock, PanelId, PanelLayoutConfig };

interface PersistedWorkspaceLayout {
  leftWidth: number;
  rightWidth: number;
  panels: Record<PanelId, PanelLayoutConfig>;
}

const STORAGE_KEY = 'betriebs-layout-planer-gui-v1';

/** Zusätzliche per `registerPanel()` dynamisch registrierte Standard-Layouts (für GUI-Reset) */
const customPanelDefaults = new Map<PanelId, PanelLayoutConfig>();

export function createDefaultWorkspaceLayout(): PersistedWorkspaceLayout {
  const panels: Record<PanelId, PanelLayoutConfig> = {
    ...createDefaultPanelLayouts(),
  };
  for (const [id, cfg] of customPanelDefaults.entries()) {
    panels[id] = { ...cfg };
  }
  return {
    leftWidth: 304,
    rightWidth: 304,
    panels,
  };
}

function loadInitialLayout(): PersistedWorkspaceLayout {
  const defaults = createDefaultWorkspaceLayout();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceLayout>;
    const mergedPanels: Record<PanelId, PanelLayoutConfig> = { ...defaults.panels };
    if (parsed.panels) {
      for (const [key, savedCfg] of Object.entries(parsed.panels)) {
        if (!savedCfg) continue;
        const base = defaults.panels[key];
        mergedPanels[key] = base
          ? { ...base, ...savedCfg, id: key }
          : { ...savedCfg, id: key };
      }
    }
    return {
      leftWidth:
        typeof parsed.leftWidth === 'number'
          ? Math.max(220, Math.min(540, parsed.leftWidth))
          : defaults.leftWidth,
      rightWidth:
        typeof parsed.rightWidth === 'number'
          ? Math.max(220, Math.min(540, parsed.rightWidth))
          : defaults.rightWidth,
      panels: mergedPanels,
    };
  } catch {
    return defaults;
  }
}

function persistLayout(state: PersistedWorkspaceLayout) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorieren falls localStorage gesperrt ist
  }
}

interface WorkspaceLayoutState extends PersistedWorkspaceLayout {
  /** Z-Reihenfolge der schwebenden Panels (letztes Element = ganz vorne) */
  floatingZOrder: PanelId[];
  /** Aktuell per Drag & Drop gezogenes Panel */
  draggingPanelId: PanelId | null;
  /** Sitzungsbezogene Panels, die aktuell ins 2.-Monitor-Fenster ausgelagert sind (nicht persistiert) */
  externalPanelIds: PanelId[];

  setLeftWidth: (w: number) => void;
  setRightWidth: (w: number) => void;
  togglePanelOpen: (id: PanelId) => void;
  setPanelOpen: (id: PanelId, open: boolean) => void;
  movePanelToDock: (id: PanelId, targetDock: 'left' | 'right', targetIndex?: number) => void;
  floatPanel: (id: PanelId, x?: number, y?: number) => void;
  updateFloatingRect: (
    id: PanelId,
    rect: Partial<Pick<PanelLayoutConfig, 'x' | 'y' | 'width' | 'height'>>,
  ) => void;
  bringFloatingToFront: (id: PanelId) => void;
  setDraggingPanelId: (id: PanelId | null) => void;
  sendPanelToExternal: (id: PanelId) => void;
  returnPanelFromExternal: (id: PanelId) => void;
  sendAllPanelsToExternal: (panelIds: PanelId[]) => void;
  returnAllPanelsFromExternal: () => void;
  /** Meldet ein dynamisch registriertes Panel im Workspace-Layout an (bewahrt gespeicherte Nutzerpositionen). */
  registerPanelLayout: (defaultConfig: PanelLayoutConfig) => void;
  resetGuiLayout: () => void;
}

const initial = loadInitialLayout();

export const useWorkspaceLayout = create<WorkspaceLayoutState>((set) => {
  const save = (state: WorkspaceLayoutState) => {
    persistLayout({
      leftWidth: state.leftWidth,
      rightWidth: state.rightWidth,
      panels: state.panels,
    });
  };

  return {
    ...initial,
    floatingZOrder: (Object.keys(initial.panels) as PanelId[]).filter(
      (id) => initial.panels[id].dock === 'floating',
    ),
    draggingPanelId: null,
    externalPanelIds: [],

    setLeftWidth: (w) =>
      set((state) => {
        const next = { ...state, leftWidth: Math.max(220, Math.min(540, Math.round(w))) };
        save(next);
        return { leftWidth: next.leftWidth };
      }),

    setRightWidth: (w) =>
      set((state) => {
        const next = { ...state, rightWidth: Math.max(220, Math.min(540, Math.round(w))) };
        save(next);
        return { rightWidth: next.rightWidth };
      }),

    togglePanelOpen: (id) =>
      set((state) => {
        const nextPanels = {
          ...state.panels,
          [id]: { ...state.panels[id], open: !state.panels[id].open },
        };
        const next = { ...state, panels: nextPanels };
        save(next);
        return { panels: nextPanels };
      }),

    setPanelOpen: (id, open) =>
      set((state) => {
        if (state.panels[id].open === open) return state;
        const nextPanels = {
          ...state.panels,
          [id]: { ...state.panels[id], open },
        };
        const next = { ...state, panels: nextPanels };
        save(next);
        return { panels: nextPanels };
      }),

    movePanelToDock: (id, targetDock, targetIndex) =>
      set((state) => {
        const nextPanels = { ...state.panels };
        const dockSiblings = (Object.values(nextPanels) as PanelLayoutConfig[])
          .filter((p) => p.dock === targetDock && p.id !== id)
          .sort((a, b) => a.order - b.order);

        const insertAt =
          targetIndex !== undefined
            ? Math.max(0, Math.min(dockSiblings.length, targetIndex))
            : dockSiblings.length;

        const moved: PanelLayoutConfig = {
          ...nextPanels[id],
          dock: targetDock,
        };
        dockSiblings.splice(insertAt, 0, moved);
        dockSiblings.forEach((p, idx) => {
          nextPanels[p.id] = { ...p, order: idx };
        });

        const nextZ = state.floatingZOrder.filter((fid) => fid !== id);
        const next = { ...state, panels: nextPanels, floatingZOrder: nextZ, draggingPanelId: null };
        save(next);
        return { panels: nextPanels, floatingZOrder: nextZ, draggingPanelId: null };
      }),

    floatPanel: (id, x, y) =>
      set((state) => {
        const prev = state.panels[id];
        const nextX = x !== undefined ? Math.max(12, Math.round(x)) : prev.x;
        const nextY = y !== undefined ? Math.max(56, Math.round(y)) : prev.y;
        const nextPanels = {
          ...state.panels,
          [id]: {
            ...prev,
            dock: 'floating' as const,
            open: true,
            x: nextX,
            y: nextY,
          },
        };
        const nextZ = [...state.floatingZOrder.filter((fid) => fid !== id), id];
        const next = { ...state, panels: nextPanels, floatingZOrder: nextZ, draggingPanelId: null };
        save(next);
        return { panels: nextPanels, floatingZOrder: nextZ, draggingPanelId: null };
      }),

    updateFloatingRect: (id, rect) =>
      set((state) => {
        const prev = state.panels[id];
        const nextPanels = {
          ...state.panels,
          [id]: {
            ...prev,
            x: rect.x !== undefined ? Math.max(4, Math.round(rect.x)) : prev.x,
            y: rect.y !== undefined ? Math.max(52, Math.round(rect.y)) : prev.y,
            width:
              rect.width !== undefined ? Math.max(240, Math.min(640, Math.round(rect.width))) : prev.width,
            height:
              rect.height !== undefined
                ? Math.max(160, Math.min(820, Math.round(rect.height)))
                : prev.height,
          },
        };
        const next = { ...state, panels: nextPanels };
        save(next);
        return { panels: nextPanels };
      }),

    bringFloatingToFront: (id) =>
      set((state) => ({
        floatingZOrder: [...state.floatingZOrder.filter((fid) => fid !== id), id],
      })),

    registerPanelLayout: (defaultConfig) => {
      customPanelDefaults.set(defaultConfig.id, { ...defaultConfig });
      set((state) => {
        if (state.panels[defaultConfig.id]) return state;
        const nextPanels = {
          ...state.panels,
          [defaultConfig.id]: { ...defaultConfig },
        };
        const next = { ...state, panels: nextPanels };
        save(next);
        return { panels: nextPanels };
      });
    },

    setDraggingPanelId: (id) => set({ draggingPanelId: id }),

    sendPanelToExternal: (id) =>
      set((state) => ({
        externalPanelIds: state.externalPanelIds.includes(id)
          ? state.externalPanelIds
          : [...state.externalPanelIds, id],
      })),

    returnPanelFromExternal: (id) =>
      set((state) => ({
        externalPanelIds: state.externalPanelIds.filter((eid) => eid !== id),
      })),

    sendAllPanelsToExternal: (panelIds) =>
      set(() => ({
        externalPanelIds: Array.from(new Set(panelIds)),
      })),

    returnAllPanelsFromExternal: () =>
      set((state) => (state.externalPanelIds.length === 0 ? state : { externalPanelIds: [] })),

    resetGuiLayout: () =>
      set(() => {
        const fresh = createDefaultWorkspaceLayout();
        persistLayout(fresh);
        return {
          ...fresh,
          floatingZOrder: [],
          draggingPanelId: null,
          externalPanelIds: [],
        };
      }),
  };
});
