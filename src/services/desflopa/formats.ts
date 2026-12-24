import type { Platform } from "../repos/content";
import type { Diagnosis, Factor, PlatformMetrics } from "./diagnose";

/**
 * Desflopa → Vacina: "teste outro formato". The same idea told another way,
 * picked by rules from what the diagnosis found (docs/DESFLOPA-METODOLOGIA.md
 * §7). No promise of views: each format says which problem of this video it
 * takes out of the way, with concrete tips and opening lines built from the
 * creator's own idea.
 */

export interface FormatIdea {
  id: string;
  name: string;
  /** Why this format, for this video, in one sentence. */
  why: string;
  /** How it goes, beat by beat (the outline that goes to the Production Board). */
  beats: string[];
  /** The tips that make the difference. */
  tips: string[];
  /** Opening lines with the creator's idea in them. */
  hooks: string[];
}

interface Format {
  id: string;
  name: string;
  /** Factors this format answers, with how strongly. */
  fits: Partial<Record<Factor, number>>;
  /** Extra weight from the numbers and the video itself. */
  bonus?: (c: Context) => number;
  why: (c: Context) => string;
  beats: string[];
  tips: string[];
  hooks: (idea: string) => string[];
}

interface Context {
  d: Diagnosis;
  duration: number;
  platform: Platform | null;
  metrics: PlatformMetrics;
  /** Average watch time as a share of the video, when known. */
  avgPct: number | null;
}

const FORMATS: Format[] = [
  {
    id: "result-first",
    name: "Resultado primeiro",
    fits: { hook: 3, script: 1 },
    bonus: (c) => (c.d.hookLoss !== null && c.d.hookLoss > 35 ? 2 : 0) + (c.avgPct !== null && c.avgPct < 35 ? 1 : 0),
    why: (c) =>
      c.d.hookLoss !== null ? `${Math.round(c.d.hookLoss)}% saíram nos 3 primeiros segundos: começar pelo final tira a espera do caminho.` : "A pessoa decide em 2 segundos se fica: mostrar o fim no começo responde por que ela deveria ficar.",
    beats: ["0–2 s: o resultado final, sem apresentação", "2–5 s: \"e o jeito é mais simples do que parece\"", "o passo a passo, rápido", "fecha voltando à imagem do começo"],
    tips: [
      "O primeiro quadro já é o resultado: nada de logo, \"oi, gente\" ou cenário vazio.",
      "Texto na tela com até 6 palavras dizendo o que a pessoa vai ganhar.",
      "Corte o primeiro silêncio: a fala começa antes de 0,5 s.",
    ],
    hooks: (idea) => [`Olha como fica no final: ${idea}.`, `Esse é o resultado. Agora vou te mostrar como ${idea}.`, `Antes de tudo, o resultado. Depois, como ${idea}.`],
  },
  {
    id: "list",
    name: "Lista rápida (3 itens)",
    fits: { pace: 3, comprehension: 2, script: 1 },
    bonus: (c) => (c.duration > 40 ? 2 : 0) + (c.d.drops.some((d) => d.from > c.duration * 0.3) ? 1 : 0),
    why: (c) => (c.duration > 40 ? `Com ${Math.round(c.duration)} s, uma lista numerada dá ao público um motivo para chegar ao item 3.` : "Uma lista numerada promete um fim claro, e isso segura o público no meio do vídeo."),
    beats: ["0–2 s: \"3 coisas sobre…\" com o número na tela", "item 3 (o mais fraco) primeiro, item 1 (o melhor) por último", "um corte por item", "fim: o item 1, sem despedida"],
    tips: [
      "Mostre o número do item na tela (1/3, 2/3, 3/3): quem vê o 2/3 fica para o 3.",
      "Guarde o melhor item para o fim, e diga no começo que ele é o melhor.",
      "Cada item em até 8 segundos: corte tudo que não é o item.",
    ],
    hooks: (idea) => [`3 coisas que ninguém te conta sobre ${idea}. A última muda tudo.`, `Se você quer ${idea}, faça essas 3 coisas.`, `3 erros que eu cometi antes de ${idea}.`],
  },
  {
    id: "short-cut",
    name: "Versão curta (7 a 15 s)",
    fits: { pace: 2, hook: 1 },
    bonus: (c) => (c.avgPct !== null && c.avgPct < 40 && c.duration > 20 ? 4 : 0) + (c.duration > 30 ? 1 : 0),
    why: (c) =>
      c.avgPct !== null
        ? `Hoje as pessoas veem ${Math.round(c.avgPct)}% do vídeo. Uma versão de 7 a 15 s com só a melhor parte tem mais chance de ser vista até o fim e reassistida.`
        : "Só a melhor parte, em 7 a 15 s: vídeo curto visto até o fim pesa mais que vídeo longo abandonado.",
    beats: ["escolha o melhor momento do vídeo 1", "abra nele", "uma frase de contexto", "corte antes da despedida"],
    tips: [
      "Use o trecho onde a curva ficou mais reta: ali o público já mostrou que gosta.",
      "Termine numa frase que emende no começo: o replay conta como visualização.",
      "Nada de \"segue para mais\" no fim de um vídeo curto: ele quebra o loop.",
    ],
    hooks: (idea) => [`Em 10 segundos: ${idea}.`, `O jeito mais rápido de ${idea}.`, `Só isso já resolve: ${idea}.`],
  },
  {
    id: "loop",
    name: "Final em loop",
    fits: { ending: 3, cta: 1 },
    bonus: (c) => (c.metrics.completionPct != null && c.metrics.completionPct < 15 ? 2 : 0),
    why: () => "Quando o fim emenda no começo, quem chega ao fim assiste de novo sem perceber, e a plataforma conta isso como interesse.",
    beats: ["começa com uma frase cortada no meio", "o conteúdo", "termina com a primeira metade daquela frase", "sem tela final nem despedida"],
    tips: [
      "Grave a última frase pensando na primeira: \"…e é por isso que\" → \"ninguém faz assim\".",
      "O último quadro tem a mesma luz e enquadramento do primeiro.",
      "Tire o \"tchau\" e o \"segue aí\": o fim é a ponte para o começo.",
    ],
    hooks: (idea) => [`…e foi assim que eu aprendi a ${idea}.`, `Ninguém acredita quando eu conto como ${idea}…`, `É por isso que ${idea} funciona.`],
  },
  {
    id: "story",
    name: "História em 3 atos",
    fits: { script: 3, comprehension: 1, aesthetic: 2 },
    bonus: (c) => (c.d.causes.some((x) => x.id.startsWith("drop.")) ? 2 : 0),
    why: (c) =>
      c.d.causes.some((x) => x.id.startsWith("drop."))
        ? "O público saiu em trechos onde a imagem e o som estavam normais: o problema está no que é dito. Uma história com conflito dá um motivo para ficar."
        : "Um problema, uma virada e um resultado prendem mais que uma explicação direta.",
    beats: ["o problema (\"eu errava isso sempre\")", "a tentativa que deu errado", "a virada (o que mudou)", "o resultado, mostrado"],
    tips: [
      "Comece no meio do problema, não no contexto.",
      "Uma frase por ideia: se precisar de \"e\" duas vezes, vire dois cortes.",
      "A virada vem antes da metade do vídeo.",
    ],
    hooks: (idea) => [`Eu passei meses errando isso até descobrir como ${idea}.`, `Ninguém me avisou disso quando eu tentei ${idea}.`, `O dia em que eu finalmente consegui ${idea}.`],
  },
  {
    id: "pov",
    name: "POV / encenação",
    fits: { visual: 3, light: 1, scene: 2, speech: 1, aesthetic: 1 },
    why: () => "Com pouca coisa mudando na tela, uma cena encenada troca de plano a cada fala e dá movimento à mesma ideia.",
    beats: ["texto \"POV: …\" na tela desde 0 s", "você no papel de quem vive a situação", "um corte a cada fala", "a virada engraçada ou útil no fim"],
    tips: [
      "Grave perto da janela, de frente para a luz.",
      "Troque de ângulo a cada fala: são planos de 1 a 2 segundos.",
      "O texto do POV descreve uma situação que o seu público vive.",
    ],
    hooks: (idea) => [`POV: você finalmente descobriu como ${idea}.`, `POV: alguém te pergunta como ${idea}.`, `POV: é a primeira vez que você tenta ${idea}.`],
  },
  {
    id: "reply",
    name: "Resposta a um comentário",
    fits: { cta: 2 },
    bonus: (c) => {
      const v = c.metrics.views;
      const eng = (c.metrics.likes ?? 0) + (c.metrics.comments ?? 0) + (c.metrics.shares ?? 0) + (c.metrics.saves ?? 0);
      return (c.d.verdict === "distribution" ? 3 : 0) + (v && eng / v < 0.03 ? 2 : 0);
    },
    why: (c) => (c.d.verdict === "distribution" ? "O vídeo segura quem vê; o que falta é conversa. Responder um comentário puxa quem comentou e quem pensa igual." : "Um vídeo que responde uma pergunta real já nasce com conversa, e comentário é sinal forte para a plataforma."),
    beats: ["o comentário na tela (o recurso de responder da própria rede)", "a resposta em uma frase", "a prova (mostrar, não falar)", "uma pergunta para os comentários"],
    tips: [
      "Escolha um comentário com dúvida ou discordância: rende mais que elogio.",
      "Termine com uma pergunta de uma palavra (\"Sim ou não?\"): é fácil responder.",
      "Responda nas primeiras horas os comentários que chegarem.",
    ],
    hooks: (idea) => [`Me perguntaram se dá para ${idea}. Dá, e é assim.`, `Respondendo quem disse que não dá para ${idea}.`, `A dúvida que mais chega sobre ${idea}.`],
  },
  {
    id: "myth",
    name: "Mito ou verdade",
    fits: { hook: 1, script: 2, comprehension: 1 },
    bonus: (c) => (c.metrics.shares != null && c.metrics.views ? (c.metrics.shares / c.metrics.views < 0.004 ? 1 : 0) : 0),
    why: () => "Uma afirmação que o público acha que sabe cria curiosidade no primeiro segundo e vontade de mandar para alguém.",
    beats: ["a crença comum, na tela", "\"mito\" ou \"verdade\" só depois de 3 s", "a prova", "uma dica bônus"],
    tips: [
      "Escreva a crença como as pessoas falam, não como um especialista.",
      "Segure o veredito por 2 a 3 segundos: a espera é o gancho.",
      "Dê a prova em imagem: teste, antes e depois, comparação lado a lado.",
    ],
    hooks: (idea) => [`Mito ou verdade: dá para ${idea} sem gastar nada?`, `Todo mundo acha que ${idea} é difícil. Será?`, `O que você ouviu sobre ${idea} está errado.`],
  },
  {
    id: "carousel",
    name: "Carrossel",
    fits: { speech: 2, audio: 3, light: 1, comprehension: 1 },
    bonus: (c) => (c.platform === "instagram" || c.platform === "tiktok" ? 1 : 0),
    why: (c) =>
      c.d.causes.some((x) => x.factor === "audio" || x.factor === "speech")
        ? "Se o problema foi som ou fala, a mesma ideia em imagens e texto não depende de nenhum dos dois. Carrossel também é salvo para ver depois."
        : "A mesma ideia em 5 a 7 imagens: as pessoas salvam carrossel para rever, e salvar pesa muito.",
    beats: ["capa: a promessa em até 7 palavras", "1 ideia por imagem", "penúltima: o resumo", "última: \"salve para fazer depois\""],
    tips: [
      "A capa tem que funcionar sozinha, sem legenda.",
      "Letra grande: se não lê no celular com o braço esticado, está pequena.",
      "Monte no Carousel Studio do IMUNIXX, com as cores do seu perfil.",
    ],
    hooks: (idea) => [`${idea}: o guia em 6 imagens.`, `Salve para quando for ${idea}.`, `Tudo que eu queria saber antes de ${idea}.`],
  },
  {
    id: "series",
    name: "Série em partes",
    fits: { pace: 1, ending: 1, script: 1 },
    bonus: (c) => (c.duration > 60 ? 3 : 0),
    why: (c) => `Com ${Math.round(c.duration)} s, dividir em partes deixa cada vídeo leve e faz quem gostou ir atrás da parte 2 no seu perfil.`,
    beats: ["\"Parte 1\" na tela", "um único passo ou parte da história", "termine num gancho para a parte 2", "poste a parte 2 em até 24 h"],
    tips: [
      "Cada parte faz sentido sozinha: quem cai na parte 2 não pode ficar perdido.",
      "Fixe a parte 1 no perfil e cite a parte 2 nos comentários.",
      "Mesmo cenário e roupa em todas: o público reconhece a série.",
    ],
    hooks: (idea) => [`Parte 1: como ${idea}.`, `Vou te mostrar em 3 partes como ${idea}.`, `Começa hoje: ${idea}, do zero.`],
  },
];

/** The idea in a form that fits "como ___": the intention, else the title. */
export function ideaText(intention: string, title: string): string {
  const raw = (intention.trim() || title.trim().replace(/\.[a-z0-9]{2,4}$/i, "") || "fazer isso")
    .replace(/[.!?]+$/, "")
    // "Ensinar a fazer pão" → "fazer pão": the lines already say "como".
    .replace(/^(ensinar|mostrar|explicar|contar)( a| como| que| o| os| as)?\s+/i, "");
  return raw.charAt(0).toLocaleLowerCase("pt-BR") + raw.slice(1);
}

/** Up to `n` formats for the same idea, the best fit for this diagnosis first. */
export function otherFormats(input: { d: Diagnosis; duration: number; platform: Platform | null; metrics: PlatformMetrics; intention: string; title: string }, n = 3): FormatIdea[] {
  const avg = input.metrics.avgWatchSeconds;
  const c: Context = { d: input.d, duration: input.duration, platform: input.platform, metrics: input.metrics, avgPct: avg && input.duration > 0 ? (avg / input.duration) * 100 : null };
  const weight = (rank: number) => (rank === 0 ? 3 : rank === 1 ? 2 : 1);
  const scored = FORMATS.map((f, order) => {
    let score = f.bonus?.(c) ?? 0;
    input.d.causes.forEach((cause, rank) => {
      score += (f.fits[cause.factor] ?? 0) * weight(Math.min(rank, 2)) * (cause.confidence === "alta" ? 1.5 : cause.confidence === "média" ? 1 : 0.5);
    });
    return { f, score, order };
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  const idea = ideaText(input.intention, input.title);
  return scored.slice(0, n).map(({ f }) => ({ id: f.id, name: f.name, why: f.why(c), beats: f.beats, tips: f.tips, hooks: f.hooks(idea) }));
}
