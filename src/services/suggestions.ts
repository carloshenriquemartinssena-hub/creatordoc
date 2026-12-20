/**
 * Ideias sem fim: content suggestions built on this device from the creator
 * profile (niche, secondary niches, audience, formats) or from a topic the
 * person types. Each suggestion is a proven content angle applied to the
 * subject, with an opening line and a way to make it. Nothing is sent
 * anywhere and nothing is promised: they are starting points, not
 * predictions of reach (ADR 0009, ADR 0011).
 */
import { fold } from "./db/fold";
import type { CreatorProfile } from "./repos/profile";

export type SuggestionKind = "short" | "long" | "carousel";

interface Angle {
  id: string;
  /** {n}: subject; {N}: subject at the start of a sentence; {p}: audience. */
  title: string;
  hooks: string[];
  steps: string[];
  /** Format of The Viral Web that carries the angle best. */
  format: string;
  kind: SuggestionKind;
}

const ANGLES: Angle[] = [
  {
    id: "erros",
    title: "3 erros comuns de {p} em {n}",
    hooks: ["Se você faz isto, pare agora.", "O erro número 3 é o que eu mais vejo."],
    steps: ["Mostre o erro mais comum logo no primeiro segundo.", "Explique em uma frase por que ele atrapalha.", "Mostre o jeito certo, lado a lado.", "Guarde o erro mais surpreendente para o fim."],
    format: "Cortes rápidos",
    kind: "short",
  },
  {
    id: "mito",
    title: "Mito ou verdade: o que todo mundo repete sobre {n}",
    hooks: ["Todo mundo fala isso sobre {n}. Mas é verdade?", "Você provavelmente acredita nisso. Eu também acreditava."],
    steps: ["Escreva a frase do mito na tela.", "Dê o veredito antes de explicar.", "Mostre a prova: um teste, uma fonte ou a sua experiência.", "Pergunte nos comentários qual mito testar no próximo."],
    format: "Green screen",
    kind: "short",
  },
  {
    id: "comeco",
    title: "{N} para quem está começando: o primeiro passo",
    hooks: ["Se você nunca fez nada de {n}, comece por aqui.", "Esqueça o resto. O primeiro passo em {n} é este."],
    steps: ["Diga para quem é o vídeo no primeiro segundo.", "Mostre um único passo, bem feito, do começo ao fim.", "Mostre o resultado que esse passo já dá.", "Diga qual é o passo seguinte (e prometa o próximo vídeo)."],
    format: "Tutoriais",
    kind: "short",
  },
  {
    id: "hoje",
    title: "O que eu faria se começasse em {n} hoje",
    hooks: ["Se eu tivesse que começar do zero em {n}, faria assim.", "Eu perdi tempo com isso. Você não precisa."],
    steps: ["Conte em uma frase onde você estava quando começou.", "Liste o que você faria diferente, em ordem.", "Diga o que você não faria de jeito nenhum.", "Feche com o conselho mais importante."],
    format: "Storytelling",
    kind: "long",
  },
  {
    id: "teste",
    title: "Testei por 7 dias uma dica famosa de {n}",
    hooks: ["Todo mundo recomenda isso. Testei por uma semana.", "Dia 1 ao dia 7: o resultado me surpreendeu."],
    steps: ["Mostre a dica e de onde ela vem.", "Grave um trecho curto de cada dia.", "Mostre o resultado do último dia antes de explicar.", "Diga se vale a pena e para quem."],
    format: "Microdocumentário",
    kind: "long",
  },
  {
    id: "antes-depois",
    title: "Antes e depois em {n}: o que mudou com um único ajuste",
    hooks: ["Mesma coisa, um ajuste só. Olha a diferença.", "À esquerda, como eu fazia. À direita, como faço hoje."],
    steps: ["Abra com o depois, já pronto.", "Volte para o antes.", "Mostre o ajuste com calma.", "Repita o antes e depois no fim."],
    format: "Antes e depois",
    kind: "short",
  },
  {
    id: "pergunta",
    title: "Respondendo à pergunta que eu mais recebo sobre {n}",
    hooks: ["Vocês me perguntam isso toda semana.", "A resposta curta é não. A longa é mais interessante."],
    steps: ["Mostre a pergunta escrita (um comentário real, se tiver).", "Responda em uma frase.", "Explique o porquê com um exemplo.", "Convide a pessoa a mandar a próxima pergunta."],
    format: "Green screen",
    kind: "short",
  },
  {
    id: "pov",
    title: "POV: {p} tentando resolver um problema de {n} pela primeira vez",
    hooks: ["POV: é a sua primeira vez com {n}.", "Todo mundo já passou por isso em {n}."],
    steps: ["Escolha uma situação bem específica e real.", "Grave do ponto de vista de quem vive a situação.", "Exagere um pouco a reação, sem mentir sobre o assunto.", "Termine com a solução em uma frase."],
    format: "POV intencional",
    kind: "short",
  },
  {
    id: "rotina",
    title: "Um dia comigo: a parte de {n} que ninguém vê",
    hooks: ["Ninguém mostra esta parte de {n}.", "6h da manhã. É assim que começa."],
    steps: ["Grave 6 a 10 momentos curtos do dia.", "Narre por cima em vez de falar para a câmera.", "Mostre um problema e como você resolveu.", "Feche com o resultado do dia."],
    format: "Voice-over",
    kind: "short",
  },
  {
    id: "comparar",
    title: "Comparei duas formas de fazer a mesma coisa em {n}",
    hooks: ["Jeito A ou jeito B? Testei os dois.", "Uma delas é muito mais rápida. Adivinha qual."],
    steps: ["Apresente as duas opções lado a lado.", "Use o mesmo critério para as duas (tempo, custo ou resultado).", "Mostre os números ou o resultado de cada uma.", "Diga qual você escolheria e por quê."],
    format: "Comparações",
    kind: "short",
  },
  {
    id: "custo",
    title: "Quanto custa de verdade começar em {n}",
    hooks: ["Fiz as contas de quanto custa começar em {n}.", "Dá para começar em {n} gastando pouco. Veja como."],
    steps: ["Mostre o valor total logo no começo.", "Abra a conta item por item.", "Mostre o que dá para trocar por algo mais barato.", "Diga o que não vale economizar."],
    format: "Legendas dinâmicas",
    kind: "short",
  },
  {
    id: "ferramentas",
    title: "As 3 coisas que eu mais uso em {n}",
    hooks: ["Se eu só pudesse ter 3 coisas para {n}, seriam estas.", "A terceira quase ninguém conhece."],
    steps: ["Mostre as três de uma vez no começo.", "Uma por uma: para que serve e quando usar.", "Mostre cada uma em uso, não só na mão.", "Diga qual você compraria primeiro."],
    format: "Tutoriais",
    kind: "short",
  },
  {
    id: "impopular",
    title: "Uma opinião impopular sobre {n}",
    hooks: ["Vou falar uma coisa sobre {n} que pouca gente gosta de ouvir.", "Discordo de quase todo mundo nisso."],
    steps: ["Diga a opinião logo na primeira frase.", "Dê dois argumentos concretos.", "Reconheça o melhor argumento contrário.", "Pergunte o que a pessoa acha."],
    format: "Quebra de expectativa",
    kind: "short",
  },
  {
    id: "bastidores",
    title: "Bastidores: como eu preparo um conteúdo de {n}",
    hooks: ["Isto é o que acontece antes de eu apertar o botão de gravar.", "Um vídeo de 1 minuto deu este trabalho."],
    steps: ["Mostre o resultado final primeiro.", "Volte para a preparação, em ordem.", "Mostre um erro que aconteceu no caminho.", "Feche com o que você aprendeu."],
    format: "Microdocumentário",
    kind: "long",
  },
  {
    id: "desafio",
    title: "Desafio: {n} em 60 segundos",
    hooks: ["Tenho 60 segundos. Valendo.", "Será que dá para fazer isso em um minuto?"],
    steps: ["Mostre o relógio na tela desde o começo.", "Corte só o necessário: o tempo real importa.", "Mostre o resultado quando o tempo acabar.", "Desafie quem assiste a tentar."],
    format: "Desafios",
    kind: "short",
  },
  {
    id: "tendencia",
    title: "Reagindo a uma tendência de {n} que está em alta",
    hooks: ["Todo mundo está fazendo isso em {n}. Vale a pena?", "Vi essa tendência e precisei comentar."],
    steps: ["Mostre a tendência (só o trecho que você pode mostrar).", "Diga o que funciona nela.", "Diga o que você faria diferente.", "Dê a sua versão em poucos segundos."],
    format: "Tela dividida",
    kind: "short",
  },
  {
    id: "erro-pessoal",
    title: "O maior erro que eu já cometi em {n}",
    hooks: ["Esse erro me custou caro em {n}.", "Eu fiz tudo errado. Vou te contar para você não repetir."],
    steps: ["Comece no momento em que o erro aconteceu.", "Conte o que você pensava na época.", "Mostre a consequência real.", "Termine com o que você faz hoje."],
    format: "Storytelling",
    kind: "short",
  },
  {
    id: "checklist",
    title: "Checklist de {n} para salvar e usar depois",
    hooks: ["Salve este post antes da próxima vez.", "Antes de começar, confira estes itens."],
    steps: ["Capa: o nome do checklist e para quem é.", "Um item por slide, com uma frase curta.", "Um slide com o erro que o checklist evita.", "Último slide: peça para salvar e compartilhar."],
    format: "Carrossel",
    kind: "carousel",
  },
  {
    id: "atalho",
    title: "Um atalho em {n} que economiza tempo",
    hooks: ["Eu levava meia hora nisso. Agora levo cinco minutos.", "Pouca gente conhece este atalho em {n}."],
    steps: ["Mostre o jeito demorado bem rápido.", "Mostre o atalho em tempo real.", "Diga quanto tempo economiza.", "Avise quando o atalho não serve."],
    format: "Tutoriais",
    kind: "short",
  },
  {
    id: "o-que-ninguem-conta",
    title: "O que ninguém te conta sobre {n}",
    hooks: ["Ninguém me avisou disso quando eu comecei em {n}.", "A parte de {n} que não aparece nos vídeos."],
    steps: ["Diga a verdade incômoda logo no começo.", "Mostre um exemplo da sua experiência.", "Explique como lidar com isso.", "Pergunte o que mais surpreendeu quem assiste."],
    format: "Quebra de expectativa",
    kind: "short",
  },
  {
    id: "escolha",
    title: "Você prefere A ou B? Uma escolha difícil de {n}",
    hooks: ["Só pode escolher um.", "Essa escolha divide quem gosta de {n}."],
    steps: ["Mostre as duas opções na tela.", "Dê um argumento para cada lado.", "Diga a sua escolha.", "Peça para a pessoa votar nos comentários."],
    format: "Comparações",
    kind: "short",
  },
  {
    id: "palavras",
    title: "3 palavras de {n} que todo iniciante deveria entender",
    hooks: ["Se você não sabe o que isso significa, este vídeo é para você.", "Palavra nº 1:"],
    steps: ["Uma palavra por vez, escrita grande na tela.", "Explique com um exemplo do dia a dia.", "Mostre a palavra sendo usada na prática.", "Pergunte qual palavra explicar no próximo."],
    format: "Legendas dinâmicas",
    kind: "short",
  },
  {
    id: "resultado-primeiro",
    title: "O resultado primeiro: como cheguei nisso em {n}",
    hooks: ["Isto aqui levou X dias. Vou mostrar como.", "Olha o resultado. Agora vamos voltar ao começo."],
    steps: ["Abra com o resultado final, bem visível.", "Volte ao ponto de partida.", "Mostre as etapas principais, rápido.", "Mostre o resultado de novo, com o que ele exigiu."],
    format: "Antes e depois",
    kind: "short",
  },
  {
    id: "sinais",
    title: "Sinais de que você está evoluindo em {n}",
    hooks: ["Se isso acontece com você, você está evoluindo.", "O sinal nº 3 quase ninguém percebe."],
    steps: ["Liste de 3 a 5 sinais, do mais comum ao mais raro.", "Um exemplo concreto para cada um.", "Mostre o que fazer a seguir.", "Pergunte quantos sinais a pessoa já tem."],
    format: "Cortes rápidos",
    kind: "short",
  },
  {
    id: "errado-certo",
    title: "Jeito errado × jeito certo em {n}",
    hooks: ["Errado. Certo. Veja a diferença.", "Quase todo mundo faz o primeiro."],
    steps: ["Divida a tela ou alterne os dois jeitos.", "Marque o errado com um X e o certo com um ✓.", "Explique a diferença em uma frase.", "Repita com mais um exemplo."],
    format: "Comparações",
    kind: "short",
  },
  {
    id: "novidade",
    title: "Uma novidade de {n} explicada em 1 minuto",
    hooks: ["Saiu uma novidade em {n}. Em um minuto, o que muda para você.", "Você viu isso? Vou explicar."],
    steps: ["Mostre a fonte da novidade na tela.", "Diga o que mudou em uma frase.", "Explique o efeito para quem assiste.", "Diga o que você recomenda fazer agora."],
    format: "Green screen",
    kind: "short",
  },
  {
    id: "satisfatorio",
    title: "O momento mais satisfatório de {n}, sem cortes",
    hooks: ["Só assista.", "Sem fala, sem música alta, só o processo."],
    steps: ["Grave o processo com a câmera parada e boa luz.", "Capriche no som real (ASMR leve).", "Não corte o momento principal.", "Escreva uma frase curta na tela no fim."],
    format: "Satisfação visual",
    kind: "short",
  },
  {
    id: "dica-rapida",
    title: "Uma dica de {n} que cabe em 15 segundos",
    hooks: ["Dica rápida de {n}:", "Em 15 segundos você aprende isso."],
    steps: ["Diga a dica na primeira frase.", "Mostre a dica sendo feita.", "Mostre o resultado.", "Termine sem enrolar."],
    format: "Legendas dinâmicas",
    kind: "short",
  },
  {
    id: "origem",
    title: "Por que eu comecei a falar sobre {n}",
    hooks: ["Eu nunca imaginei que ia falar de {n} na internet.", "Tudo começou com um problema."],
    steps: ["Comece pelo momento que mudou tudo.", "Conte o que você queria resolver.", "Mostre onde você está hoje.", "Diga para quem é o seu conteúdo."],
    format: "Storytelling",
    kind: "long",
  },
  {
    id: "serie",
    title: "Episódio 1 de uma série sobre {n}",
    hooks: ["Começa hoje uma série sobre {n}. Episódio 1.", "Vou te ensinar {n} do zero, um episódio por dia."],
    steps: ["Diga o que a série vai entregar e em quantos episódios.", "Entregue o primeiro passo completo neste episódio.", "Mostre o que vem no próximo.", "Peça para seguir e não perder o episódio 2."],
    format: "Tutoriais",
    kind: "short",
  },
  {
    id: "desculpa",
    title: "\"Não tenho tempo para {n}\": respondendo a essa desculpa",
    hooks: ["\"Não tenho tempo.\" Eu também dizia isso.", "Você tem 10 minutos? Então dá."],
    steps: ["Mostre a desculpa escrita na tela.", "Mostre uma versão mínima que cabe na rotina.", "Mostre o resultado dessa versão mínima.", "Desafie a pessoa a tentar hoje."],
    format: "POV intencional",
    kind: "short",
  },
  {
    id: "ranking",
    title: "Do pior ao melhor: classificando 5 coisas de {n}",
    hooks: ["Classifiquei 5 coisas de {n}. A primeira vai te surpreender.", "Do pior ao melhor, sem dó."],
    steps: ["Mostre as 5 de uma vez.", "Vá do pior ao melhor, uma por vez.", "Dê um motivo curto para cada posição.", "Pergunte qual seria o ranking de quem assiste."],
    format: "Comparações",
    kind: "short",
  },
  {
    id: "iniciante-avancado",
    title: "Iniciante × avançado em {n}",
    hooks: ["Como um iniciante faz. Como um avançado faz.", "Você está em qual lado?"],
    steps: ["Alterne os dois jeitos, lado a lado.", "Use humor, mas com informação certa.", "Mostre o detalhe que separa os dois.", "Pergunte em qual lado a pessoa está."],
    format: "Comparações",
    kind: "short",
  },
  {
    id: "guia",
    title: "Guia rápido de {n} para salvar",
    hooks: ["Tudo o que você precisa saber de {n}, num post só.", "Salve para consultar depois."],
    steps: ["Capa com a promessa do guia.", "Um tópico por slide, com exemplo.", "Um slide com o erro mais comum.", "Último slide: salve e mande para quem precisa."],
    format: "Carrossel",
    kind: "carousel",
  },
  {
    id: "mitos-iniciante",
    title: "O que eu queria ter ouvido no meu primeiro mês de {n}",
    hooks: ["Se você está no primeiro mês de {n}, escute isso.", "Ninguém me falou isso no começo."],
    steps: ["Fale direto com quem está começando.", "Dê 3 conselhos curtos e práticos.", "Um exemplo seu para cada conselho.", "Termine com uma frase de incentivo honesta."],
    format: "Voice-over",
    kind: "short",
  },
  {
    id: "passo-a-passo-longo",
    title: "Passo a passo completo de {n}, do zero ao resultado",
    hooks: ["Neste vídeo, do zero ao resultado em {n}.", "Salve este vídeo: é o passo a passo completo."],
    steps: ["Mostre o resultado final nos primeiros segundos.", "Divida em capítulos com títulos na tela.", "Mostre cada etapa sem pular nada importante.", "Recapitule em 30 segundos no fim."],
    format: "Tutoriais",
    kind: "long",
  },
];

export const KIND_LABEL: Record<SuggestionKind, string> = {
  short: "Vídeo curto vertical",
  long: "Vídeo longo",
  carousel: "Carrossel",
};

export interface Suggestion {
  /** Stable: the same angle on the same subject has the same key. */
  key: string;
  subject: string;
  title: string;
  hook: string;
  steps: string[];
  format: string;
  kind: SuggestionKind;
}

export interface SuggestionInput {
  profile: Pick<CreatorProfile, "mainNiche" | "secondaryNiches" | "audience" | "formats" | "avoidTopics">;
  /** A topic typed by the person; replaces the niches. */
  topic?: string;
  /** Local day, YYYY-MM-DD: the order changes every day. */
  day: string;
  /** 0, 1, 2…: "Mais ideias" asks for the next page. */
  page?: number;
  count?: number;
  /** Keys the person set aside. */
  dismissed?: ReadonlySet<string>;
}

/** Lower-cases the first letter unless it looks like a name or an acronym ("TikTok", "SEO"). */
function inSentence(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (!t) return t;
  const first = t.split(" ")[0]!;
  if (first.length > 1 && (/^[A-ZÀ-Ý]{2}/.test(first) || /[a-zà-ÿ][A-ZÀ-Ý]/.test(first))) return t;
  return t[0]!.toLowerCase() + t.slice(1);
}

function startSentence(s: string): string {
  const t = inSentence(s);
  return t ? t[0]!.toUpperCase() + t.slice(1) : t;
}

function fill(template: string, subject: string, audience: string): string {
  return template.replaceAll("{N}", startSentence(subject)).replaceAll("{n}", inSentence(subject)).replaceAll("{p}", inSentence(audience));
}

/** Small deterministic generator: the same day and subject give the same order. */
function random(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], rnd: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** The subjects suggestions are built on: a typed topic, else the niches of the profile. */
export function subjectsOf(input: Pick<SuggestionInput, "profile" | "topic">): string[] {
  const typed = input.topic?.replace(/\s+/g, " ").trim();
  if (typed) return [typed.slice(0, 80)];
  return [input.profile.mainNiche, ...input.profile.secondaryNiches].map((s) => s.trim()).filter(Boolean);
}

/**
 * A page of suggestions. Angles are spread over the subjects; formats the
 * creator does not make (profile) come last; avoided topics never appear.
 * After every combination was shown, the pages start over in a new order.
 */
export function buildSuggestions(input: SuggestionInput): Suggestion[] {
  const subjects = subjectsOf(input);
  if (!subjects.length) return [];
  const count = input.count ?? 6;
  const page = input.page ?? 0;
  const audience = input.profile.audience.trim() || "quem está começando";
  const avoid = input.profile.avoidTopics.map(fold).filter(Boolean);
  const makes = new Set(input.profile.formats);
  const fits = (k: SuggestionKind) =>
    !makes.size ||
    (k === "short" && makes.has("short_video")) ||
    (k === "long" && (makes.has("long_video") || makes.has("podcast"))) ||
    (k === "carousel" && makes.has("carousel"));

  const all: Suggestion[] = [];
  for (const subject of subjects) {
    for (const a of ANGLES) {
      const key = `${a.id}:${fold(subject)}`;
      const rnd = random(`${input.day}:${key}`);
      const s: Suggestion = {
        key,
        subject,
        title: fill(a.title, subject, audience),
        hook: fill(a.hooks[Math.floor(rnd() * a.hooks.length)]!, subject, audience),
        steps: a.steps.map((x) => fill(x, subject, audience)),
        format: a.format,
        kind: a.kind,
      };
      if (avoid.some((t) => fold(`${s.title} ${s.hook}`).includes(t))) continue;
      all.push(s);
    }
  }
  // Set-aside ideas leave the list after the day's order is fixed, so
  // setting one aside never changes the others (nor the idea of the day).
  const kept = all.filter((s) => !input.dismissed?.has(s.key));
  if (!kept.length) return [];
  const round = Math.floor((page * count) / kept.length);
  const rnd = random(`${input.day}:${subjects.map(fold).join("|")}:${round}`);
  const shuffled = shuffle(all, rnd).filter((s) => !input.dismissed?.has(s.key));
  // Formats the creator makes first.
  const ordered = [...shuffled.filter((s) => fits(s.kind)), ...shuffled.filter((s) => !fits(s.kind))];
  const start = (page * count) % kept.length;
  const out: Suggestion[] = [];
  for (let i = 0; i < Math.min(count, ordered.length); i++) out.push(ordered[(start + i) % ordered.length]!);
  return out;
}

/** One suggestion per day, the first of the day's order. */
export function ideaOfTheDay(input: Omit<SuggestionInput, "page" | "count">): Suggestion | null {
  return buildSuggestions({ ...input, page: 0, count: 1 })[0] ?? null;
}

/** Text saved with the idea in the IdeaVault. */
export function suggestionNotes(s: Suggestion): string {
  return [`Abertura: ${s.hook}`, "", `Como fazer (${KIND_LABEL[s.kind]} · ${s.format}):`, ...s.steps.map((x, i) => `${i + 1}. ${x}`)].join("\n");
}

export const ANGLE_COUNT = ANGLES.length;
