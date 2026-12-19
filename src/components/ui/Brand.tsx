import markUrl from "@/assets/brand/mark.svg?url";
import { cn } from "@/lib/cn";

/**
 * The IMUNIXX mark: a planet whose two orbits cross into the X of the name,
 * with a moon (the idea) on one of them. Amber on transparent, so it reads on
 * both themes. Source and exports: docs/store/logo/.
 */
export function BrandMark({ size = 20, className }: { size?: number; className?: string }) {
  return <img src={markUrl} width={size} height={size} alt="" aria-hidden draggable={false} className={cn("shrink-0 select-none", className)} />;
}

/** The name as it is drawn in the logo: the final XX in the accent colour. */
export function BrandName({ className }: { className?: string }) {
  return (
    <span className={cn("font-semibold tracking-[0.01em]", className)}>
      IMUNI<span className="text-tally">XX</span>
    </span>
  );
}

/** Mark and name together, as in the logo. */
export function BrandLockup({ size = 20, className, nameClassName }: { size?: number; className?: string; nameClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)} aria-label="IMUNIXX" role="img">
      <BrandMark size={size} />
      <BrandName className={nameClassName} />
    </span>
  );
}
