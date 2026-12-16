import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "./Button";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

/** Native <dialog>: focus trap, Esc and inert background come from the platform. */
export function Dialog({ open, onClose, title, description, children, footer, width = 480 }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      // React's autoFocus runs before the dialog is modal; mark fields with data-autofocus instead.
      requestAnimationFrame(() => el.querySelector<HTMLElement>("[data-autofocus]")?.focus());
    }
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
      style={{ width }}
      className={cn(
        "m-auto max-h-[85vh] max-w-[calc(100vw-32px)] overflow-hidden rounded-panel border border-line-strong bg-raised p-0 text-ink shadow-float",
        open && "animate-pop",
      )}
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex items-start justify-between gap-4 px-5 pt-4 pb-3">
            <div>
              <h2 className="text-[15px] font-semibold">{title}</h2>
              {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
            </div>
            <IconButton label="Fechar" onClick={onClose} className="-mr-1.5">
              <X size={15} />
            </IconButton>
          </header>
          <div className="overflow-y-auto px-5 pb-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
