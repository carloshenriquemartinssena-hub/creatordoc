import { useSyncExternalStore } from "react";
import { Check, CircleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

interface ToastItem {
  id: number;
  message: string;
  tone: "ok" | "error";
  action?: { label: string; run: () => void };
}

let items: ToastItem[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

export const toast = {
  ok(message: string, action?: ToastItem["action"]) {
    push({ message, tone: "ok", action });
  },
  error(message: string) {
    push({ message, tone: "error" });
  },
};

function push(t: Omit<ToastItem, "id">) {
  // The same message twice in a row replaces the first instead of stacking.
  items = items.filter((x) => !(x.message === t.message && !x.action && !t.action));
  const id = ++seq;
  items = [...items.slice(-2), { ...t, id }];
  emit();
  setTimeout(() => dismiss(id), t.action ? 7000 : t.tone === "error" ? 6000 : 3200);
}

/** Turns any thrown value into a message a person can act on. */
export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return "Algo deu errado. Tente novamente.";
}

export function Toaster() {
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => items,
  );
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 left-1/2 z-50 max-md:bottom-[calc(76px+env(safe-area-inset-bottom))] flex -translate-x-1/2 flex-col items-center gap-2">
      {list.map((t) => (
        <div
          key={t.id}
          role={t.tone === "error" ? "alert" : "status"}
          className="pointer-events-auto flex animate-pop items-center gap-2.5 rounded-panel border border-line-strong bg-raised py-2 pr-2 pl-3 text-sm shadow-float"
        >
          {t.tone === "ok" ? (
            <Check size={14} className="text-tally" />
          ) : (
            <CircleAlert size={14} className="text-danger" />
          )}
          <span className={cn("max-w-[440px]", t.tone === "error" && "text-ink")}>{t.message}</span>
          {t.action ? (
            <button
              type="button"
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
              className="rounded-ctl px-2 py-1 text-xs font-medium text-tally hover:bg-tally-soft"
            >
              {t.action.label}
            </button>
          ) : (
            <span className="w-1" />
          )}
        </div>
      ))}
    </div>
  );
}
