"use client";
/**
 * Small building blocks of the question bank and the set generator, drawn from the UI kit:
 * colour tokens only, 4-pt spacing, 48px touch targets on phones, 150–300ms ease-out motion.
 */
import React, { useEffect, useId, useRef } from "react";
import { Loader2, X, type LucideIcon } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-dark disabled:bg-line-strong disabled:text-muted",
  secondary: "border border-line-strong bg-card text-text hover:bg-sunken disabled:text-muted",
  ghost: "text-primary hover:bg-primary-tint disabled:text-muted",
  danger: "bg-danger text-on-primary hover:opacity-90 disabled:opacity-50",
};

/** The button look, for a link that acts as a button. */
export const btnCls = (variant: BtnVariant = "secondary") =>
  cx(
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed sm:min-h-10 sm:text-[15px]",
    BTN[variant]
  );

export function Btn({
  variant = "secondary",
  icon: Icon,
  busy,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; icon?: LucideIcon; busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={cx(btnCls(variant), className)}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden /> : null}
      {children}
    </button>
  );
}

/** A choice chip: a preset the teacher can tap instead of typing. */
export function Chip({ on, children, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={!!on}
      {...rest}
      className={cx(
        "inline-flex min-h-12 items-center gap-1.5 rounded-full border px-4 text-[15px] font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-9 sm:px-3 sm:text-sm",
        on ? "border-primary bg-primary-soft text-primary" : "border-line-strong bg-card text-text hover:bg-sunken",
        className
      )}
    >
      {children}
    </button>
  );
}

/** A row of equal choices where exactly one is chosen (sets ১–৪, columns ১/২/৩). */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T;
  options: { value: T; label: React.ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("flex rounded-xl bg-sunken p-1", disabled && "opacity-60")}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cx(
              "min-h-12 flex-1 rounded-lg px-3 text-base font-semibold transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-primary sm:min-h-10",
              on ? "bg-card text-primary shadow-card" : "text-muted hover:text-text"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Check({ checked, onChange, children, hint }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2 sm:min-h-0">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]" />
      <span className="min-w-0">
        <span className="block text-base font-medium text-text sm:text-[15px]">{children}</span>
        {hint && <span className="mt-0.5 block text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-muted">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

export const inputCls =
  "min-h-12 w-full min-w-0 rounded-xl border border-line-strong bg-card px-3 text-base text-text placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-soft sm:min-h-11";

export const textareaCls =
  "w-full min-w-0 rounded-xl border border-line-strong bg-card px-3 py-2.5 text-base leading-relaxed text-text placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-soft";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";
const TONE: Record<Tone, string> = {
  success: "bg-success-soft text-success-ink",
  warning: "bg-warning-soft text-warning-ink",
  danger: "bg-danger-soft text-danger-ink",
  info: "bg-info-soft text-info-ink",
  neutral: "bg-sunken text-text",
};

export function StatusChip({ tone, icon: Icon, children, onClick }: { tone: Tone; icon?: LucideIcon; children: React.ReactNode; onClick?: () => void }) {
  const cls = cx("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold", TONE[tone]);
  const inner = (
    <>
      {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
      {children}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={cx(cls, "min-h-12 transition-opacity duration-150 hover:opacity-85 sm:min-h-9")}>
      {inner}
    </button>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

export function Notice({ tone, icon: Icon, children, action }: { tone: Tone; icon?: LucideIcon; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={cx("flex flex-wrap items-start gap-3 rounded-xl px-4 py-3 text-[15px]", TONE[tone])} role={tone === "danger" ? "alert" : undefined}>
      {Icon && <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />}
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx("rounded-2xl border border-line bg-card shadow-card", className)}>
      {children}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("qs-pulse rounded-lg bg-sunken", className)} />;
}

/** Closes on Escape, keeps focus inside, gives focus back where it was. */
export function useModal(open: boolean, onClose: () => void) {
  const box = useRef<HTMLDivElement>(null);
  // callers pass a new function on every render; keep the latest without re-running the effect
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      const first = box.current?.querySelector<HTMLElement>("[data-autofocus]") ?? box.current?.querySelector<HTMLElement>("button, input, select, textarea");
      first?.focus();
    }, 20);
    const key = (e: KeyboardEvent) => {
      // with a dialog over a sheet, only the one holding focus answers the keys
      const a = document.activeElement;
      if (box.current && a && a !== document.body && a.closest("[data-modal]") !== box.current) return;
      if (e.key === "Escape") close.current();
      if (e.key === "Tab" && box.current) {
        const f = Array.from(box.current.querySelectorAll<HTMLElement>("button:not([disabled]), input, select, textarea, a[href]"));
        if (!f.length) return;
        const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [open]);
  return box;
}

/** A confirm dialog: the question, what happens, "না, থাক" and the named action. */
export function ConfirmDialog({
  open,
  title,
  children,
  cancel = "না, থাক",
  confirm,
  danger,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  cancel?: string;
  confirm: string;
  danger?: boolean;
  /** the action is running: spinner on the named button, both buttons wait */
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const box = useModal(open, onCancel);
  const titleId = useId();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-text/40 p-4 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={box} data-modal role="alertdialog" aria-modal="true" aria-labelledby={titleId} className="qs-pop w-full max-w-md rounded-3xl bg-card p-6 shadow-sheet">
        <h2 id={titleId} className="text-xl font-bold text-text">
          {title}
        </h2>
        <div className="mt-2 text-base leading-relaxed text-muted">{children}</div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Btn onClick={onCancel} disabled={busy} data-autofocus>
            {cancel}
          </Btn>
          <Btn variant={danger ? "danger" : "primary"} busy={busy} onClick={onConfirm}>
            {confirm}
          </Btn>
        </div>
      </div>
    </div>
  );
}

/** A sheet from the bottom on phones, a dialog on wider screens. */
export function Sheet({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  wide,
}: {
  open: boolean;
  title: string;
  description?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  const box = useModal(open, onClose);
  const titleId = useId();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-text/40 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        data-modal
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx("qs-rise flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-card shadow-sheet sm:rounded-3xl", wide ? "sm:max-w-4xl" : "sm:max-w-xl")}
      >
        <div className="flex items-start gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-xl font-bold text-text">
              {title}
            </h2>
            {description && <p className="mt-1 text-[15px] text-muted">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="বন্ধ করুন" className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-muted hover:bg-sunken sm:h-10 sm:w-10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-line px-6 py-4 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * A settings section: always open on wide screens, an accordion on phones with a one-line
 * summary of what is chosen.
 */
export function Section({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className="border-b border-line last:border-b-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="flex min-h-14 w-full items-center gap-3 px-5 text-left lg:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold text-text">{title}</span>
          {summary && !open && <span className="block truncate text-sm text-muted">{summary}</span>}
        </span>
        <span aria-hidden className={cx("text-xl text-muted transition-transform duration-220 ease-out", open && "rotate-180")}>
          ⌄
        </span>
      </button>
      <h3 className="hidden px-5 pt-5 text-base font-bold text-text lg:block">{title}</h3>
      <div id={id} className={cx("space-y-4 px-5 pb-5 lg:block lg:pt-3", open ? "block" : "hidden")}>
        {children}
      </div>
    </section>
  );
}

/** A small label on a card (answer, level, tag). Colour always comes with words. */
export function Pill({ tone = "neutral", children }: { tone?: Tone | "primary"; children: React.ReactNode }) {
  return (
    <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-semibold", tone === "primary" ? "bg-primary-soft text-primary" : TONE[tone])}>
      {children}
    </span>
  );
}

/** A square icon button with a name for screen readers; 48px on phones. */
export function IconBtn({
  icon: Icon,
  label,
  danger,
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; danger?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx(
        "grid h-12 w-12 shrink-0 place-items-center rounded-xl transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 sm:h-10 sm:w-10",
        danger ? "text-danger hover:bg-danger-soft" : "text-muted hover:bg-sunken hover:text-text",
        className
      )}
    >
      <Icon className="h-5 w-5" aria-hidden />
    </button>
  );
}

/** Nothing to show yet: what this place is for and the one thing to do. */
export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="qs-rise flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-card px-6 py-12 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-primary-soft text-primary">
        <Icon className="h-7 w-7" aria-hidden />
      </span>
      <h3 className="mt-4 text-lg font-bold text-text">{title}</h3>
      {children && <div className="mt-1 max-w-md text-[15px] leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** A labelled drop-down where the first choice means "any". */
export function SelectField({
  label,
  value,
  options,
  onChange,
  any = "সব",
  disabled,
}: {
  label: string;
  value: string | null;
  options: [string, string][];
  onChange: (v: string | null) => void;
  /** the "all" choice; null leaves it out */
  any?: string | null;
  disabled?: boolean;
}) {
  return (
    <Field label={label}>
      {(id) => (
        <select id={id} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} className={cx(inputCls, "disabled:bg-sunken disabled:text-muted")}>
          {any !== null && <option value="">{any}</option>}
          {options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** Tabs of one page; scrolls sideways on phones. */
export function Tabs<T extends string>({
  value,
  tabs,
  onChange,
  label,
}: {
  value: T;
  tabs: { id: T; label: string; icon?: LucideIcon; badge?: string; disabled?: boolean }[];
  onChange: (t: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
      {tabs.map(({ id, label: l, icon: Icon, badge, disabled }) => {
        const on = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={on}
            disabled={disabled}
            onClick={() => onChange(id)}
            className={cx(
              "relative inline-flex min-h-12 shrink-0 items-center gap-2 px-4 text-base font-semibold transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40",
              on ? "text-primary" : "text-muted hover:text-text"
            )}
          >
            {Icon && <Icon className="h-5 w-5" aria-hidden />}
            {l}
            {badge && <span className="rounded-full bg-sunken px-2 text-sm text-text">{badge}</span>}
            <span aria-hidden className={cx("absolute inset-x-2 -bottom-px h-[3px] rounded-full transition-colors duration-220", on ? "bg-primary" : "bg-transparent")} />
          </button>
        );
      })}
    </div>
  );
}
