import { create } from 'zustand';

export type PanelId =
  | 'layers'
  | 'library'
  | 'inspector'
  | 'zones'
  | 'tools'
  | 'floorplan'
  | 'shortcuts';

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

interface PersistedWorkspaceLayout {
  leftWidth: number;
  rightWidth: number;
  panels: Record<PanelId, PanelLayoutConfig>;
}

const STORAGE_KEY = 'betriebs-layout-planer-gui-v1';

export function createDefaultWorkspaceLayout(): PersistedWorkspaceLayout {
  return {
    leftWidth: 304,
    rightWidth: 304,
    panels: {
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
      tools: {
        id: 'tools',
        dock: 'right',
        order: 2,
        open: false,
        x: 440,
        y: 260,
        width: 300,
        height: 300,
      },
      floorplan: {
        id: 'floorplan',
        dock: 'right',
        order: 3,
        open: false,
        x: 460,
        y: 120,
        width: 300,
        height: 260,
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
    },
  };
}

function loadInitialLayout(): PersistedWorkspaceLayout {
  const defaults = createDefaultWorkspaceLayout();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceLayout>;
    const mergedPanels = { ...defaults.panels };
    if (parsed.panels) {
      for (const key of Object.keys(defaults.panels) as PanelId[]) {
        if (parsed.panels[key]) {
          mergedPanels[key] = { ...defaults.panels[key], ...parsed.panels[key], id: key };
        }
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

    setDraggingPanelId: (id) => set({ draggingPanelId: id }),

    resetGuiLayout: () =>
      set(() => {
        const fresh = createDefaultWorkspaceLayout();
        persistLayout(fresh);
        return {
          ...fresh,
          floatingZOrder: [],
          draggingPanelId: null,
        };
      }),
  };
});
