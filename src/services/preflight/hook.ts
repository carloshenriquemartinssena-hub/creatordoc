import { formatDuration } from "@/lib/parse";
import { fold } from "../db/fold";
import { keywords, plural, sentences, speechSeconds, words, WORDS_PER_MINUTE } from "./text";
import type { AnalysisResult, Criterion, FindingDraft, PreflightInputs } from "./types";

/**
 * Hook & Retention Studio (plan §4.3). Reads the script as text: the opening,
 * whether it says what the title promises, and blocks that may drag. It never
 * predicts retention — only post-publication data can show that.
 */

/** The opening that is examined: about the first 15 seconds of speech. */
export const HOOK_SECONDS = 15;
export const HOOK_WORDS = Math.round((HOOK_SECONDS / 60) * WORDS_PER_MINUTE);

const GENERIC_OPENINGS = [
  "ola",
  "oi",
  "fala galera",
  "fala pessoal",
  "e ai",
  "eai",
  "bom dia",
  "boa tarde",
  "boa noite",
  "bem vindo",
  "bem vindos",
  "bem-vindo",
  "bem-vindos",
  "meu nome e",
  "no video de hoje",
  "no video de hj",
  "hoje eu vou",
  "antes de comecar",
  "antes da gente comecar",
];

const EARLY_CTA = ["se inscreve", "se inscreva", "inscreva-se", "deixa o like", "deixe o like", "deixe seu like", "ativa o sininho", "ative o sininho", "ative as notificacoes", "segue o perfil", "me segue"];

const at = (wordIndex: number) => formatDuration(Math.max(1, speechSeconds(wordIndex)));

function quote(text: string, max = 160): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t;
}

function startsWithAny(text: string, list: string[]): string | null {
  const f = fold(text).replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();
  return list.find((p) => f === p || f.startsWith(`${p} `)) ?? null;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export interface HookAlternative {
  name: string;
  how: string;
  frame: string;
  difference: string;
}

/** Ways to open, to adapt by hand. Concrete rewrites come from an AI the person connects. */
export const HOOK_ALTERNATIVES: HookAlternative[] = [
  {
    name: "Comece pelo resultado",
    how: "Mostre ou diga o resultado final nos primeiros segundos e só depois explique o caminho.",
    frame: "“Isto aqui é [o resultado]. E dá para fazer em [tempo/condição].”",
    difference: "Troca a apresentação pela prova: quem chega vê logo o que vai ganhar.",
  },
  {
    name: "Comece pela dúvida do público",
    how: "Abra com a pergunta que o seu público faria sobre o assunto, nas palavras dele.",
    frame: "“Por que [o problema] sempre acontece quando [situação]?”",
    difference: "Cria curiosidade a partir de algo que a pessoa já sente, em vez de anunciar o tema.",
  },
  {
    name: "Comece pelo erro comum",
    how: "Aponte um erro frequente e prometa a correção.",
    frame: "“Quase todo mundo faz [x] assim, e é por isso que [consequência].”",
    difference: "Dá um motivo concreto para continuar: descobrir se a pessoa também erra.",
  },
];

export function runHook(i: PreflightInputs): AnalysisResult & { opening: string } {
  const criteria: Criterion[] = [];
  const findings: FindingDraft[] = [];
  const limitations = ["Não prevê retenção real: só os dados depois de publicar mostram onde as pessoas saem."];
  const script = i.script.trim();
  const ids = [
    ["hook.opening", "Abertura vai direto ao ponto"],
    ["hook.cta", "Sem pedido de inscrição ou curtida antes do conteúdo"],
    ["hook.topic", "O assunto do título aparece nos primeiros 15 segundos"],
    ["hook.first_sentence", "Primeira frase curta o bastante para ouvir de uma vez"],
    ["hook.promise", "O roteiro entrega o que o título promete"],
    ["structure.blocks", "Sem trechos longos sem pausa"],
    ["structure.repeats", "Sem frases repetidas"],
  ] as const;
  if (!script) {
    for (const [rule, label] of ids) {
      criteria.push({ rule, analysis: "hook", label, status: "not_evaluated", reason: "Sem roteiro." });
    }
    limitations.unshift("Sem roteiro: escreva ou cole o roteiro (ou a transcrição) no conteúdo para analisar o gancho.");
    return { findings, criteria, limitations, opening: "" };
  }

  const all = words(script);
  const opening = script.split(/\s+/).slice(0, HOOK_WORDS).join(" ");
  const first = sentences(script)[0] ?? "";
  const status = new Map<string, Criterion["status"]>();
  const add = (f: FindingDraft) => {
    findings.push(f);
    status.set(f.rule, "finding");
  };

  const generic = startsWithAny(script, GENERIC_OPENINGS);
  if (generic) {
    add({
      analysis: "hook",
      rule: "hook.opening",
      kind: "opportunity",
      field: "script",
      title: "A abertura começa com saudação ou apresentação",
      evidence: `Começa com: “${quote(first, 120)}”.`,
      why: "Os primeiros segundos decidem se a pessoa continua. Saudação e apresentação adiam o motivo para ficar.",
      action: "Leve o cumprimento para depois do gancho, ou corte. Veja as alternativas de abertura abaixo.",
    });
  }

  const foldedOpening = fold(opening);
  const cta = EARLY_CTA.find((c) => foldedOpening.includes(c));
  if (cta) {
    add({
      analysis: "hook",
      rule: "hook.cta",
      kind: "opportunity",
      field: "script",
      title: "Pede inscrição ou curtida antes de entregar algo",
      evidence: `Nos primeiros ${HOOK_SECONDS} segundos: “…${cta}…”.`,
      why: "Pedir antes de mostrar valor gasta a atenção de quem ainda está decidindo se fica.",
      action: "Mova o pedido para depois de um primeiro resultado ou para o fim.",
    });
  }

  const titleWords = [...new Set(keywords(i.title))];
  if (titleWords.length === 0) {
    status.set("hook.topic", "not_evaluated");
    status.set("hook.promise", "not_evaluated");
  } else {
    const stems = titleWords.map((w) => w.slice(0, Math.max(4, w.length - 2)));
    const firstHit = all.findIndex((w) => stems.some((s) => w.startsWith(s)));
    if (firstHit < 0 || firstHit > HOOK_WORDS) {
      add({
        analysis: "hook",
        rule: "hook.topic",
        kind: "opportunity",
        field: "script",
        title: "O assunto do título demora a aparecer",
        evidence:
          firstHit < 0
            ? `Nenhuma das palavras do título (${titleWords.slice(0, 5).join(", ")}) aparece no roteiro.`
            : `A primeira palavra do título aparece por volta de ${at(firstHit)} (palavra ${firstHit + 1}).`,
        why: "Quem clicou pelo título espera confirmação logo de que está no vídeo certo.",
        action: "Mencione o assunto do título já na primeira ou segunda frase.",
      });
    }
    const rest = all.slice(HOOK_WORDS);
    const delivered = stems.filter((s) => rest.some((w) => w.startsWith(s)));
    if (rest.length >= 60 && stems.length >= 2 && delivered.length / stems.length < 0.34) {
      add({
        analysis: "hook",
        rule: "hook.promise",
        kind: "opportunity",
        field: "script",
        title: "O desenvolvimento quase não fala do que o título promete",
        evidence: `Depois da abertura, só ${delivered.length} de ${stems.length} palavras-chave do título aparecem (${titleWords.join(", ")}).`,
        why: "Quando o título promete uma coisa e o vídeo fala de outra, quem assiste se sente enganado.",
        action: "Confira se o título descreve o que o vídeo entrega, ou ajuste o roteiro.",
      });
    }
  }

  const firstWords = words(first).length;
  if (firstWords > 25) {
    add({
      analysis: "hook",
      rule: "hook.first_sentence",
      kind: "opportunity",
      field: "script",
      title: "Primeira frase longa",
      evidence: `${plural(firstWords, "palavra", "palavras")}: “${quote(first)}”.`,
      why: "Frases longas no começo são difíceis de acompanhar falando e ouvindo.",
      action: "Divida em duas frases e deixe a primeira com a ideia mais forte.",
    });
  }

  // Blocks: paragraphs that run for more than about a minute without a break.
  let wordIndex = 0;
  const long: string[] = [];
  for (const para of script.split(/\n\s*\n|\n/)) {
    const n = words(para).length;
    if (n > WORDS_PER_MINUTE) long.push(`por volta de ${at(wordIndex)}: “${quote(para, 80)}” (${plural(n, "palavra", "palavras")})`);
    wordIndex += n;
  }
  if (long.length) {
    add({
      analysis: "hook",
      rule: "structure.blocks",
      kind: "opportunity",
      field: "script",
      title: long.length === 1 ? "Um trecho longo sem pausa" : `${long.length} trechos longos sem pausa`,
      evidence: long.slice(0, 3).join("\n"),
      why: "Mais de um minuto seguido no mesmo ritmo é onde a atenção costuma cair. Uma troca de cena, exemplo ou pergunta ajuda.",
      action: "Quebre o trecho com um exemplo, uma imagem de apoio ou uma pergunta.",
    });
  }

  // Repeats: sentences that say nearly the same thing.
  const list = sentences(script)
    .map((s, idx) => ({ s, idx, k: new Set(keywords(s)) }))
    .filter((x) => x.k.size >= 5);
  const repeats: string[] = [];
  for (let a = 0; a < list.length && repeats.length < 3; a++) {
    for (let b = a + 1; b < list.length; b++) {
      if (jaccard(list[a]!.k, list[b]!.k) >= 0.7) {
        repeats.push(`“${quote(list[a]!.s, 70)}” e “${quote(list[b]!.s, 70)}”`);
        break;
      }
    }
  }
  if (repeats.length) {
    add({
      analysis: "hook",
      rule: "structure.repeats",
      kind: "subjective",
      field: "script",
      title: "Frases muito parecidas",
      evidence: repeats.join("\n"),
      why: "Repetir pode reforçar uma ideia, mas sem querer deixa o vídeo mais lento.",
      action: "Se não for para reforçar, fique com a versão mais clara.",
    });
  }

  for (const [rule, label] of ids) {
    criteria.push({ rule, analysis: "hook", label, status: status.get(rule) ?? "pass" });
  }
  const spoken = speechSeconds(all.length);
  limitations.push(`Tempo estimado de fala: ${formatDuration(Math.max(1, spoken))} (150 palavras por minuto).`);
  return { findings, criteria, limitations, opening };
}
