/**
 * Optional first-access tour (ADR 0012). It points at real parts of the
 * screen, one at a time. It never covers the app: everything stays clickable,
 * and it can be closed at any moment and restarted from Settings → Ajuda.
 */
import { useSyncExternalStore } from "react";
import type { Route } from "@/app/router";

export interface TourStep {
  /** Value of the `data-tour` attribute the step points at. */
  target: string;
  /** Where the target lives; the tour goes there first. */
  route?: Route;
  title: string;
  body: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    target: "nav-overview",
    route: { module: "overview" },
    title: "Overview: o seu ritmo",
    body: "Cada ideia, conteúdo e publicação vira um quadradinho no mapa do ano. Aqui também ficam as próximas publicações e as ideias prontas para produzir.",
  },
  {
    target: "search",
    title: "Buscar ou executar",
    body: "Ctrl K abre a busca: ideias, conteúdos e ações num lugar só. De qualquer tela, N cria uma ideia e C cria um conteúdo.",
  },
  {
    target: "nav-ideavault",
    title: "IdeaVault",
    body: "Guarde ideias antes que elas sumam: categorias, tags, séries e referências. Quando uma ficar pronta, transforme em conteúdo com um clique.",
  },
  {
    target: "nav-calendar",
    title: "Content Calendar",
    body: "Planeje o que sai e quando, por mês, semana, dia ou lista. Arraste um conteúdo para mudar a data.",
  },
  {
    target: "nav-production",
    title: "Production Board",
    body: "Acompanhe cada conteúdo do roteiro à publicação. Arraste entre as etapas ou use Alt + setas.",
  },
  {
    target: "viral-web",
    route: { module: "preflight" },
    title: "Creator Preflight e The Viral Web",
    body: "Revise um conteúdo antes de publicar. Em The Viral Web você aprende por que as pessoas param, ficam e compartilham, com 15 formatos explicados.",
  },
  {
    target: "nav-settings",
    title: "Settings",
    body: "Backup, exportação dos seus dados, perfil do criador e licença. Em Settings → Ajuda você pode refazer este tour quando quiser.",
  },
];

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const GAP = 14;
const MARGIN = 12;

/**
 * Where the step's card goes: beside a target near the left edge (the
 * sidebar), below anything else, above when there is no room below. Always
 * inside the window.
 */
export function placeCard(target: Box | null, card: { width: number; height: number }, view: { width: number; height: number }) {
  const clampX = (x: number) => Math.max(MARGIN, Math.min(x, view.width - card.width - MARGIN));
  const clampY = (y: number) => Math.max(MARGIN, Math.min(y, view.height - card.height - MARGIN));
  if (!target) return { left: clampX(view.width - card.width - 24), top: clampY(view.height - card.height - 24) };
  const right = target.left + target.width;
  if (target.left < view.width / 3 && right + GAP + card.width + MARGIN <= view.width) {
    return { left: right + GAP, top: clampY(target.top + target.height / 2 - 40) };
  }
  const below = target.top + target.height + GAP;
  const top = below + card.height + MARGIN <= view.height ? below : target.top - GAP - card.height;
  return { left: clampX(right - card.width), top: clampY(top) };
}

/* ---- Who is running the tour right now (one per window). ---- */

let step: number | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const tour = {
  current: () => step,
  start(at = 0) {
    step = Math.max(0, Math.min(at, TOUR_STEPS.length - 1));
    emit();
  },
  go(to: number) {
    if (step === null) return;
    step = Math.max(0, Math.min(to, TOUR_STEPS.length - 1));
    emit();
  },
  stop() {
    step = null;
    emit();
  },
};

export function useTourStep(): number | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => step,
  );
}
