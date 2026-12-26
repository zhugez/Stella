import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useT } from "../i18n";

/** True while any sheet is on screen; page shortcuts stand down so typing and Escape stay in the dialog. */
export const sheetOpen = () => !!document.querySelector(".sheet-root");

/** Accessible dialog: centered panel on desktop, bottom sheet on phones. */
export function Sheet({
  open,
  onClose,
  label,
  children,
  wide = false,
  className = "",
  returnFocus,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
  wide?: boolean;
  className?: string;
  returnFocus?: HTMLElement;
}) {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = returnFocus ?? (document.activeElement as HTMLElement | null);
    const onKey = (e: KeyboardEvent) => {
      // The search can lie over a sheet; Escape closes only what is on top.
      // While characters are being composed, Escape only drops them.
      if (e.key === "Escape" && !e.isComposing && !(e.target as Element).closest(".palette")) {
        e.preventDefault();
        onClose();
      }
      if (e.key === "Tab" && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => !x.matches(":disabled"));
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const root = document.documentElement;
    // Keep the scrollbar's room: a page that grows wider is laid out again, and the book behind it built to a new size.
    if (innerWidth > root.clientWidth) root.style.scrollbarGutter = "stable";
    root.classList.add("is-locked");
    requestAnimationFrame(() => (panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current)?.focus({ preventScroll: true }));
    return () => {
      document.removeEventListener("keydown", onKey);
      root.classList.remove("is-locked");
      root.style.scrollbarGutter = "";
      prev?.focus?.({ preventScroll: true });
    };
  }, [open, onClose, returnFocus]);
  if (!open) return null;
  return (
    <div className="sheet-root" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} className={`sheet ${wide ? "sheet-wide" : ""} ${className}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <span className="sheet-grip" aria-hidden="true" />
        <button className="icon-btn sheet-close" onClick={onClose} aria-label={t("close")}>
          <X size={20} />
        </button>
        {children}
      </div>
    </div>
  );
}
