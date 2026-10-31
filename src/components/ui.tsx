import type { ReactNode } from "react";

type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "danger";
  disabled?: boolean;
  title?: string;
  className?: string;
};

const VARIANTS = {
  primary: "btn-primary bg-accent text-bg hover:brightness-110",
  ghost: "text-muted hover:bg-line hover:text-fg",
  danger: "bg-red text-bg hover:brightness-110",
};

export function Button({ children, onClick, variant = "ghost", disabled, title, className = "" }: ButtonProps) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition
        disabled:cursor-default disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

const PILL = {
  ok: "bg-green/15 text-green",
  open: "bg-blue/15 text-blue",
  closed: "bg-line text-faint",
  full: "bg-red/15 text-red",
  warn: "bg-yellow/15 text-yellow",
  reco: "bg-accent/15 text-accent",
  neutral: "bg-line text-muted",
} as const;

export function Pill({ tone, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[tone]}`}>{children}</span>;
}

/** A titled block of rows, like the boxed lists of libadwaita. */
export function Section({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      {title && (
        <header className="px-1">
          <h2 className="text-sm font-semibold text-fg">{title}</h2>
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </header>
      )}
      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card/70 backdrop-blur-sm">
        {children}
      </div>
    </section>
  );
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="font-medium text-fg">{title}</p>
      {text && <p className="mt-1 text-sm text-muted">{text}</p>}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-card p-6 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h3 className="text-lg font-semibold text-fg">{title}</h3>
          <Button variant="ghost" onClick={onClose} title="Fermer">
            ✕
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Toast({ text }: { text: string }) {
  return (
    <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-line-strong bg-card px-4 py-2 text-sm text-fg shadow-xl">
      {text}
    </div>
  );
}
