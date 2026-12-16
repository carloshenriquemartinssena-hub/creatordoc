import { forwardRef, useLayoutEffect, useRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export const inputClass =
  "h-[30px] w-full rounded-ctl border border-line-strong bg-canvas px-2.5 text-sm text-ink placeholder:text-ink-faint outline-none transition-colors focus:border-tally/70 focus:ring-2 focus:ring-tally/15";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cn(inputClass, className)} {...rest} />;
});

/** Textarea that grows with its content (Notion-style editing). */
export const AutoTextarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number }
>(function AutoTextarea({ className, minRows = 2, value, ...rest }, forwarded) {
  const inner = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={(el) => {
        inner.current = el;
        if (typeof forwarded === "function") forwarded(el);
        else if (forwarded) forwarded.current = el;
      }}
      rows={minRows}
      value={value}
      className={cn("w-full resize-none overflow-hidden bg-transparent text-sm leading-relaxed text-ink outline-none placeholder:text-ink-faint", className)}
      {...rest}
    />
  );
});

export function Label({ children, htmlFor }: { children: string; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-xs text-ink-muted">
      {children}
    </label>
  );
}
