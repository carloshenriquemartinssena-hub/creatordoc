import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Compass, X } from "lucide-react";
import { useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { policyAccepted } from "@/modules/policy/policy";
import { saveSetting, type Settings } from "@/services/repos/settings";
import { TOUR_STEPS, placeCard, tour, useTourStep, type Box } from "./tour";

const CARD_WIDTH = 320;

function useRecord() {
  const { session } = useApp();
  const invalidate = useInvalidate();
  return useCallback(
    async (value: Settings["onboarding.tour"]) => {
      try {
        await saveSetting(session, "onboarding.tour", value);
        await invalidate("settings");
      } catch {
        // Remembering the tour is a nicety; failing to save never interrupts the person.
      }
    },
    [session, invalidate],
  );
}

/** Follows the element a step points at, wherever layout moves it. */
function useTargetBox(target: string, step: number): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    let frame = 0;
    let scrolled = false;
    let last = "";
    const tick = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
      if (el && !scrolled) {
        el.scrollIntoView({ block: "nearest" });
        scrolled = true;
      }
      const r = el?.getBoundingClientRect();
      const next = r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
      const key = JSON.stringify(next);
      if (key !== last) {
        last = key;
        setBox(next);
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [target, step]);
  return box;
}

function TourLayer({ index }: { index: number }) {
  const step = TOUR_STEPS[index]!;
  const last = index === TOUR_STEPS.length - 1;
  const route = useRoute();
  const record = useRecord();
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [cardHeight, setCardHeight] = useState(180);
  const [view, setView] = useState({ width: window.innerWidth, height: window.innerHeight });

  // Go where the step's target lives, unless the person is already there.
  useEffect(() => {
    if (step.route && route.module !== step.route.module) navigate(step.route);
    // Only when the step changes: the person may wander off and the card waits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useEffect(() => {
    next.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onResize = () => setView({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useLayoutEffect(() => {
    if (card.current) setCardHeight(card.current.offsetHeight);
  }, [index]);

  const close = useCallback(() => {
    tour.stop();
    void record({ status: "closed", step: index, at: Date.now() });
  }, [index, record]);

  const finish = () => {
    tour.stop();
    void record({ status: "done", step: index, at: Date.now() });
  };

  // Esc closes the tour, unless a dialog of the app is open and wants it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const box = useTargetBox(step.target, index);
  const pos = placeCard(box, { width: CARD_WIDTH, height: cardHeight }, view);

  return (
    <>
      {box && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-40 rounded-[8px] border-2 border-tally shadow-[0_0_0_4px_var(--color-tally-soft)] transition-[left,top,width,height] duration-200 motion-reduce:transition-none"
          style={{ left: box.left - 4, top: box.top - 4, width: box.width + 8, height: box.height + 8 }}
        />
      )}
      <div
        ref={card}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="fixed z-50 rounded-panel border border-line-strong bg-raised p-4 shadow-float"
        style={{ left: pos.left, top: pos.top, width: CARD_WIDTH }}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-ink-faint tabular">
              Passo {index + 1} de {TOUR_STEPS.length}
            </div>
            <h2 id="tour-title" className="condensed mt-1 text-[17px] font-semibold">
              {step.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Fechar o tour"
            title="Fechar o tour (Esc)"
            className="-mt-1 -mr-1 rounded-ctl p-1 text-ink-faint hover:bg-hover hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>
        <p id="tour-body" aria-live="polite" className="mt-2 text-sm leading-relaxed text-ink-muted">
          {step.body}
        </p>
        <div className="mt-4 flex items-center gap-2">
          <button type="button" onClick={close} className="mr-auto text-xs text-ink-faint hover:text-ink-muted">
            Pular tour
          </button>
          {index > 0 && (
            <Button size="sm" variant="ghost" onClick={() => tour.go(index - 1)}>
              Voltar
            </Button>
          )}
          <Button ref={next} size="sm" variant="primary" onClick={() => (last ? finish() : tour.go(index + 1))}>
            {last ? "Concluir" : "Próximo"}
          </Button>
        </div>
      </div>
    </>
  );
}

/** A small, quiet invitation. It never opens the tour by itself. */
function TourOffer() {
  const record = useRecord();
  return (
    <aside
      aria-labelledby="tour-offer-title"
      className="fixed right-6 bottom-6 z-40 max-md:right-3 max-md:bottom-[calc(80px+env(safe-area-inset-bottom))] max-md:left-3 max-md:w-auto w-[320px] rounded-panel border border-line-strong bg-raised p-4 shadow-float"
    >
      <div className="flex items-center gap-2">
        <Compass size={16} className="text-tally" aria-hidden />
        <h2 id="tour-offer-title" className="text-sm font-semibold">
          Primeira vez por aqui?
        </h2>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
        Um tour de um minuto mostra onde fica cada coisa. É opcional: dá para fechar quando quiser e refazer em Settings → Ajuda.
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => void record({ status: "declined", step: 0, at: Date.now() })}>
          Agora não
        </Button>
        <Button size="sm" variant="primary" onClick={() => tour.start(0)}>
          Fazer o tour
        </Button>
      </div>
    </aside>
  );
}

export function Tour() {
  const { settings } = useApp();
  const index = useTourStep();
  if (index !== null) return <TourLayer key="layer" index={index} />;
  // Offered once, after the usage notice was read, so the two never compete.
  if (settings["onboarding.tour"] === null && policyAccepted(settings["policy.accepted"])) return <TourOffer />;
  return null;
}
