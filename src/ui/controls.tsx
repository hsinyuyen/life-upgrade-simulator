import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

const BUTTON_STYLES = {
  primary: 'border border-[var(--ink)] bg-[var(--accent)] font-semibold text-[var(--on-accent)]',
  ghost: 'border border-[var(--ink)] bg-white text-[var(--ink)]',
  danger: 'border border-[var(--bad)] bg-white text-[var(--bad)]',
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BUTTON_STYLES;
  small?: boolean;
}

export function Button({ variant = 'ghost', small = false, className = '', ...rest }: ButtonProps) {
  const size = small ? 'px-3 py-1.5 text-sm' : 'px-4 py-3 text-base';
  return (
    <button
      type="button"
      {...rest}
      className={`rounded-xl active:opacity-70 disabled:opacity-40 ${size} ${BUTTON_STYLES[variant]} ${className}`}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`window p-4 ${className}`}>
      {children}
    </section>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="win-title mb-2 flex items-center justify-between">
      <h2 className="text-xs font-semibold text-[var(--ink)]">{children}</h2>
      {right}
    </div>
  );
}

interface NumFieldProps {
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
  className?: string;
  label?: string;
}

/** Numeric input where 0 means "empty", so a fresh row shows a placeholder instead of "0". */
export function NumField({ value, onChange, placeholder, className = '', label }: NumFieldProps) {
  const [text, setText] = useState(value ? String(value) : '');

  useEffect(() => {
    if ((Number(text) || 0) !== value) setText(value ? String(value) : '');
    // `text` is intentionally not a dependency: only external value changes should reset it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <input
      aria-label={label}
      inputMode="decimal"
      type="text"
      value={text}
      placeholder={placeholder}
      onFocus={event => event.currentTarget.select()}
      onChange={event => {
        const next = event.target.value.replace(',', '.');
        if (next !== '' && !/^\d*\.?\d*$/.test(next)) return;
        setText(next);
        const parsed = parseFloat(next);
        onChange(Number.isFinite(parsed) ? parsed : 0);
      }}
      className={`w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2 py-2 text-center text-base outline-none focus:border-[var(--accent)] ${className}`}
    />
  );
}

export function TextField({
  value, onChange, placeholder, className = '', label,
}: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; label?: string }) {
  return (
    <input
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={event => onChange(event.target.value)}
      className={`w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-base outline-none focus:border-[var(--accent)] ${className}`}
    />
  );
}

interface SegmentedProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  return (
    <div className="flex gap-1.5">
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          data-active={option.value === value}
          className="chip flex-1 py-2 text-sm"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Bar({ value, max, color = 'var(--accent)' }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2.5 overflow-hidden border border-[var(--ink)] bg-white" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-[var(--muted)]">{children}</p>;
}
