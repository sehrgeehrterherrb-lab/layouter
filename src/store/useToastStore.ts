import { create } from 'zustand';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
  detail?: string;
}

interface ToastState {
  toasts: ToastItem[];
  showToast: (message: string, tone?: ToastTone, detail?: string, durationMs?: number) => void;
  dismissToast: (id: string) => void;
}

let toastCounter = 0;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],

  showToast: (message, tone = 'success', detail, durationMs = 4200) => {
    const id = `toast-${++toastCounter}-${Date.now()}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, tone, message, detail }],
    }));

    if (durationMs > 0) {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, durationMs);
    }
  },

  dismissToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },
}));

/** Bequemer Direktaufruf auch aus Stores/Utils ohne React-Hook */
export function showToast(
  message: string,
  tone: ToastTone = 'success',
  detail?: string,
  durationMs = 4200,
): void {
  useToastStore.getState().showToast(message, tone, detail, durationMs);
}
