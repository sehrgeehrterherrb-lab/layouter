import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export type PanelTone = 'indigo' | 'amber' | 'emerald' | 'rose' | 'sky' | 'stone';

const TONE_STYLES: Record<
  PanelTone,
  {
    wrapper: string;
    header: string;
    title: string;
    body: string;
  }
> = {
  indigo: {
    wrapper: 'border-indigo-300 bg-indigo-50/65 shadow-xs',
    header: 'bg-indigo-100/90 border-b border-indigo-200/90 hover:bg-indigo-200/60',
    title: 'text-indigo-950',
    body: 'bg-indigo-50/45',
  },
  amber: {
    wrapper: 'border-amber-300 bg-amber-50/55 shadow-xs',
    header: 'bg-amber-100/90 border-b border-amber-200/90 hover:bg-amber-200/55',
    title: 'text-amber-950',
    body: 'bg-amber-50/40',
  },
  emerald: {
    wrapper: 'border-emerald-300 bg-emerald-50/55 shadow-xs',
    header: 'bg-emerald-100/90 border-b border-emerald-200/90 hover:bg-emerald-200/55',
    title: 'text-emerald-950',
    body: 'bg-emerald-50/40',
  },
  rose: {
    wrapper: 'border-rose-300 bg-rose-50/55 shadow-xs',
    header: 'bg-rose-100/90 border-b border-rose-200/90 hover:bg-rose-200/55',
    title: 'text-rose-950',
    body: 'bg-rose-50/40',
  },
  sky: {
    wrapper: 'border-sky-300 bg-sky-50/55 shadow-xs',
    header: 'bg-sky-100/90 border-b border-sky-200/90 hover:bg-sky-200/55',
    title: 'text-sky-950',
    body: 'bg-sky-50/40',
  },
  stone: {
    wrapper: 'border-stone-300 bg-stone-100/80 shadow-xs',
    header: 'bg-stone-200/85 border-b border-stone-300/80 hover:bg-stone-300/60',
    title: 'text-stone-800',
    body: 'bg-stone-100/60',
  },
};

interface PanelBoxProps {
  title: string;
  icon?: React.ReactNode;
  tone: PanelTone;
  defaultOpen?: boolean;
  /** Wenn true wird, klappt sich das Panel automatisch auf */
  autoOpenWhen?: boolean;
  headerRight?: React.ReactNode;
  /** Wenn true, nimmt der Bereich im geöffneten Zustand den verfügbaren Flex-Platz ein */
  growWhenOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const PanelBox: React.FC<PanelBoxProps> = ({
  title,
  icon,
  tone,
  defaultOpen = true,
  autoOpenWhen = false,
  headerRight,
  growWhenOpen = false,
  className = '',
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const styles = TONE_STYLES[tone];

  useEffect(() => {
    if (autoOpenWhen) setOpen(true);
  }, [autoOpenWhen]);

  return (
    <section
      className={`rounded-lg border-2 overflow-hidden flex flex-col ${styles.wrapper} ${
        open && growWhenOpen ? 'flex-1 min-h-0' : 'shrink-0'
      } ${className}`}
    >
      <div
        className={`flex items-center justify-between gap-2 px-2.5 py-2 select-none transition-colors ${
          styles.header
        } ${!open ? 'border-b-0' : ''}`}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`flex items-center gap-1.5 font-semibold text-xs tracking-wide uppercase min-w-0 flex-1 text-left ${styles.title}`}
        >
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-75" />
          )}
          {icon && <span className="shrink-0">{icon}</span>}
          <span className="truncate">{title}</span>
        </button>
        {headerRight && (
          <div className="shrink-0 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {headerRight}
          </div>
        )}
      </div>

      {open && (
        <div className={`flex-1 min-h-0 flex flex-col ${styles.body}`}>{children}</div>
      )}
    </section>
  );
};
