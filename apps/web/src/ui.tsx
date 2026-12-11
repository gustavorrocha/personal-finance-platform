import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

const ICONS = {
  sync: (
    <path d="M21 12a9 9 0 0 1-15.5 6.2M3 12A9 9 0 0 1 18.5 5.8M18.5 2v4h-4M5.5 22v-4h4" />
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  plug: <path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0V7zM12 17v5" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  download: <path d="M12 4v12m-5-5 5 5 5-5M5 20h14" />,
  upload: <path d="M12 20V8m-5 5 5-5 5 5M5 4h14" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4zm10-14 4 4" />,
};

/** Line icon that takes the text colour; decorative, so screen readers skip it. */
export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

/** Two or more mutually exclusive options shown side by side as a pill switch. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; lang?: string }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="choice">
      <span id={id}>{label}</span>
      <div role="group" aria-labelledby={id}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            lang={option.lang}
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Modal window on the native <dialog>: focus trap, Esc and backdrop click close it. */
export function Dialog({
  open,
  title,
  closeLabel,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="dialog-body">
          <header className="dialog-header">
            <h2 id="dialog-title">{title}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label={closeLabel}
              onClick={onClose}
            >
              ×
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}

export type MenuItem = {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
};

/** Dropdown of actions; closes on selection, outside click or Esc. */
export function Menu({ label, items }: { label: string; items: MenuItem[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        menu.open = false;
        menu.querySelector("summary")?.focus();
      } else if (!menu.contains(event.target as Node)) {
        menu.open = false;
      }
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details className="menu" ref={ref}>
      <summary aria-label={label} title={label}>
        ⋯
      </summary>
      <div className="menu-items" role="menu">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (ref.current) ref.current.open = false;
              item.onSelect();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </details>
  );
}

/** Short-lived notice in a corner, visible wherever the page is scrolled. */
export function Toast({
  message,
  tone = "info",
  closeLabel,
  onDone,
}: {
  message?: string;
  tone?: "info" | "error";
  closeLabel: string;
  onDone: () => void;
}) {
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(onDone, tone === "error" ? 8000 : 4000);
    return () => window.clearTimeout(timer);
  }, [message, tone, onDone]);
  return (
    <div className="toast-region" role={tone === "error" ? "alert" : "status"}>
      {message && (
        <div className={`toast ${tone}`}>
          <span>{message}</span>
          <button
            type="button"
            className="icon-button"
            onClick={onDone}
            aria-label={closeLabel}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

/** Rendered width of an element, so an SVG can draw in real pixels and its
 * text stays at its CSS size instead of scaling with the container. */
export function useWidth(fallback: number) {
  const [width, setWidth] = useState(fallback);
  const ref = useCallback((node: Element | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** On a phone the detail sits below its list: bring it into view once chosen. */
export function revealOnPhone(id: string) {
  if (!matchMedia("(max-width: 899px)").matches) return;
  requestAnimationFrame(() =>
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }),
  );
}

/** The month in view as a title; it opens a year with its twelve months to pick
 * from. Months after `max` (the current one) have no data yet. */
export function MonthPicker({
  value,
  max,
  locale,
  disabled,
  labels,
  onChange,
}: {
  value: string;
  max: string;
  locale: string;
  disabled: boolean;
  labels: { month: string; previousYear: string; nextYear: string };
  onChange: (month: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(Number(value.slice(0, 4)));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !box.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const name = (month: number, form: "long" | "short") =>
    new Intl.DateTimeFormat(locale, { month: form, timeZone: "UTC" }).format(
      new Date(Date.UTC(2026, month, 1)),
    );
  const title = value
    ? `${name(Number(value.slice(5)) - 1, "long")} ${value.slice(0, 4)}`
    : "—";
  return (
    <div className="month-picker" ref={box}>
      <button
        type="button"
        className="month-title"
        aria-label={`${labels.month}: ${title}`}
        aria-expanded={open}
        disabled={disabled || !value}
        onClick={() => {
          setYear(Number(value.slice(0, 4)));
          setOpen(!open);
        }}
      >
        {title}
        <span className="caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="month-popover" role="group" aria-label={labels.month}>
          <div className="month-popover-year">
            <button
              type="button"
              className="step"
              aria-label={labels.previousYear}
              onClick={() => setYear(year - 1)}
            >
              <span aria-hidden="true">‹</span>
            </button>
            <strong>{year}</strong>
            <button
              type="button"
              className="step"
              aria-label={labels.nextYear}
              disabled={year >= Number(max.slice(0, 4))}
              onClick={() => setYear(year + 1)}
            >
              <span aria-hidden="true">›</span>
            </button>
          </div>
          <div className="month-grid">
            {Array.from({ length: 12 }, (_, index) => {
              const month = `${year}-${String(index + 1).padStart(2, "0")}`;
              return (
                <button
                  key={month}
                  type="button"
                  aria-pressed={month === value}
                  disabled={month > max}
                  onClick={() => {
                    setOpen(false);
                    if (month !== value) onChange(month);
                  }}
                >
                  {name(index, "short").replace(".", "")}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
