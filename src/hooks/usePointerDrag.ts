import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Pointer-based drag and drop. HTML5 drag events are intercepted by the
 * desktop webview on Windows, and they cannot be styled or cancelled with
 * Esc; pointer events work the same in every runtime.
 *
 * - A drag starts after the pointer moves 5px, so clicks stay clicks.
 * - `resolve` maps the pointer position to a drop target (or null).
 * - Containers marked `data-autoscroll` scroll when the pointer nears an edge.
 * - Esc cancels; the click that ends a drag is swallowed.
 */
export interface DragSession<T, D> {
  item: T;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  target: D | null;
}

interface Options<T, D> {
  resolve: (x: number, y: number, item: T) => D | null;
  onDrop: (item: T, target: D) => void;
}

const EDGE = 56;
const MAX_SPEED = 18;

export function usePointerDrag<T, D>({ resolve, onDrop }: Options<T, D>) {
  const [drag, setDrag] = useState<DragSession<T, D> | null>(null);
  const ref = useRef<DragSession<T, D> | null>(null);
  const opts = useRef({ resolve, onDrop });
  opts.current = { resolve, onDrop };
  const frame = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });

  const update = (next: DragSession<T, D> | null) => {
    ref.current = next;
    setDrag(next);
  };

  const autoscroll = useCallback(() => {
    const d = ref.current;
    if (!d) return;
    const { x, y } = pointer.current;
    let el = document.elementFromPoint(x, y) as HTMLElement | null;
    let scrolled = false;
    while (el) {
      if (el.dataset.autoscroll !== undefined) {
        const r = el.getBoundingClientRect();
        const speed = (dist: number) => Math.ceil(((EDGE - dist) / EDGE) * MAX_SPEED);
        if (el.scrollWidth > el.clientWidth) {
          if (x - r.left < EDGE) ((el.scrollLeft -= speed(x - r.left)), (scrolled = true));
          else if (r.right - x < EDGE) ((el.scrollLeft += speed(r.right - x)), (scrolled = true));
        }
        if (el.scrollHeight > el.clientHeight) {
          if (y - r.top < EDGE) ((el.scrollTop -= speed(y - r.top)), (scrolled = true));
          else if (r.bottom - y < EDGE) ((el.scrollTop += speed(r.bottom - y)), (scrolled = true));
        }
      }
      el = el.parentElement;
    }
    if (scrolled) {
      const target = opts.current.resolve(x, y, d.item);
      if (target !== d.target) update({ ...d, target });
    }
    frame.current = requestAnimationFrame(autoscroll);
  }, []);

  const start = useCallback(
    (e: React.PointerEvent<HTMLElement>, item: T) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.currentTarget;
      const startX = e.clientX;
      const startY = e.clientY;
      let started = false;

      const move = (ev: PointerEvent) => {
        pointer.current = { x: ev.clientX, y: ev.clientY };
        if (!started) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
          started = true;
          const r = el.getBoundingClientRect();
          document.body.style.cursor = "grabbing";
          update({
            item,
            x: ev.clientX,
            y: ev.clientY,
            offsetX: startX - r.left,
            offsetY: startY - r.top,
            width: r.width,
            height: r.height,
            target: opts.current.resolve(ev.clientX, ev.clientY, item),
          });
          frame.current = requestAnimationFrame(autoscroll);
          return;
        }
        const d = ref.current;
        if (d) update({ ...d, x: ev.clientX, y: ev.clientY, target: opts.current.resolve(ev.clientX, ev.clientY, item) });
      };

      const finish = (commit: boolean) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("keydown", key, true);
        cancelAnimationFrame(frame.current);
        document.body.style.cursor = "";
        const d = ref.current;
        update(null);
        if (!started) return;
        // The click that follows a drag must not open the card.
        const swallow = (ev: MouseEvent) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
        if (commit && d?.target != null) opts.current.onDrop(d.item, d.target);
      };
      const up = () => finish(true);
      const cancel = () => finish(false);
      const key = (ev: KeyboardEvent) => {
        if (ev.key === "Escape" && started) {
          ev.stopPropagation();
          ev.preventDefault();
          finish(false);
        }
      };

      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("keydown", key, true);
    },
    [autoscroll],
  );

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return { drag, start };
}

/** Topmost element under the pointer that matches `selector`. */
export function hitTest(x: number, y: number, selector: string): HTMLElement | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const match = (el as HTMLElement).closest<HTMLElement>(selector);
    if (match) return match;
  }
  return null;
}
