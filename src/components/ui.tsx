import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { moduleColor } from "../lib/colors";

type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "accent" | "ghost" | "outline" | "danger";
  disabled?: boolean;
  title?: string;
  className?: string;
};

const VARIANTS = {
  primary: "btn-primary bg-accent text-bg-deep hover:brightness-110",
  accent: "border border-accent/50 text-accent hover:bg-accent/10",
  ghost: "text-muted hover:bg-line hover:text-fg",
  outline: "border border-line-strong text-fg hover:bg-line",
  danger: "border border-red/50 text-red hover:bg-red/10",
};

export function Button({ children, onClick, variant = "ghost", disabled, title, className = "" }: ButtonProps) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 whitespace-nowrap text-[13px] font-medium transition-colors
        disabled:cursor-default disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

const PILL = {
  ok: "text-green",
  open: "text-blue",
  closed: "text-faint",
  full: "text-red",
} as const;

/** Status as a coloured dot + word: quieter than a filled badge. */
export function Pill({ tone, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${PILL[tone]}`}>
      <span className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

/** Module code with its family colour. */
export function ModuleTag({ code }: { code: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted">
      <span className="size-2 rounded-[3px]" style={{ background: moduleColor(code) }} />
      {code}
    </span>
  );
}

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[22px] font-medium tracking-tight text-fg">{title}</h1>
        {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

/** A titled group of rows separated by hairlines. */
export function Section({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      {title && (
        <header className="mb-2">
          <h2 className="text-[13px] font-semibold text-fg">{title}</h2>
          {hint && <p className="mt-0.5 max-w-prose text-xs text-faint">{hint}</p>}
        </header>
      )}
      <div className="divide-y divide-line rounded-lg border border-line bg-card/50">{children}</div>
    </section>
  );
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="px-6 py-16 text-center">
      <p className="font-medium text-fg">{title}</p>
      {text && <p className="mx-auto mt-1 max-w-sm text-[13px] text-muted">{text}</p>}
    </div>
  );
}

/** Segmented control, as in calendar apps (Semaine / Mois…). */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-8 rounded-md border border-line p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded-[5px] px-2.5 text-[13px] transition-colors ${
            o.value === value ? "bg-line-strong text-fg" : "text-muted hover:text-fg"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Modal focus handling: focus moves into the dialog when it opens, Tab cycles inside it,
 * Esc closes it, and focus returns to what was focused before.
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, onClose: () => void, autoFocus = true) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current;
    if (autoFocus) (el?.querySelector<HTMLElement>(FOCUSABLE) ?? el)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      } else if (e.key === "Tab" && el) {
        const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [ref, autoFocus]);
}

/** Side panel sliding in from the right (Esc or click outside closes it). */
export function Panel({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useDialogFocus(ref, onClose);

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-40 flex justify-end bg-black/30"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={label}
        className="panel-in flex h-full w-full max-w-[420px] flex-col border-l border-line-strong bg-card shadow-2xl outline-none"
      >
        {children}
      </aside>
    </div>
  );
}

export function Toast({ text }: { text: string }) {
  return (
    <div
      role="status"
      className="fixed bottom-20 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 md:bottom-5 rounded-md border border-line-strong bg-card px-4 py-2 text-[13px] text-fg shadow-xl"
    >
      {text}
    </div>
  );
}

/** A labelled setting: text on the left, control on the right. */
export function FieldRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p className="text-[13px] text-fg">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-faint">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 rounded-full transition-colors disabled:opacity-40 ${checked ? "bg-accent" : "bg-line-strong"}`}
    >
      <span
        className={`absolute top-0.5 left-0.5 size-4 rounded-full transition-transform ${
          checked ? "translate-x-4 bg-bg-deep" : "bg-fg"
        }`}
      />
    </button>
  );
}

export function Select<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={String(value)}
      onChange={(e) => {
        const o = options.find((x) => String(x.value) === e.target.value);
        if (o) onChange(o.value);
      }}
      className="h-8 rounded-md border border-line bg-bg px-2 text-[13px] text-fg outline-none focus:border-accent"
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-bg px-1 font-sans text-[11px] text-muted">
      {children}
    </kbd>
  );
}
