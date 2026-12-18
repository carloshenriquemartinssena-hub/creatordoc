import { formatDuration } from "@/lib/parse";
import type { Platform } from "../repos/content";
import {
  charCount,
  containsTerm,
  hashtags,
  keywords,
  plural,
  quoteAround,
  speechSeconds,
  utf8Bytes,
  words,
} from "./text";
import type { AnalysisResult, Criterion, FindingDraft, PreflightInputs } from "./types";

/**
 * Publication Quality Lab (plan §4.2). Every rule is a pure function of the
 * inputs, with a stable id, a plain label and, for platform limits, where the
 * number comes from. Limits marked "objective" are ones the platform enforces or
 * documents; numbers the sources disagree on are only "opportunity".
 * Documented in docs/PREFLIGHT-METHODOLOGY.md (keep both in step).
 */

export const LIMITS = {
  youtube: {
    titleMax: 100,
    /** Roughly what fits before titles are cut in search and on phones. */
    titleVisible: 70,
    descriptionMaxBytes: 5000,
    hashtagsIgnoredAbove: 60,
    shortMaxSeconds: 180,
  },
  instagram: {
    captionMax: 2200,
    captionVisible: 125,
    hashtagsMax: 5,
  },
  tiktok: {
    captionMax: 4000,
    captionCommon: 2200,
  },
} as const;

export const REFERENCES = {
  ytTitle: "Central de Ajuda do YouTube: o título aceita até 100 caracteres e não aceita < nem >.",
  ytDescription: "Central de Ajuda do YouTube: a descrição aceita até 5.000 bytes (acentos e emojis ocupam mais de 1 byte).",
  ytHashtags: "Central de Ajuda do YouTube: com mais de 60 hashtags, o YouTube ignora todas as hashtags do vídeo.",
  ytShorts: "YouTube: Shorts podem ter até 3 minutos desde outubro de 2024.",
  igCaption: "Instagram: legendas aceitam até 2.200 caracteres.",
  igHashtags: "Instagram: limite de 5 hashtags por post ou Reel, anunciado em dezembro de 2025.",
  ttCaption:
    "TikTok: as fontes divergem entre 2.200 e 4.000 caracteres para legenda de vídeo; o IMUNIXX trata 4.000 como limite e 2.200 como alerta.",
  speech: "Estimativa do IMUNIXX: 150 palavras por minuto, ritmo de fala natural em português.",
} as const;

/** The first `max` characters, ending on a whole word when one is near. */
export function cutAtWord(text: string, max: number): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  const head = chars.slice(0, max).join("");
  const next = chars[max]!;
  const space = head.search(/\s\S*$/);
  const whole = /\s/.test(next) || space < max / 2 ? head : head.slice(0, space);
  let out = whole.replace(/[\s:;,.\-–—|/]+$/u, "");
  // A cut that ends on "de", "e", "para"… reads as broken; drop those words.
  for (;;) {
    const m = /\s(\S+)$/u.exec(out);
    if (!m || !DANGLING.has(m[1]!.toLocaleLowerCase("pt-BR"))) break;
    out = out.slice(0, m.index).replace(/[\s:;,.\-–—|/]+$/u, "");
  }
  return out;
}

const DANGLING = new Set(
  "a o as os e de da do das dos em na no nas nos para pra com sem por que ou um uma ao à the and of to for with in on or".split(" "),
);

interface Rule {
  id: string;
  label: string;
  platforms?: Platform[];
  /** null = passed; a string = not evaluated, with the reason. */
  check(i: PreflightInputs): FindingDraft | string | null;
}

const draft = (rule: string, d: Omit<FindingDraft, "analysis" | "rule">): FindingDraft => ({ analysis: "quality", rule, ...d });

/** Caption-first platforms: the text people read is the description. */
const captionPlatform = (p: Platform) => p === "instagram" || p === "tiktok";

const RULES: Rule[] = [
  {
    id: "yt.title.max",
    label: "Título dentro do limite do YouTube (100 caracteres)",
    platforms: ["youtube"],
    check(i) {
      const n = charCount(i.title);
      if (n <= LIMITS.youtube.titleMax) return null;
      const cut = cutAtWord(i.title, LIMITS.youtube.titleMax);
      return draft("yt.title.max", {
        kind: "objective",
        field: "title",
        title: "Título acima do limite do YouTube",
        evidence: `O título tem ${n} caracteres; o limite é ${LIMITS.youtube.titleMax}.`,
        why: "O YouTube não aceita salvar um título maior que isso.",
        action: `Encurte em pelo menos ${n - LIMITS.youtube.titleMax} caracteres.`,
        reference: REFERENCES.ytTitle,
        suggestion: cut,
      });
    },
  },
  {
    id: "yt.title.angle",
    label: "Título sem os caracteres < e >",
    platforms: ["youtube"],
    check(i) {
      if (!/[<>]/.test(i.title)) return null;
      return draft("yt.title.angle", {
        kind: "objective",
        field: "title",
        title: "O título usa < ou >",
        evidence: `Encontrado em: “${i.title}”.`,
        why: "O YouTube recusa esses dois caracteres no título.",
        action: "Troque por outro sinal, como « » ou um travessão.",
        reference: REFERENCES.ytTitle,
        suggestion: i.title.replace(/</g, "«").replace(/>/g, "»"),
      });
    },
  },
  {
    id: "yt.title.visible",
    label: "Começo do título legível antes do corte (cerca de 70 caracteres)",
    platforms: ["youtube"],
    check(i) {
      const n = charCount(i.title);
      if (n <= LIMITS.youtube.titleVisible || n > LIMITS.youtube.titleMax) return null;
      const seen = [...i.title].slice(0, LIMITS.youtube.titleVisible).join("");
      return draft("yt.title.visible", {
        kind: "opportunity",
        field: "title",
        title: "O fim do título pode ser cortado",
        evidence: `${n} caracteres. Em buscas e no celular, costuma aparecer só algo como: “${seen.trimEnd()}…”.`,
        why: "Se a parte que explica o vídeo estiver no fim, quem vê a lista pode não ler.",
        action: "Confira se as palavras mais importantes estão no começo.",
      });
    },
  },
  {
    id: "title.short",
    label: "Título que diz do que se trata",
    platforms: ["youtube"],
    check(i) {
      if (keywords(i.title).length >= 2 || charCount(i.title) >= 20) return null;
      return draft("title.short", {
        kind: "subjective",
        field: "title",
        title: "Título muito curto",
        evidence: `“${i.title}” tem ${plural(charCount(i.title), "caractere", "caracteres")}.`,
        why: "Títulos de uma ou duas palavras podem não dizer a quem vê a lista do que se trata o vídeo.",
        action: "Se fizer sentido para o seu estilo, acrescente o assunto ou a promessa.",
      });
    },
  },
  {
    id: "title.caps",
    label: "Título sem excesso de maiúsculas",
    check(i) {
      const letters = i.title.match(/\p{L}/gu) ?? [];
      if (letters.length < 10) return null;
      const upper = letters.filter((c) => c !== c.toLowerCase()).length;
      if (upper / letters.length < 0.7) return null;
      return draft("title.caps", {
        kind: "subjective",
        field: "title",
        title: "Título quase todo em maiúsculas",
        evidence: `${Math.round((upper / letters.length) * 100)}% das letras estão em maiúsculas.`,
        why: "Texto todo em maiúsculas é mais lento de ler e pode soar como grito. Alguns criadores usam de propósito.",
        action: "Considere maiúsculas só na palavra que você quer destacar.",
      });
    },
  },
  {
    id: "yt.description.bytes",
    label: "Descrição dentro do limite do YouTube (5.000 bytes)",
    platforms: ["youtube"],
    check(i) {
      const b = utf8Bytes(i.description);
      if (b <= LIMITS.youtube.descriptionMaxBytes) return null;
      return draft("yt.description.bytes", {
        kind: "objective",
        field: "description",
        title: "Descrição acima do limite do YouTube",
        evidence: `${b.toLocaleString("pt-BR")} bytes (${charCount(i.description).toLocaleString("pt-BR")} caracteres); o limite é 5.000 bytes.`,
        why: "O YouTube não salva uma descrição maior. Acentos e emojis ocupam mais de um byte.",
        action: "Corte trechos ou mova links e créditos para um comentário fixado.",
        reference: REFERENCES.ytDescription,
      });
    },
  },
  {
    id: "description.empty",
    label: "Descrição ou legenda preenchida",
    check(i) {
      if (i.description.trim()) return null;
      const caption = captionPlatform(i.platform);
      return draft("description.empty", {
        kind: "opportunity",
        field: "description",
        title: caption ? "Legenda vazia" : "Descrição vazia",
        evidence: caption ? "A legenda deste conteúdo está em branco." : "A descrição deste conteúdo está em branco.",
        why: caption
          ? "No Instagram e no TikTok a legenda é o texto que acompanha o vídeo: contexto, chamada e hashtags."
          : "A descrição dá contexto a quem chegou pelo vídeo e ajuda a encontrá-lo pela busca.",
        action: caption ? "Escreva uma legenda curta, com a ideia principal no começo." : "Escreva duas ou três frases sobre o vídeo.",
      });
    },
  },
  {
    id: "yt.hashtags.max",
    label: "Até 60 hashtags no vídeo",
    platforms: ["youtube"],
    check(i) {
      const n = hashtags(`${i.title}\n${i.description}`).length;
      if (n <= LIMITS.youtube.hashtagsIgnoredAbove) return null;
      return draft("yt.hashtags.max", {
        kind: "objective",
        field: "description",
        title: "Hashtags demais para o YouTube",
        evidence: `${n} hashtags no título e na descrição.`,
        why: "Acima de 60, o YouTube ignora todas as hashtags do vídeo.",
        action: "Fique com as poucas que descrevem o vídeo de verdade.",
        reference: REFERENCES.ytHashtags,
      });
    },
  },
  {
    id: "ig.caption.max",
    label: "Legenda dentro do limite do Instagram (2.200 caracteres)",
    platforms: ["instagram"],
    check(i) {
      const n = charCount(i.description);
      if (n <= LIMITS.instagram.captionMax) return null;
      return draft("ig.caption.max", {
        kind: "objective",
        field: "description",
        title: "Legenda acima do limite do Instagram",
        evidence: `${n.toLocaleString("pt-BR")} caracteres; o limite é 2.200.`,
        why: "O Instagram não publica uma legenda maior que isso.",
        action: `Corte pelo menos ${(n - LIMITS.instagram.captionMax).toLocaleString("pt-BR")} caracteres.`,
        reference: REFERENCES.igCaption,
      });
    },
  },
  {
    id: "ig.hashtags.max",
    label: "Até 5 hashtags no Instagram",
    platforms: ["instagram"],
    check(i) {
      const tags = hashtags(i.description);
      if (tags.length <= LIMITS.instagram.hashtagsMax) return null;
      const extra = tags.slice(LIMITS.instagram.hashtagsMax);
      let kept = i.description;
      for (const t of extra) kept = kept.replace(new RegExp(`\\s*${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "u"), "");
      return draft("ig.hashtags.max", {
        kind: "objective",
        field: "description",
        title: "Mais de 5 hashtags",
        evidence: `${tags.length} hashtags: ${tags.join(" ")}.`,
        why: "O Instagram passou a aceitar no máximo 5 hashtags por post ou Reel.",
        action: "Escolha as 5 que melhor descrevem o conteúdo.",
        reference: REFERENCES.igHashtags,
        suggestion: kept.trim(),
      });
    },
  },
  {
    id: "ig.caption.visible",
    label: "Ideia principal da legenda antes do “mais” (cerca de 125 caracteres)",
    platforms: ["instagram"],
    check(i) {
      const firstLine = i.description.trim().split(/\n/)[0] ?? "";
      if (charCount(firstLine) <= LIMITS.instagram.captionVisible) return null;
      const seen = [...firstLine].slice(0, LIMITS.instagram.captionVisible).join("");
      return draft("ig.caption.visible", {
        kind: "opportunity",
        field: "description",
        title: "A primeira frase passa do que aparece antes do “mais”",
        evidence: `Antes de tocar em “mais”, aparece algo como: “${seen.trimEnd()}…”.`,
        why: "Quem rola o feed decide pelo começo da legenda.",
        action: "Leve a ideia principal para o começo ou quebre a linha antes.",
      });
    },
  },
  {
    id: "tt.caption.max",
    label: "Legenda dentro do limite do TikTok",
    platforms: ["tiktok"],
    check(i) {
      const n = charCount(i.description);
      if (n <= LIMITS.tiktok.captionCommon) return null;
      const over = n > LIMITS.tiktok.captionMax;
      return draft("tt.caption.max", {
        kind: over ? "objective" : "opportunity",
        field: "description",
        title: over ? "Legenda acima do limite do TikTok" : "Legenda longa para o TikTok",
        evidence: `${n.toLocaleString("pt-BR")} caracteres.`,
        why: over
          ? "O TikTok não aceita legendas acima de 4.000 caracteres."
          : "Em alguns casos o TikTok limita a legenda de vídeo a 2.200 caracteres.",
        action: over ? "Corte a legenda." : "Se o app recusar, corte para menos de 2.200.",
        reference: REFERENCES.ttCaption,
      });
    },
  },
  {
    id: "yt.short.duration",
    label: "Short com até 3 minutos",
    platforms: ["youtube"],
    check(i) {
      if (i.format !== "short") return null;
      if (i.durationSeconds == null) return "A duração não foi informada.";
      if (i.durationSeconds <= LIMITS.youtube.shortMaxSeconds) return null;
      return draft("yt.short.duration", {
        kind: "objective",
        field: "duration",
        title: "Longo demais para um Short",
        evidence: `Duração informada: ${formatDuration(i.durationSeconds)}. Shorts vão até 3:00.`,
        why: "Acima de 3 minutos o vídeo é tratado como vídeo comum, não como Short.",
        action: "Corte para até 3 minutos ou publique como vídeo.",
        reference: REFERENCES.ytShorts,
      });
    },
  },
  {
    id: "script.duration",
    label: "Roteiro compatível com a duração",
    check(i) {
      if (!i.script.trim()) return "Sem roteiro para comparar.";
      if (i.durationSeconds == null) return "A duração não foi informada.";
      const n = words(i.script).length;
      const spoken = speechSeconds(n);
      if (spoken > i.durationSeconds * 1.25) {
        return draft("script.duration", {
          kind: "opportunity",
          field: "script",
          title: "O roteiro parece longo para a duração",
          evidence: `${plural(n, "palavra", "palavras")} levam cerca de ${formatDuration(spoken)} para falar; a duração prevista é ${formatDuration(i.durationSeconds)}.`,
          why: "Para caber, a fala fica corrida ou o vídeo passa do tempo planejado.",
          action: "Corte trechos ou ajuste a duração prevista.",
          reference: REFERENCES.speech,
        });
      }
      if (spoken < i.durationSeconds * 0.4 && i.durationSeconds >= 60) {
        return draft("script.duration", {
          kind: "subjective",
          field: "script",
          title: "O roteiro cobre pouco da duração",
          evidence: `A fala estimada é de ${formatDuration(spoken)} para ${formatDuration(i.durationSeconds)} de vídeo.`,
          why: "Pode ser intencional (cenas sem fala, demonstração). Se não for, há trechos sem plano.",
          action: "Confira se as partes sem fala estão previstas no roteiro.",
          reference: REFERENCES.speech,
        });
      }
      return null;
    },
  },
  {
    id: "profile.avoid",
    label: "Sem os temas que você marcou para evitar",
    check(i) {
      if (i.profile.avoidTopics.length === 0) return "Nenhum tema a evitar no seu perfil.";
      const texts: [string, string][] = [
        ["título", i.title],
        ["descrição", i.description],
        ["roteiro", i.script],
      ];
      const hits: string[] = [];
      for (const topic of i.profile.avoidTopics) {
        for (const [where, text] of texts) {
          if (containsTerm(text, topic)) {
            hits.push(`“${topic}” no ${where}: ${quoteAround(text, topic) ?? ""}`);
            break;
          }
        }
      }
      if (hits.length === 0) return null;
      return draft("profile.avoid", {
        kind: "objective",
        field: "",
        title: "Menciona um tema que você marcou para evitar",
        evidence: hits.join("\n"),
        why: "Você registrou no seu perfil que prefere não tratar desses temas.",
        action: "Confira se a menção é intencional. Se não for, reescreva o trecho.",
        reference: "Perfil do criador → Temas a evitar.",
      });
    },
  },
  {
    id: "profile.niche",
    label: "Assunto do nicho presente no título ou na descrição",
    check(i) {
      const niche = keywords(i.profile.mainNiche);
      if (niche.length === 0) return "O nicho principal não está preenchido no perfil.";
      const text = `${i.title} ${i.description}`;
      const all = [i.profile.mainNiche, ...i.profile.secondaryNiches].flatMap((n) => keywords(n));
      if (all.some((w) => keywords(text).some((t) => t.startsWith(w.slice(0, Math.max(4, w.length - 2)))))) return null;
      return draft("profile.niche", {
        kind: "subjective",
        field: "title",
        title: "O nicho não aparece no título nem na descrição",
        evidence: `Nicho do perfil: “${i.profile.mainNiche}”. Nenhuma das palavras dele aparece no título ou na descrição.`,
        why: "Quem não conhece o canal entende mais rápido do que se trata quando o assunto está escrito. Pode não se aplicar a este conteúdo.",
        action: "Se fizer sentido, mencione o assunto com as palavras que o seu público usaria.",
      });
    },
  },
];

/** Every criterion this platform is evaluated against, for the transparency list. */
export function qualityRules(platform: Platform): { id: string; label: string }[] {
  return RULES.filter((r) => !r.platforms || r.platforms.includes(platform)).map(({ id, label }) => ({ id, label }));
}

export function runQuality(i: PreflightInputs): AnalysisResult {
  const findings: FindingDraft[] = [];
  const criteria: Criterion[] = [];
  for (const rule of RULES) {
    if (rule.platforms && !rule.platforms.includes(i.platform)) continue;
    const r = rule.check(i);
    if (r === null) criteria.push({ rule: rule.id, analysis: "quality", label: rule.label, status: "pass" });
    else if (typeof r === "string") {
      criteria.push({ rule: rule.id, analysis: "quality", label: rule.label, status: "not_evaluated", reason: r });
    } else {
      findings.push(r);
      criteria.push({ rule: rule.id, analysis: "quality", label: rule.label, status: "finding" });
    }
  }
  const limitations: string[] = [];
  if (!i.description.trim()) limitations.push(captionPlatform(i.platform) ? "Sem legenda." : "Sem descrição.");
  if (i.durationSeconds == null) limitations.push("Duração não informada: limites de tempo não foram verificados.");
  limitations.push("O arquivo de vídeo não é analisado: formato, tamanho e proporção do vídeo ficam para conferir na plataforma.");
  return { findings, criteria, limitations };
}
