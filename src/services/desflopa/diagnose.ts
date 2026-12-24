import { findDrops, retentionAt, type Drop, type RetentionPoint } from "./curve";
import { clock, readAudio, readFrames, round, secs, type AudioReading, type FrameReading, type Measurements } from "./measure";

/**
 * Desflopa: from measurements, the retention curve and the platform numbers
 * to a ranked list of probable causes (Autópsia) and what to do (Vacina).
 *
 * The rules of credibility (product doc §7) are enforced here:
 * - every cause carries its evidence (time, number) and a confidence;
 * - causes are "prováveis", never certain, ranked by the strength of evidence;
 * - what could not be evaluated is listed, so a partial diagnosis says so;
 * - a healthy video gets no invented problem: it is sent to distribution.
 */

export type Confidence = "alta" | "média" | "baixa";

export type Factor =
  | "hook"
  | "light"
  | "pace"
  | "visual"
  | "audio"
  | "speech"
  | "ending"
  | "script"
  | "comprehension"
  | "cta"
  | "aesthetic"
  | "scene"
  | "angle";

export const FACTOR_LABEL: Record<Factor, string> = {
  hook: "Gancho (primeiros 3 s)",
  light: "Iluminação",
  pace: "Energia e ritmo",
  visual: "Recursos visuais e sonoros",
  audio: "Áudio",
  speech: "Fala",
  ending: "Final e replay",
  script: "Roteiro",
  comprehension: "Compreensão",
  cta: "Call to action",
  aesthetic: "Estético demais",
  scene: "Cenário",
  angle: "Ângulo de câmera",
};

export interface Cause {
  id: string;
  factor: Factor;
  title: string;
  confidence: Confidence;
  evidence: string[];
  why: string;
  fix: string;
  at: { from: number; to: number } | null;
  source: "objective" | "ai";
  /** For ranking only. */
  score: number;
}

/** Numbers the creator reads from the platform. All optional. */
export interface PlatformMetrics {
  views?: number;
  avgWatchSeconds?: number;
  completionPct?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  /** Share of views by source, 0–100. */
  sources?: { fyp?: number; profile?: number; following?: number; search?: number };
}

/** The creator's own video that worked: the personal ruler (product doc §5). */
export interface HitVideo {
  name: string;
  measurements: Measurements | null;
  metrics: PlatformMetrics;
  retention: RetentionPoint[];
}

export interface AiReading {
  provider: string;
  model: string;
  at: number;
  causes: { factor: Factor; title: string; from: number | null; to: number | null; evidence: string; confidence: Confidence; fix: string }[];
  script: string;
  captionLine: string;
}

export interface AutopsyInput {
  measurements: Measurements | null;
  retention: RetentionPoint[];
  metrics: PlatformMetrics;
  script: string;
  hit: HitVideo | null;
  ai: AiReading | null;
}

export interface Comparison {
  label: string;
  mine: string;
  hit: string;
}

export type Verdict = "video" | "distribution" | "incomplete";

export interface Diagnosis {
  verdict: Verdict;
  causes: Cause[];
  drops: Drop[];
  /** Points lost in the first 3 seconds, when the curve covers them. */
  hookLoss: number | null;
  notEvaluated: string[];
  comparison: Comparison[];
  /** Notes about distribution that hold whatever the verdict. */
  distributionNotes: string[];
  frames: FrameReading | null;
  audio: AudioReading | null;
  /** What the platform's numbers say, each with a tone. */
  numbers: NumberReading[];
  /** No curve and no average watch time: video or distribution cannot be told apart. */
  partial: boolean;
}

export interface NumberReading {
  label: string;
  value: string;
  detail: string;
  tone: "good" | "neutral" | "bad";
}

// ─── Thresholds (docs/DESFLOPA-METODOLOGIA.md) ──────────────────────────────

/** First cut later than this, with little movement, is a slow opening. */
export const SLOW_FIRST_CUT = 2.5;
export const HOOK_MOTION = 0.03;
/** Mean shot longer than this (videos up to 3 min) is a slow pace. */
export const SLOW_SHOT = 6;
/** Integrated loudness range that reads well on phones (platforms aim near −14 LUFS). */
export const QUIET_LUFS = -20;
export const LOUD_LUFS = -8;
/** A healthy start: no more than this many points lost in the first 3 s. */
export const HEALTHY_HOOK_LOSS = 35;
/** After the start, no single drop bigger than this. */
export const HEALTHY_DROP = 15;
/** Words per minute outside this range are worth a look. */
/** Average watch time as a share of the video: [good, weak] for short videos (≤ 3 min) and longer ones. */
export const AVG_WATCH: { short: [number, number]; long: [number, number] } = { short: [55, 35], long: [40, 20] };
/** Viewers who reached the end, % : good and weak. */
export const COMPLETION = { good: 30, weak: 12 };
/** Likes + comments + shares + saves per view, %: good and weak. */
export const ENGAGEMENT = { good: 6, weak: 3 };
/** Shares + saves per 1,000 views that count as strong. */
export const SHARES_SAVES_GOOD = 8;
export const SLOW_WPM = 110;
export const FAST_WPM = 200;

const CONF_WEIGHT: Record<Confidence, number> = { alta: 3, média: 2, baixa: 1 };
const pct = (n: number) => `${round(n, 0).toLocaleString("pt-BR")}%`;
/** Small shares keep one decimal: 8,4% says more than 8%. */
const pct1 = (n: number) => `${round(n, n < 10 ? 1 : 0).toLocaleString("pt-BR")}%`;
/**
 * Whether a drop can be the audience reacting to a problem: it happens during
 * the problem or up to REACTION seconds after it, never before it starts.
 */
export const REACTION = 1.5;
const answers = (problem: { from: number; to: number }, drop: { from: number; to: number }) =>
  drop.from <= problem.to + REACTION && drop.to >= problem.from + 0.25;

/** A stricter or looser confidence, never above "alta". */
function lift(c: Confidence): Confidence {
  return c === "baixa" ? "média" : "alta";
}

export function wordsPerMinute(script: string, duration: number): number | null {
  const words = script.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  if (words < 20 || duration <= 0) return null;
  return Math.round((words / duration) * 60);
}

export function diagnose(input: AutopsyInput): Diagnosis {
  const m = input.measurements;
  const points = input.retention;
  const drops = findDrops(points);
  const at3 = retentionAt(points, Math.min(3, points[points.length - 1]?.t ?? 0));
  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const hookLoss = firstPt && lastPt && points.length >= 2 && lastPt.t >= 2 && at3 !== null ? round(firstPt.pct - at3, 1) : null;
  const notEvaluated: string[] = [];
  const distributionNotes: string[] = [];
  const causes: Cause[] = [];

  if (!m) {
    return { verdict: "incomplete", causes: [], drops, hookLoss, notEvaluated: ["O vídeo: escolha o vídeo para a Autópsia começar."], comparison: [], distributionNotes, frames: null, audio: null, numbers: [], partial: true };
  }

  const f = readFrames(m);
  /** False when the picture did not open on the device: only the sound and the numbers are read. */
  const img = m.frames.length > 0;
  const a = m.audio ? readAudio(m.audio, m.duration) : null;
  const hitF = input.hit?.measurements?.frames.length ? readFrames(input.hit.measurements) : null;
  const hitA = input.hit?.measurements?.audio ? readAudio(input.hit.measurements.audio, input.hit.measurements.duration) : null;
  const hitRet = input.hit?.retention ?? [];
  const hitAt3 = hitRet.length >= 2 ? retentionAt(hitRet, 3) : null;
  const D = m.duration;
  const short = D <= 180;

  const add = (c: Omit<Cause, "score" | "source"> & { severity: number }) => {
    const { severity, ...rest } = c;
    causes.push({ ...rest, source: "objective", score: severity * CONF_WEIGHT[c.confidence] });
  };
  /** The curve's say on a stretch: raises when people left there, lowers when they stayed. */
  const curveSays = (range: { from: number; to: number }, base: Confidence): { confidence: Confidence; evidence: string[] } => {
    if (points.length < 2) return { confidence: base, evidence: [] };
    const hit = drops.find((d) => answers(range, d));
    if (hit) return { confidence: "alta", evidence: [`${pct(hit.loss)} do público sai entre ${clock(hit.from)} e ${clock(hit.to)}.`] };
    const a0 = retentionAt(points, range.from);
    const a1 = retentionAt(points, Math.min(range.to, lastPt?.t ?? 0));
    if (a0 !== null && a1 !== null && a0 - a1 < 4 && range.to - range.from >= 2) {
      return { confidence: "baixa", evidence: [`A curva quase não cai nesse trecho (${pct(a0)} → ${pct(a1)}).`] };
    }
    return { confidence: base, evidence: [] };
  };

  // ── Gancho ───────────────────────────────────────────────────────────────
  const hookCurve = (range: { from: number; to: number }): { confidence: Confidence; evidence: string[] } => {
    if (hookLoss === null) return { confidence: "média", evidence: [] };
    const ev = [`${pct(hookLoss)} do público sai até ${clock(3)}.`];
    const drop = drops.find((d) => answers(range, d));
    if (drop) return { confidence: "alta", evidence: [`${pct(drop.loss)} do público sai entre ${clock(drop.from)} e ${clock(drop.to)}.`, ...(hookLoss >= 10 ? ev : [])] };
    if (hookLoss >= 30) return { confidence: "alta", evidence: ev };
    if (hookLoss >= 20) return { confidence: "média", evidence: ev };
    return { confidence: "baixa", evidence: ev };
  };
  if (img && f.firstCut > SLOW_FIRST_CUT && f.hookMotion < HOOK_MOTION) {
    const still = { from: 0, to: Math.min(f.firstCut, D) };
    const c = hookCurve(still);
    const ev = [`De 0:00 a ${clock(f.firstCut)} são ${secs(round(f.firstCut, 1))} sem corte e quase nada muda na imagem.`, ...c.evidence];
    if (hitF?.cuts.length) ev.push(`No seu vídeo que deu certo, o primeiro corte vem em ${secs(round(hitF.firstCut, 1))}.`);
    add({
      id: "hook.slow",
      factor: "hook",
      title: "Gancho lento",
      confidence: hitF && hitF.firstCut < f.firstCut / 2 ? lift(c.confidence) : c.confidence,
      evidence: ev,
      why: "Nos primeiros segundos a pessoa decide se fica. Sem nada mudando na tela, o dedo passa para o próximo vídeo.",
      fix: "Regrave a abertura com a frase de impacto primeiro e uma mudança na imagem (corte, zoom ou texto) antes de 1,5 s.",
      at: still,
      severity: 1,
    });
  }
  if (a && a.startSilence >= 0.8) {
    const c = hookCurve({ from: 0, to: a.startSilence });
    add({
      id: "hook.silent",
      factor: "hook",
      title: "Começa em silêncio",
      confidence: c.confidence,
      evidence: [`Os primeiros ${secs(round(a.startSilence, 1))} não têm som.`, ...c.evidence],
      why: "Muita gente decide pelo som também. Um começo mudo parece vídeo travado ou sem assunto.",
      fix: "Corte o silêncio do começo: o vídeo deve abrir já com a sua voz ou com som.",
      at: { from: 0, to: a.startSilence },
      severity: 0.9,
    });
  }

  // ── Iluminação ──────────────────────────────────────────────────────────
  if (img && (f.darkShare >= 0.5 || f.meanCenter < 0.25)) {
    const range = f.dark[0] ?? { from: 0, to: D };
    const c = curveSays(range, "média");
    add({
      id: "light.dark",
      factor: "light",
      title: "Imagem escura no assunto",
      confidence: c.confidence,
      evidence: [`O centro da imagem (onde costuma estar o rosto) fica escuro em ${pct(f.darkShare * 100)} do vídeo.`, ...c.evidence],
      why: "Rosto escuro passa menos emoção e parece vídeo de baixa qualidade, e o celular ainda escurece mais com o brilho baixo.",
      fix: "Grave de frente para uma janela ou com uma luz na frente do rosto, nunca com a luz atrás.",
      at: f.dark[0] ?? null,
      severity: 0.6,
    });
  } else {
    for (const s of f.dark.slice(0, 2)) {
      const c = curveSays(s, "baixa");
      add({
        id: `light.dark.${s.from}`,
        factor: "light",
        title: `Trecho escuro de ${clock(s.from)} a ${clock(s.to)}`,
        confidence: c.confidence,
        evidence: [`De ${clock(s.from)} a ${clock(s.to)} o centro da imagem fica escuro.`, ...c.evidence],
        why: "Uma parte escura no meio quebra o ritmo e esconde o que você quer mostrar.",
        fix: `Clareie o trecho de ${clock(s.from)} a ${clock(s.to)} na edição ou regrave com mais luz.`,
        at: s,
        severity: 0.4,
      });
    }
  }
  if (img && f.meanContrast < 0.1) {
    add({
      id: "light.flat",
      factor: "light",
      title: "Imagem lavada (pouco contraste)",
      confidence: "baixa",
      evidence: ["A diferença entre as partes claras e escuras da imagem é pequena em quase todo o vídeo."],
      why: "Imagem sem contraste parece apagada no meio de vídeos vivos.",
      fix: "Suba o contraste na edição ou grave com uma luz mais direcional.",
      at: null,
      severity: 0.3,
    });
  }
  if (img && f.flicker > 0.035) {
    add({
      id: "light.flicker",
      factor: "light",
      title: "Luz oscilando",
      confidence: "baixa",
      evidence: ["O brilho sobe e desce dentro das mesmas cenas, sem corte."],
      why: "Luz piscando cansa a vista e parece defeito.",
      fix: "Evite lâmpadas que piscam na câmera (troque a frequência para 60 Hz ou use luz natural) e trave a exposição do celular.",
      at: null,
      severity: 0.35,
    });
  }

  // ── Ritmo ───────────────────────────────────────────────────────────────
  const slowAgainstHit = hitF ? f.avgShot >= 2 * hitF.avgShot && f.avgShot >= 3 : false;
  if (img && ((short && f.avgShot > SLOW_SHOT) || slowAgainstHit)) {
    const ev = [`${f.cuts.length} ${f.cuts.length === 1 ? "corte" : "cortes"} em ${clock(D)}: um corte a cada ${secs(round(f.avgShot, 1))}.`];
    if (hitF?.cuts.length) ev.push(`No seu vídeo que deu certo, um corte a cada ${secs(round(hitF.avgShot, 1))}.`);
    const slope = firstPt && lastPt && points.length >= 2 ? (firstPt.pct - lastPt.pct) / Math.max(1, lastPt.t) : null;
    add({
      id: "pace.slow",
      factor: "pace",
      title: "Ritmo lento",
      confidence: slowAgainstHit ? "alta" : slope !== null && slope > 1.5 ? "média" : "baixa",
      evidence: ev,
      why: "Vídeo curto sem mudança visual perde a atenção aos poucos, mesmo com bom assunto.",
      fix: "Corte pausas e respirações e mude o enquadramento, um zoom ou um texto de apoio a cada 2 a 4 s.",
      at: null,
      severity: 0.7,
    });
  }
  for (const s of img ? f.still.slice(0, 3) : []) {
    const c = curveSays(s, "média");
    add({
      id: `visual.still.${s.from}`,
      factor: "visual",
      title: `Trecho parado de ${clock(s.from)} a ${clock(s.to)}`,
      confidence: c.confidence,
      evidence: [`São ${secs(round(s.to - s.from, 1))} sem corte e quase sem movimento na imagem.`, ...c.evidence],
      why: "Quando a tela fica igual por muitos segundos, o vídeo parece ter acabado.",
      fix: `Entre ${clock(s.from)} e ${clock(s.to)}, coloque um zoom, um texto de apoio, um efeito sonoro ou corte o trecho.`,
      at: s,
      severity: 0.8,
    });
  }

  // ── Áudio ───────────────────────────────────────────────────────────────
  if (a) {
    for (const s of a.silences.slice(0, 3)) {
      const c = curveSays(s, "média");
      add({
        id: `audio.silence.${s.from}`,
        factor: "audio",
        title: `Silêncio de ${clock(s.from)} a ${clock(s.to)}`,
        confidence: c.confidence,
        evidence: [`${secs(round(s.to - s.from, 1))} sem som no meio do vídeo.`, ...c.evidence],
        why: "Silêncio no meio parece fim de vídeo ou problema no som.",
        fix: `Corte o silêncio de ${clock(s.from)} a ${clock(s.to)} ou coloque uma trilha baixa por baixo.`,
        at: s,
        severity: 0.7,
      });
    }
    if (a.lufs !== null && a.lufs < QUIET_LUFS) {
      const ev = [`Volume médio de ${a.lufs.toLocaleString("pt-BR")} LUFS; as plataformas trabalham perto de −14 LUFS.`];
      if (hitA?.lufs != null) ev.push(`No seu vídeo que deu certo: ${hitA.lufs.toLocaleString("pt-BR")} LUFS.`);
      add({
        id: "audio.quiet",
        factor: "audio",
        title: "Áudio baixo",
        confidence: "média",
        evidence: ev,
        why: "Com o celular no volume de sempre, a sua voz fica mais baixa que a dos outros vídeos, e a pessoa passa.",
        fix: "Aumente o volume da voz na edição para perto de −14 LUFS (o normalizador da maioria dos editores faz isso).",
        at: null,
        severity: 0.6,
      });
    }
    if (a.lufs !== null && a.lufs > LOUD_LUFS) {
      add({
        id: "audio.loud",
        factor: "audio",
        title: "Áudio alto demais",
        confidence: "baixa",
        evidence: [`Volume médio de ${a.lufs.toLocaleString("pt-BR")} LUFS, bem acima dos −14 LUFS das plataformas.`],
        why: "A plataforma abaixa o volume, e o som espremido fica cansativo.",
        fix: "Baixe o volume geral para perto de −14 LUFS e tire a compressão exagerada.",
        at: null,
        severity: 0.3,
      });
    }
    if (a.clippedRuns >= 5) {
      add({
        id: "audio.clip",
        factor: "audio",
        title: "Áudio estourado",
        confidence: a.clippedRuns >= 50 ? "média" : "baixa",
        evidence: [`O som bate no máximo e distorce ${a.clippedRuns} vezes.`],
        why: "Som estourado chia e incomoda, principalmente no fone.",
        fix: "Grave um pouco mais longe do microfone ou baixe o ganho; na edição, use um limitador.",
        at: null,
        severity: 0.5,
      });
    }
  } else {
    notEvaluated.push(`Áudio: ${m.audioNote ?? "não deu para ler o som deste arquivo"}.`);
  }

  // ── Fala ────────────────────────────────────────────────────────────────
  const wpm = wordsPerMinute(input.script, D);
  if (wpm !== null && (wpm < SLOW_WPM || wpm > FAST_WPM)) {
    const slow = wpm < SLOW_WPM;
    add({
      id: "speech.wpm",
      factor: "speech",
      title: slow ? "Fala devagar" : "Fala rápida demais",
      confidence: "baixa",
      evidence: [`${wpm} palavras por minuto, contando a fala que você colou e a duração do vídeo.`],
      why: slow ? "Fala lenta em vídeo curto deixa espaço para a pessoa sair." : "Fala corrida demais fica difícil de entender e de acompanhar a legenda.",
      fix: slow ? "Corte as pausas e as palavras de apoio (\"então\", \"tipo\") e grave com mais energia." : "Respire entre as ideias e corte o que não é essencial, em vez de acelerar.",
      at: null,
      severity: 0.4,
    });
  } else if (!input.script.trim()) {
    notEvaluated.push("Palavras por minuto: cole a fala ou o roteiro do vídeo.");
  }

  // ── Final ───────────────────────────────────────────────────────────────
  if (img && f.tailBlack >= 0.4) {
    add({
      id: "ending.black",
      factor: "ending",
      title: "Final com tela preta",
      confidence: "média",
      evidence: [`Os últimos ${secs(f.tailBlack)} são quadros pretos.`],
      why: "Tela preta no fim faz a pessoa sair antes do replay, e o replay conta muito nos vídeos curtos.",
      fix: "Corte os quadros pretos do final para o vídeo recomeçar direto.",
      at: { from: Math.max(0, D - f.tailBlack), to: D },
      severity: 0.5,
    });
  } else if (img && f.tailFrozen >= 1) {
    add({
      id: "ending.frozen",
      factor: "ending",
      title: "Final congelado",
      confidence: "baixa",
      evidence: [`A imagem fica parada nos últimos ${secs(f.tailFrozen)}.`],
      why: "Quadro parado no fim parece travamento e atrasa o replay.",
      fix: "Termine o vídeo na última fala ou ação, sem imagem parada.",
      at: { from: Math.max(0, D - f.tailFrozen), to: D },
      severity: 0.35,
    });
  }

  // ── IA (opcional) ───────────────────────────────────────────────────────
  if (input.ai) {
    input.ai.causes.forEach((c, i) => {
      const at = c.from !== null && c.to !== null ? { from: c.from, to: c.to } : null;
      const conf: Confidence = c.confidence === "alta" ? "média" : c.confidence;
      const drop = at ? drops.find((d) => answers(at, d)) : undefined;
      causes.push({
        id: `ai.${i}`,
        factor: c.factor,
        title: c.title,
        confidence: conf,
        evidence: [c.evidence, ...(drop ? [`${pct(drop.loss)} do público sai entre ${clock(drop.from)} e ${clock(drop.to)}.`] : []), `Leitura de ${input.ai!.model} a partir da fala, das quedas e das medições.`].filter(Boolean),
        why: "Interpretação da IA sobre o que é dito: confira se faz sentido para você.",
        fix: c.fix,
        at,
        source: "ai",
        score: 0.6 * CONF_WEIGHT[conf] + (drop ? 0.5 : 0),
      });
    });
  } else {
    notEvaluated.push("Roteiro, compreensão, call to action e \"estético demais\": conecte uma IA no computador para essa leitura.");
  }
  notEvaluated.push("Texto na tela e zona segura, cenário e ângulo de câmera: leitura automática em breve.");

  // ── Quedas sem causa visível ─────────────────────────────────────────────
  const quiet = img && a ? "A imagem e o som não mostram nada fora do normal nesse trecho." : img ? "A imagem não mostra nada fora do normal nesse trecho." : "O som não mostra nada fora do normal nesse trecho (a imagem não foi lida).";
  for (const d of drops.slice(0, 3)) {
    const explained = causes.some((c) => c.at && answers(c.at, d));
    if (explained || d.loss < 10) continue;
    add({
      id: `drop.${d.from}`,
      factor: "script",
      title: img ? `Queda entre ${clock(d.from)} e ${clock(d.to)} sem causa na imagem ou no som` : `Queda entre ${clock(d.from)} e ${clock(d.to)} sem causa no som`,
      confidence: "baixa",
      evidence: [`${pct(d.loss)} do público sai entre ${clock(d.from)} e ${clock(d.to)} (de ${pct(d.startPct)} para ${pct(d.endPct)}).`, quiet],
      why: "Quando nada muda na imagem e no som, a queda costuma vir do que é dito: promessa demorando, assunto que muda, informação que falta.",
      fix: `Releia o que é dito entre ${clock(d.from)} e ${clock(d.to)} e corte o que não ajuda a cumprir a promessa do começo.`,
      at: { from: d.from, to: d.to },
      severity: d.loss / 30,
    });
  }

  // ── Curva e números ─────────────────────────────────────────────────────
  if (!img) notEvaluated.unshift(`Imagem (gancho, cortes, ritmo, luz e final): ${m.imageNote ?? "a imagem deste arquivo não foi lida"}. A Autópsia usou o som, a curva e os números.`);
  if (points.length < 2) notEvaluated.unshift("Curva de retenção: sem ela, as causas não são ligadas ao segundo exato em que o público saiu.");
  const v = input.metrics.views;
  const engaged = ["likes", "comments", "shares", "saves"].reduce((s, k) => s + (input.metrics[k as keyof PlatformMetrics] as number | undefined ?? 0), 0);
  const fyp = input.metrics.sources?.fyp;
  if (typeof fyp === "number" && fyp < 30) {
    distributionNotes.push(`Só ${pct(fyp)} das visualizações vieram da página Para Você: o vídeo quase não foi mostrado para quem não te segue.`);
  }

  // ── Os números da plataforma ────────────────────────────────────────────
  const numbers: NumberReading[] = [];
  const [goodAvg, weakAvg] = short ? AVG_WATCH.short : AVG_WATCH.long;
  const avg = input.metrics.avgWatchSeconds;
  const avgPct = avg != null && avg > 0 && D > 0 ? round(Math.min(100, (avg / D) * 100), 1) : null;
  const avgLine = avgPct !== null ? `Em média, as pessoas assistiram ${secs(round(avg!, 1))} de ${secs(round(D, 1))} (${pct(avgPct)}).` : "";
  if (avgPct !== null) {
    numbers.push({
      label: "Retenção média",
      value: pct(avgPct),
      detail: `${secs(round(avg!, 1))} de ${secs(round(D, 1))}. ${avgPct >= goodAvg ? "Acima do que costuma ir bem." : avgPct >= weakAvg ? "Na média." : "Abaixo do que costuma ir bem: a maioria sai cedo."}`,
      tone: avgPct >= goodAvg ? "good" : avgPct >= weakAvg ? "neutral" : "bad",
    });
  }
  const completion = input.metrics.completionPct;
  if (completion != null) {
    numbers.push({
      label: "Viram até o fim",
      value: pct1(completion),
      detail: completion >= COMPLETION.good ? "Muita gente chega ao fim: o final segura." : completion >= COMPLETION.weak ? "Normal para vídeos curtos." : "Pouca gente chega ao fim.",
      tone: completion >= COMPLETION.good ? "good" : completion >= COMPLETION.weak ? "neutral" : "bad",
    });
  }
  const rate = v && engaged ? round((engaged / v) * 100, 1) : null;
  if (rate !== null) {
    numbers.push({
      label: "Interações por visualização",
      value: pct1(rate),
      detail: rate >= ENGAGEMENT.good ? "Quem viu, gostou: curtiu, comentou, compartilhou ou salvou." : rate >= ENGAGEMENT.weak ? "Na média." : "Pouca reação de quem viu.",
      tone: rate >= ENGAGEMENT.good ? "good" : rate >= ENGAGEMENT.weak ? "neutral" : "bad",
    });
  }
  const spread = (input.metrics.shares ?? 0) + (input.metrics.saves ?? 0);
  if (v && spread) {
    const per = round((spread / v) * 1000, 1);
    numbers.push({
      label: "Compartilhados e salvos",
      value: `${per.toLocaleString("pt-BR")} a cada mil`,
      detail: per >= SHARES_SAVES_GOOD ? "Sinal forte: é o que mais faz a plataforma mostrar o vídeo para mais gente." : "É o sinal que mais pesa para a plataforma mostrar o vídeo para mais gente.",
      tone: per >= SHARES_SAVES_GOOD ? "good" : "neutral",
    });
  }
  if (typeof fyp === "number") {
    numbers.push({
      label: "Vindas da página Para Você",
      value: pct(fyp),
      detail: fyp >= 50 ? "A plataforma mostrou o vídeo para quem não te segue." : fyp >= 30 ? "Alcance fora dos seguidores na média." : "Quase só quem já te segue viu.",
      tone: fyp >= 50 ? "good" : fyp >= 30 ? "neutral" : "bad",
    });
  }
  if (rate !== null && rate >= ENGAGEMENT.good) {
    distributionNotes.push(`Quem viu gostou: ${pct(rate)} interagiram. Se as visualizações foram poucas, o vídeo foi mostrado para pouca gente.`);
  }
  // Low average watch time without a curve: the opening is the likely culprit.
  if (avgPct !== null && avgPct < weakAvg && points.length < 2) {
    const hookCauses = causes.filter((c) => c.factor === "hook" && c.source === "objective");
    for (const c of hookCauses) {
      c.evidence.push(avgLine);
      if (c.confidence !== "alta") {
        const lifted = lift(c.confidence);
        c.score = (c.score / CONF_WEIGHT[c.confidence]) * CONF_WEIGHT[lifted];
        c.confidence = lifted;
      }
    }
    if (!hookCauses.length) {
      add({
        id: "numbers.early",
        factor: "hook",
        title: "A maioria sai cedo",
        confidence: "média",
        evidence: [avgLine],
        why: "Retenção média baixa quase sempre começa no gancho: a pessoa decide nos primeiros segundos se fica.",
        fix: "Abra com a parte mais forte (o resultado ou a frase mais curiosa) e corte tudo o que vem antes dela.",
        at: { from: 0, to: round(Math.min(D, Math.max(1.5, avg!)), 1) },
        severity: 0.85,
      });
    }
  }

  // ── Régua pessoal ───────────────────────────────────────────────────────
  const comparison: Comparison[] = [];
  if (input.hit) {
    if (img && hitF) {
      const cutText = (r: FrameReading, v: number) => (r.cuts.length ? secs(round(v, 1)) : "sem corte");
      comparison.push({ label: "Primeiro corte", mine: cutText(f, f.firstCut), hit: cutText(hitF, hitF.firstCut) });
      comparison.push({ label: "Um corte a cada", mine: cutText(f, f.avgShot), hit: cutText(hitF, hitF.avgShot) });
    }
    if (a?.lufs != null && hitA?.lufs != null) comparison.push({ label: "Volume médio", mine: `${a.lufs.toLocaleString("pt-BR")} LUFS`, hit: `${hitA.lufs.toLocaleString("pt-BR")} LUFS` });
    if (hookLoss !== null && hitAt3 !== null) comparison.push({ label: "Ainda assistindo em 0:03", mine: pct(100 - hookLoss), hit: pct(hitAt3) });
    const hm = input.hit.metrics;
    if (input.metrics.completionPct != null && hm.completionPct != null) comparison.push({ label: "Viram até o fim", mine: pct(input.metrics.completionPct), hit: pct(hm.completionPct) });
    if (v && hm.views) comparison.push({ label: "Visualizações", mine: v.toLocaleString("pt-BR"), hit: hm.views.toLocaleString("pt-BR") });
    const hitEngaged = ["likes", "comments", "shares", "saves"].reduce((s, k) => s + (hm[k as keyof PlatformMetrics] as number | undefined ?? 0), 0);
    if (v && hm.views && engaged && hitEngaged) {
      comparison.push({ label: "Interações por visualização", mine: pct((engaged / v) * 100), hit: pct((hitEngaged / hm.views) * 100) });
    }
  }

  // ── Veredito ────────────────────────────────────────────────────────────
  const strong = causes.filter((c) => c.source === "objective" && c.confidence === "alta");
  const bigLateDrop = drops.some((d) => d.from >= 3 && d.loss > HEALTHY_DROP);
  let healthyCurve = points.length >= 2 && hookLoss !== null && hookLoss <= HEALTHY_HOOK_LOSS && !bigLateDrop;
  // The average watch time speaks too: a curve that looks fine with most people gone early is not healthy.
  if (healthyCurve && avgPct !== null && avgPct < weakAvg) healthyCurve = false;
  // Without a curve, a strong average watch time is enough to call the video healthy.
  const healthyByAverage = points.length < 2 && avgPct !== null && avgPct >= goodAvg;
  if (healthyCurve && input.hit) {
    const mine = input.metrics.completionPct;
    const theirs = input.hit.metrics.completionPct;
    if (mine != null && theirs != null && mine < 0.8 * theirs) healthyCurve = false;
    if (hitAt3 !== null && hookLoss !== null && 100 - hookLoss < hitAt3 - 15) healthyCurve = false;
  }
  const verdict: Verdict = (healthyCurve || healthyByAverage) && strong.length === 0 ? "distribution" : "video";
  if (verdict === "distribution") {
    // A healthy video gets no invented problem: weak findings stay as notes, not causes.
    for (const c of causes) {
      if (c.source !== "objective" || c.confidence === "baixa") continue;
      c.score = c.score / CONF_WEIGHT[c.confidence];
      c.confidence = "baixa";
    }
  }

  causes.sort((x, y) => y.score - x.score || CONF_WEIGHT[y.confidence] - CONF_WEIGHT[x.confidence]);
  return { verdict, causes, drops, hookLoss, notEvaluated, comparison, distributionNotes, frames: img ? f : null, audio: a, numbers, partial: points.length < 2 && avgPct === null };
}

/**
 * What changed between two diagnoses of the same video, in one sentence, so
 * the person sees that the numbers they added counted. Null when nothing
 * the screen shows changed.
 */
export function whatChanged(prev: Diagnosis, next: Diagnosis): string | null {
  if (prev.verdict !== next.verdict && next.verdict !== "incomplete") {
    return next.verdict === "distribution" ? "Com os números, o diagnóstico mudou: o vídeo está bom e o problema provável foi a distribuição." : "Com os números, o diagnóstico mudou: o problema está no vídeo.";
  }
  const a = prev.causes[0];
  const b = next.causes[0];
  if (b && (!a || a.id !== b.id)) return `Diagnóstico atualizado: a causa n.º 1 agora é "${b.title}" (confiança ${b.confidence}).`;
  if (a && b && a.confidence !== b.confidence) return `Diagnóstico atualizado: a confiança em "${b.title}" agora é ${b.confidence}.`;
  if (prev.partial && !next.partial) return "Diagnóstico completo: agora dá para saber se foi o vídeo ou a distribuição.";
  if (next.causes.length !== prev.causes.length) return `Diagnóstico atualizado: ${next.causes.length} ${next.causes.length === 1 ? "causa provável" : "causas prováveis"} agora (antes, ${prev.causes.length}).`;
  if (next.numbers.length > prev.numbers.length) return "Os números entraram na análise: veja o que eles dizem.";
  return null;
}

/** One line for lists and the Production Board notes. */
export function summary(d: Diagnosis): string {
  if (d.verdict === "incomplete") return "Falta o vídeo.";
  if (d.verdict === "distribution") return "O vídeo está bom: o problema provável foi a distribuição.";
  const top = d.causes[0];
  return top ? `Causa provável n.º 1 (confiança ${top.confidence}): ${top.title.toLowerCase()}.` : "Nenhuma falha relevante encontrada nas medições.";
}
