import { useEffect, type ReactNode } from 'react';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** Bottom sheet. Closes on backdrop tap or Escape; content scrolls inside it. */
export function Sheet({ title, onClose, children }: SheetProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-white/50" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-label={title}
        className="window pb-safe max-h-[88%] w-full overflow-y-auto"
        onClick={event => event.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between bg-[var(--ink)] px-3 py-1 text-white">
          <h2 className="text-xs font-semibold uppercase tracking-wide">{title}</h2>
          <button type="button" onClick={onClose} aria-label="關閉" className="px-2 text-xl leading-none">
            ×
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}
