import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANT: Record<Variant, string> = {
  primary: "bg-tally text-tally-ink font-semibold hover:brightness-110 active:brightness-95",
  secondary: "bg-raised text-ink border border-line-strong hover:bg-hover hover:border-line-hover",
  ghost: "text-ink-muted hover:text-ink hover:bg-hover",
  danger: "text-danger hover:bg-danger/10",
};

const SIZE: Record<Size, string> = {
  sm: "h-[26px] px-2 text-xs gap-1.5",
  md: "h-[30px] px-3 text-sm gap-2",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  shortcut?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, shortcut, className, children, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-ctl whitespace-nowrap transition-[background,color,filter,border-color] duration-100 disabled:pointer-events-none disabled:opacity-45",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
      {shortcut && (
        <kbd
          className={cn(
            "ml-0.5 font-mono text-[10.5px] leading-none max-md:hidden",
            variant === "primary" ? "text-tally-ink/60" : "text-ink-faint",
          )}
        >
          {shortcut}
        </kbd>
      )}
    </button>
  );
});

export function IconButton({
  label,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-[26px] shrink-0 items-center justify-center rounded-ctl text-ink-faint transition-colors hover:bg-hover hover:text-ink disabled:opacity-40",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
