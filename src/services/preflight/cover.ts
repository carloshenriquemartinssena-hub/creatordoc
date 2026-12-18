import { fmt } from "@/lib/time";
import type { Platform } from "../repos/content";
import type { AnalysisResult, Criterion, FindingDraft } from "./types";

/**
 * Thumbnail & Cover Inspector (plan §4.4). Measures a cover on this computer
 * from its pixels: size, proportion, contrast, brightness and how busy it is.
 * It never edits the original and never predicts clicks.
 */

/** Measured from a reduced copy (at most 320 px wide) — enough for these signals. */
export interface CoverMetrics {
  /** Average brightness, 0 (black) to 1 (white). */
  luma: number;
  /** Spread of brightness (RMS contrast), 0 to ~0.5. */
  contrast: number;
  /** Distance between the darkest and lightest tones (2nd to 98th percentile), 0 to 1. */
  range: number;
  /** Share of pixels on a strong edge: a proxy for how many details compete. */
  edges: number;
  /** Colourfulness (Hasler & Süsstrunk), 0 = grey. */
  colorfulness: number;
}

export interface CoverInput {
  id: string;
  label: string;
  width: number;
  height: number;
  bytes: number;
  metrics: CoverMetrics;
}

export function measurePixels(data: Uint8ClampedArray, width: number, height: number): CoverMetrics {
  const n = width * height;
  if (n === 0) return { luma: 0, contrast: 0, range: 0, edges: 0, colorfulness: 0 };
  const y = new Float32Array(n);
  let sum = 0;
  let rgSum = 0;
  let ybSum = 0;
  let rgSq = 0;
  let ybSq = 0;
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    y[p] = l;
    sum += l;
    const rg = r - g;
    const yb = 0.5 * (r + g) - b;
    rgSum += rg;
    ybSum += yb;
    rgSq += rg * rg;
    ybSq += yb * yb;
  }
  const mean = sum / n;
  let varSum = 0;
  for (let p = 0; p < n; p++) varSum += (y[p]! - mean) ** 2;
  const contrast = Math.sqrt(varSum / n);
  const hist = new Uint32Array(256);
  for (let p = 0; p < n; p++) hist[Math.min(255, Math.round(y[p]! * 255))]!++;
  const percentile = (q: number) => {
    let acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b]!;
      if (acc >= q * n) return b / 255;
    }
    return 1;
  };
  const range = percentile(0.98) - percentile(0.02);

  let strong = 0;
  let inner = 0;
  for (let row = 1; row < height - 1; row++) {
    for (let col = 1; col < width - 1; col++) {
      const at = (dy: number, dx: number) => y[(row + dy) * width + col + dx]!;
      const gx = at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1);
      const gy = at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1);
      if (Math.hypot(gx, gy) > 0.5) strong++;
      inner++;
    }
  }
  const rgMean = rgSum / n;
  const ybMean = ybSum / n;
  const rgStd = Math.sqrt(Math.max(0, rgSq / n - rgMean ** 2));
  const ybStd = Math.sqrt(Math.max(0, ybSq / n - ybMean ** 2));
  const colorfulness = (Math.hypot(rgStd, ybStd) + 0.3 * Math.hypot(rgMean, ybMean)) / 255;
  return {
    luma: round(mean),
    contrast: round(contrast),
    range: round(range),
    edges: round(inner ? strong / inner : 0),
    colorfulness: round(colorfulness),
  };
}

const round = (v: number) => Math.round(v * 1000) / 1000;

export interface CoverTarget {
  ratio: number;
  ratioLabel: string;
  minWidth?: number;
  recommendedWidth?: number;
  /** Bytes above which some apps refuse the upload. */
  softMaxBytes?: number;
  note: string;
}

/** What each platform shows the cover as. */
export function coverTarget(platform: Platform, format: string): CoverTarget {
  if (platform === "youtube" && format !== "short") {
    return {
      ratio: 16 / 9,
      ratioLabel: "16:9",
      minWidth: 640,
      recommendedWidth: 1280,
      softMaxBytes: 2 * 1024 * 1024,
      note: "Miniaturas do YouTube aparecem pequenas na lista de sugestões e na busca.",
    };
  }
  if (platform === "instagram" && (format === "post" || format === "carousel")) {
    return { ratio: 4 / 5, ratioLabel: "4:5", note: "No perfil, a grade corta as imagens em 3:4." };
  }
  if (platform === "instagram") {
    return {
      ratio: 9 / 16,
      ratioLabel: "9:16",
      note: "No perfil, a grade corta a capa do Reel em 3:4: o que estiver muito em cima ou embaixo some.",
    };
  }
  if (platform === "tiktok") {
    return {
      ratio: 9 / 16,
      ratioLabel: "9:16",
      note: "No TikTok, a parte de baixo e a lateral direita ficam cobertas pela legenda e pelos botões.",
    };
  }
  return { ratio: 9 / 16, ratioLabel: "9:16", note: "Shorts aparecem na vertical." };
}

const ratioText = (w: number, h: number) => (w / h).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export function runCover(covers: CoverInput[], platform: Platform, format: string): AnalysisResult {
  const ids = [
    ["cover.ratio", "Proporção certa para onde a capa aparece"],
    ["cover.size", "Resolução suficiente"],
    ["cover.bytes", "Tamanho de arquivo aceito pelo app do celular"],
    ["cover.contrast", "Contraste suficiente para tamanho pequeno"],
    ["cover.brightness", "Nem escura nem clara demais"],
    ["cover.busy", "Sem detalhes demais competindo"],
  ] as const;
  const limitations = [
    "O IMUNIXX não lê o texto da capa nem reconhece rostos: confira a legibilidade na prévia em tamanho pequeno.",
    "Nada aqui prevê cliques (CTR).",
  ];
  if (covers.length === 0) {
    return {
      findings: [],
      criteria: ids.map(([rule, label]) => ({ rule, analysis: "cover", label, status: "not_evaluated", reason: "Nenhuma capa adicionada." })),
      limitations: ["Nenhuma capa adicionada: adicione uma ou mais versões para comparar.", ...limitations],
    };
  }
  const target = coverTarget(platform, format);
  const findings: FindingDraft[] = [];
  const status = new Map<string, Criterion["status"]>();
  const many = covers.length > 1;
  const add = (c: CoverInput, f: Omit<FindingDraft, "analysis" | "field">) => {
    findings.push({ analysis: "cover", field: "cover", ...f, title: many ? `${c.label}: ${f.title}` : f.title });
    status.set(f.rule, "finding");
  };

  for (const c of covers) {
    const ratio = c.width / c.height;
    if (Math.abs(ratio - target.ratio) / target.ratio > 0.03) {
      add(c, {
        rule: "cover.ratio",
        kind: "opportunity",
        title: `Proporção diferente de ${target.ratioLabel}`,
        evidence: `${c.width} × ${c.height} px (proporção ${ratioText(c.width, c.height)}; ${target.ratioLabel} = ${ratioText(target.ratio, 1)}).`,
        why: `A plataforma mostra esta capa em ${target.ratioLabel}. Fora disso, ela é cortada ou ganha faixas.`,
        action: `Exporte a capa em ${target.ratioLabel}.`,
      });
    }
    if (target.minWidth && c.width < target.minWidth) {
      add(c, {
        rule: "cover.size",
        kind: "objective",
        title: "Resolução abaixo do mínimo",
        evidence: `${c.width} px de largura; o mínimo é ${target.minWidth} px.`,
        why: "O YouTube pede pelo menos 640 px de largura para miniaturas personalizadas.",
        action: `Exporte com ${target.recommendedWidth ?? target.minWidth} px de largura.`,
        reference: "Central de Ajuda do YouTube: miniatura com 1280 × 720 px, largura mínima de 640 px.",
      });
    } else if (target.recommendedWidth && c.width < target.recommendedWidth) {
      add(c, {
        rule: "cover.size",
        kind: "opportunity",
        title: "Resolução abaixo da recomendada",
        evidence: `${c.width} px de largura; o recomendado é ${target.recommendedWidth} px.`,
        why: "Em telas grandes, a miniatura pode aparecer borrada.",
        action: `Exporte com ${target.recommendedWidth} × ${Math.round(target.recommendedWidth / target.ratio)} px.`,
        reference: "Central de Ajuda do YouTube: miniatura com 1280 × 720 px.",
      });
    }
    if (target.softMaxBytes && c.bytes > target.softMaxBytes) {
      add(c, {
        rule: "cover.bytes",
        kind: "opportunity",
        title: "Arquivo grande para enviar pelo celular",
        evidence: `${fmt.bytes(c.bytes)}; pelo app do celular o limite costuma ser 2 MB.`,
        why: "Pelo computador o YouTube aceita arquivos maiores, mas o app pode recusar.",
        action: "Exporte em JPG com qualidade um pouco menor.",
      });
    }
    // Older previews have no range: fall back to RMS contrast.
    const range = c.metrics.range ?? c.metrics.contrast * 3;
    if (range < 0.3) {
      add(c, {
        rule: "cover.contrast",
        kind: "opportunity",
        title: "Pouco contraste",
        evidence: `Os tons mais escuros e mais claros estão a ${Math.round(range * 100)}% de distância (abaixo de 30% eles ficam muito próximos).`,
        why: "Em tamanho pequeno, elementos de tons parecidos se misturam.",
        action: "Separe o assunto do fundo: fundo mais escuro ou mais claro, contorno ou cor oposta.",
      });
    }
    if (c.metrics.luma < 0.18 || c.metrics.luma > 0.88) {
      const dark = c.metrics.luma < 0.18;
      add(c, {
        rule: "cover.brightness",
        kind: "opportunity",
        title: dark ? "Capa muito escura" : "Capa muito clara",
        evidence: `Brilho médio: ${Math.round(c.metrics.luma * 100)}%.`,
        why: dark ? "Detalhes somem em telas com pouco brilho e no modo escuro." : "Em fundo claro, a capa se confunde com a página.",
        action: dark ? "Clareie o assunto principal." : "Escureça o fundo ou acrescente um elemento de cor.",
      });
    }
    if (c.metrics.edges > 0.22) {
      add(c, {
        rule: "cover.busy",
        kind: "subjective",
        title: "Muitos detalhes competindo",
        evidence: `${Math.round(c.metrics.edges * 100)}% da imagem tem bordas fortes (medida aproximada, não conta elementos).`,
        why: "Em miniatura, muitos detalhes disputam o olhar e o assunto principal perde destaque.",
        action: "Confira na prévia pequena se o assunto principal se destaca. Se não, simplifique o fundo.",
      });
    }
  }
  limitations.unshift(target.note);
  return {
    findings,
    criteria: ids.map(([rule, label]) => ({ rule, analysis: "cover", label, status: status.get(rule) ?? "pass" })),
    limitations,
  };
}
