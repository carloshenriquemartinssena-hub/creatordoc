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
    title: "Overview: comece por aqui",
    body: "A página inicial mostra o que fazer agora. Quando você começar a criar, aparecem o seu ritmo, o mapa do ano e as próximas publicações.",
  },
  {
    target: "nav-assistant",
    title: "Assistente",
    body: "Converse com a IA que você conectou: peça ideias, roteiros e legendas. Ela só vê o que você escolher e nada muda sem você aplicar.",
  },
  {
    target: "nav-ideavault",
    title: "IdeaVault",
    body: "Guarde ideias antes que elas sumam. Quando uma ficar pronta, transforme em conteúdo com um clique.",
  },
  {
    target: "nav-production",
    title: "Production Board",
    body: "Acompanhe cada vídeo pelas etapas, do roteiro à publicação. Arraste o cartão quando o trabalho avançar (ou use Alt + setas).",
  },
  {
    target: "nav-calendar",
    title: "Content Calendar",
    body: "Veja o que sai e quando, por mês, semana, dia ou lista. Arraste um conteúdo para mudar a data.",
  },
  {
    target: "nav-more",
    title: "Mais ferramentas",
    body: "Revisão antes de publicar, séries, experimentos, metas, carrosséis, arquivos, modelos e resultados ficam aqui. Em cada tela, o botão Para que serve? explica tudo.",
  },
  {
    target: "search",
    title: "Buscar ou executar",
    body: "Ctrl K abre a busca: ideias, conteúdos e ações num lugar só. De qualquer tela, N cria uma ideia e C cria um conteúdo.",
  },
  {
    target: "nav-settings",
    title: "Settings",
    body: "Perfil, notificações, sincronização e conexões de IA. Backup e atualizações ficam em Avançado. Em Ajuda você pode refazer este tour.",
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
