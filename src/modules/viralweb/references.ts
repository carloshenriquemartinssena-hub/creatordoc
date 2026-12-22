/**
 * Real videos that show a format well. Link, creator, platform and
 * publication date of each entry come from the platform's own data (the
 * YouTube entries were looked up through the YouTube data that vidIQ serves,
 * on the day in `checkedAt`). Nothing here is made up, and the app shows only
 * what was published in the last six months, so an old video is never
 * presented as recent (ADR 0011). Titles drop only the trailing hashtags.
 */
import type { Format } from "./content";

export type RefPlatform = "YouTube" | "TikTok" | "Instagram";

export interface Reference {
  format: Format["id"];
  title: string;
  creator: string;
  platform: RefPlatform;
  url: string;
  /** Publication date, YYYY-MM-DD, as the platform shows it. */
  publishedAt: string;
  /** When the link and the date were checked, YYYY-MM-DD. */
  checkedAt: string;
}

export const REFERENCES: Reference[] = [
  { format: "antes-depois", title: "Transformação de cozinha completa: do caos à cozinha que ela sempre quis", creator: "Tati Decora", platform: "YouTube", url: "https://www.youtube.com/watch?v=3HYHM9y3Fdc", publishedAt: "2026-08-07", checkedAt: "2026-12-18" },
  { format: "antes-depois", title: "Nós acreditamos e fizemos uma transformação e tanto", creator: "Casa nova - idéias e reformas", platform: "YouTube", url: "https://www.youtube.com/watch?v=YC32hCDzt8w", publishedAt: "2026-07-03", checkedAt: "2026-12-18" },
  { format: "tutoriais", title: "Maquiagem de monstro para o Halloween - boca gigante", creator: "Ana Gabriela", platform: "YouTube", url: "https://www.youtube.com/watch?v=LseCNzDUY24", publishedAt: "2026-10-24", checkedAt: "2026-12-18" },
  { format: "tutoriais", title: "4 tranças fáceis para iniciantes! Passo a passo", creator: "Daiane Rocha Hair", platform: "YouTube", url: "https://www.youtube.com/watch?v=P3T8Imlo_Ys", publishedAt: "2026-09-16", checkedAt: "2026-12-18" },
  { format: "tutoriais", title: "Transformei arroz que sobrou em Doritos", creator: "Patricio Carvalho", platform: "YouTube", url: "https://www.youtube.com/watch?v=9FzNKn4Y658", publishedAt: "2026-08-30", checkedAt: "2026-12-18" },
  { format: "comparacoes", title: "Xbox Series S vs PS5...", creator: "Dymbz", platform: "YouTube", url: "https://www.youtube.com/watch?v=fImbQIrsxCU", publishedAt: "2026-10-12", checkedAt: "2026-12-18" },
  { format: "comparacoes", title: "Part 2 alcohol markers vs acrylic markers? Who win?", creator: "TANYA DRAWING", platform: "YouTube", url: "https://www.youtube.com/watch?v=7e13niEzWOE", publishedAt: "2026-09-01", checkedAt: "2026-12-18" },
  { format: "comparacoes", title: "Does Italy actually have the best pizza?!", creator: "Parker Seidel", platform: "YouTube", url: "https://www.youtube.com/watch?v=kSrozdVWC2w", publishedAt: "2026-07-20", checkedAt: "2026-12-18" },
  { format: "desafios", title: "Surviving sticky vs slippery for 24 hours!", creator: "Stay Wild", platform: "YouTube", url: "https://www.youtube.com/watch?v=UntjN5uP6cY", publishedAt: "2026-11-22", checkedAt: "2026-12-18" },
  { format: "desafios", title: "Eat everything in a grocery store, win $1,000,000", creator: "MrBeast", platform: "YouTube", url: "https://www.youtube.com/watch?v=plN7JMbadRg", publishedAt: "2026-10-03", checkedAt: "2026-12-18" },
  { format: "desafios", title: "Sobrevivemos em uma piscina vazia por 24 horas", creator: "Emilly Vick", platform: "YouTube", url: "https://www.youtube.com/watch?v=-yPW3z_v_tw", publishedAt: "2026-07-05", checkedAt: "2026-12-18" },
  { format: "reacoes", title: "Italians react to pizza challenge compilation", creator: "Lionfield", platform: "YouTube", url: "https://www.youtube.com/watch?v=iE08zdMJJCw", publishedAt: "2026-11-04", checkedAt: "2026-12-18" },
  { format: "reacoes", title: "Que raça é essa mesmo?", creator: "GARNIZE", platform: "YouTube", url: "https://www.youtube.com/watch?v=UWpefg1WtuU", publishedAt: "2026-07-31", checkedAt: "2026-12-18" },
  { format: "microdocumentario", title: "Fernando González y Mateo: una historia de superación (microdocumental)", creator: "Hogar de Cristo", platform: "YouTube", url: "https://www.youtube.com/watch?v=XWLPzFPeqBk", publishedAt: "2026-11-29", checkedAt: "2026-12-18" },
  { format: "tela-dividida", title: "Como fazer tela dividida no Edits (app gratuito de edição de vídeos do Instagram)", creator: "Suelen Camargo Comunicação e Marketing Digital", platform: "YouTube", url: "https://www.youtube.com/watch?v=POVC0M7qjeg", publishedAt: "2026-10-21", checkedAt: "2026-12-19" },
  { format: "tela-dividida", title: "Como fazer efeito de tela dividida com degrade usando Edits", creator: "Pucci Studio", platform: "YouTube", url: "https://www.youtube.com/watch?v=eEmma2EAdvg", publishedAt: "2026-08-08", checkedAt: "2026-12-19" },
  { format: "legendas-dinamicas", title: "Legendas DINÂMICAS de maneira SIMPLES usando o CapCut PRO", creator: "Iori Cortez", platform: "YouTube", url: "https://www.youtube.com/watch?v=7Sn6eiW7esw", publishedAt: "2026-07-26", checkedAt: "2026-12-19" },
  { format: "legendas-dinamicas", title: "Como DOMINAR o Estilo de Edição que mais VIRALIZA pelo CELULAR! (Tutorial completo no CapCut)", creator: "Arthur o Editor | CAPCUT", platform: "YouTube", url: "https://www.youtube.com/watch?v=rRDXYcDsgFg", publishedAt: "2026-09-15", checkedAt: "2026-12-19" },
  { format: "pov", title: "Pov: Você é empresário 😂", creator: "Elias Cavalieri", platform: "YouTube", url: "https://www.youtube.com/watch?v=5nvbF8xem8k", publishedAt: "2026-12-18", checkedAt: "2026-12-19" },
  { format: "cortes-rapidos", title: "Como usar JUMP CUT nas suas edições", creator: "Nicolle Valeriana", platform: "YouTube", url: "https://www.youtube.com/watch?v=MRFwmBu_u8s", publishedAt: "2026-09-02", checkedAt: "2026-12-19" },
  { format: "storytelling", title: "Ele pintou a esposa ANTES de conhecê-la 🎨💍", creator: "Por Trás da Tela", platform: "YouTube", url: "https://www.youtube.com/watch?v=q0LWsBDrXSk", publishedAt: "2026-12-11", checkedAt: "2026-12-19" },
  { format: "storytelling", title: "Sozinho na Lua, a noite vem pelo pra te engolir, é melhor ser rápido.", creator: "Um Lunático na Lua", platform: "YouTube", url: "https://www.youtube.com/watch?v=0nOp7ugKM3Y", publishedAt: "2026-12-12", checkedAt: "2026-12-19" },
  { format: "voice-over", title: "Por que o fundo do navio é vermelho?", creator: "Curiosidades Animimais", platform: "YouTube", url: "https://www.youtube.com/watch?v=GycoUjEmUBE", publishedAt: "2026-12-16", checkedAt: "2026-12-19" },
  { format: "voice-over", title: "A tampa da panela explica a água do submarino 🍲", creator: "Piece Comic Verse", platform: "YouTube", url: "https://www.youtube.com/watch?v=5qeeIEpxEMs", publishedAt: "2026-12-18", checkedAt: "2026-12-19" },
  { format: "quebra-expectativa", title: "The Most Unexpected Plot Twist Of All Time 😭🙏", creator: "Toontiful", platform: "YouTube", url: "https://www.youtube.com/watch?v=qT1BOzDw2eA", publishedAt: "2026-11-02", checkedAt: "2026-12-19" },
  { format: "satisfacao-visual", title: "Hydro Dipping", creator: "HTF-Wassertransferdruck", platform: "YouTube", url: "https://www.youtube.com/watch?v=TUxvSwEaCm4", publishedAt: "2026-12-18", checkedAt: "2026-12-19" },
  { format: "satisfacao-visual", title: "9 Minutes of Satisfying 3D Simulations Showcase", creator: "Blendy Craft", platform: "YouTube", url: "https://www.youtube.com/watch?v=QY81zmj__V0", publishedAt: "2026-11-28", checkedAt: "2026-12-19" },
  { format: "green-screen", title: "\"Eri, tu usa tela verde?\"", creator: "Eri", platform: "YouTube", url: "https://www.youtube.com/watch?v=g_JusrG3Qkw", publishedAt: "2026-07-23", checkedAt: "2026-12-22" },
  { format: "green-screen", title: "😱 ¡KATSEYE grabó esta escena DE VERDAD!", creator: "Kpop Queen", platform: "YouTube", url: "https://www.youtube.com/watch?v=_nagGAnKkjU", publishedAt: "2026-10-20", checkedAt: "2026-12-22" },
  { format: "green-screen", title: "15 Pro Editing Techniques You Can Do in Free CapCut", creator: "Matt Loui", platform: "YouTube", url: "https://www.youtube.com/watch?v=m-pKiIE2UH4", publishedAt: "2026-09-10", checkedAt: "2026-12-22" },
  { format: "pov", title: "pov: quando eu tento fazer uma trend", creator: "MC K-12", platform: "YouTube", url: "https://www.youtube.com/watch?v=uTqhfOeGasc", publishedAt: "2026-12-05", checkedAt: "2026-12-22" },
  { format: "pov", title: "POV: PESSOAS QUE NÃO GOSTAM DE TOMATE 😹 KKKKK", creator: "MoriMura", platform: "YouTube", url: "https://www.youtube.com/watch?v=ruNh1rDrRD4", publishedAt: "2026-07-05", checkedAt: "2026-12-22" },
  { format: "cortes-rapidos", title: "Visual Technique: Stutter/Jump Cut/Slow Motion/Speed Ramp", creator: "genery", platform: "YouTube", url: "https://www.youtube.com/watch?v=TM-GBnt3If8", publishedAt: "2026-12-21", checkedAt: "2026-12-22" },
  { format: "cortes-rapidos", title: "ALL Types of Cuts in AI Filmmaking | Full Showcase and Tutorial", creator: "Dom the AI Tutor", platform: "YouTube", url: "https://www.youtube.com/watch?v=BhTVMxnqRZo", publishedAt: "2026-09-07", checkedAt: "2026-12-22" },
  { format: "quebra-expectativa", title: "Reviravolta Inesperada", creator: "Pathy Amorim", platform: "YouTube", url: "https://www.youtube.com/watch?v=PK8PTtTIPTI", publishedAt: "2026-10-02", checkedAt: "2026-12-22" },
  { format: "quebra-expectativa", title: "Ele Caiu na Própria Armadilha 😂💀", creator: "His story fens", platform: "YouTube", url: "https://www.youtube.com/watch?v=7xNCiN8TE2s", publishedAt: "2026-10-06", checkedAt: "2026-12-22" },
  { format: "microdocumentario", title: "DUCKJAY: O RECOMEÇO — A História do EP Intrusivo | Mini Documentário", creator: "Love Rap OFFICIAL", platform: "YouTube", url: "https://www.youtube.com/watch?v=Q6PW-KH7ekw", publishedAt: "2026-12-13", checkedAt: "2026-12-22" },
  { format: "microdocumentario", title: "Animes cada vez mais curtos, esperas cada vez mais longas | Minidocumentário", creator: "idublagem", platform: "YouTube", url: "https://www.youtube.com/watch?v=C61kFN550l4", publishedAt: "2026-11-30", checkedAt: "2026-12-22" },
  { format: "tela-dividida", title: "Crie Vídeos Estilo React e Tela Dividida: Guia Completo!", creator: "Caio Parizotto", platform: "YouTube", url: "https://www.youtube.com/watch?v=8M8R793FlxY", publishedAt: "2026-09-23", checkedAt: "2026-12-22" },
  { format: "legendas-dinamicas", title: "Make This VIRAL Caption Style in CapCut", creator: "Patrik Key", platform: "YouTube", url: "https://www.youtube.com/watch?v=3yQN5RqdZ4U", publishedAt: "2026-07-18", checkedAt: "2026-12-22" },
  { format: "storytelling", title: "Nesse mundo, você só vive enquanto falam o seu nome 🗣️ | Nesse Mundo #2", creator: "rtr", platform: "YouTube", url: "https://www.youtube.com/watch?v=eN6VCSo8V7g", publishedAt: "2026-11-01", checkedAt: "2026-12-22" },
  { format: "reacoes", title: "ER Doctor REACTS to Captain Clark Eating Clark in The Backrooms Movie", creator: "Doctor ER", platform: "YouTube", url: "https://www.youtube.com/watch?v=1NhCbNRsjeM", publishedAt: "2026-08-03", checkedAt: "2026-12-22" },
  { format: "antes-depois", title: "Da destruição ao sonho! 😱✨", creator: "Rankino", platform: "YouTube", url: "https://www.youtube.com/watch?v=3qw-pCC_VmQ", publishedAt: "2026-08-01", checkedAt: "2026-12-22" },
  { format: "voice-over", title: "A Tsar Bomba e as meias de náilon.", creator: "Isso não era pra você saber", platform: "YouTube", url: "https://www.youtube.com/watch?v=e81YK2rvcfw", publishedAt: "2026-12-19", checkedAt: "2026-12-22" },
  { format: "satisfacao-visual", title: "Butter ASMR 🫧 which one sound the best? 💖", creator: "Lisa", platform: "YouTube", url: "https://www.youtube.com/watch?v=Cyp4HMN8qqI", publishedAt: "2026-08-20", checkedAt: "2026-12-22" },
];

export const RECENT_MONTHS = 6;

/** Day the reference stops being recent: six months after publication. */
export function recentUntil(publishedAt: string): number {
  const [y, m, d] = publishedAt.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1 + RECENT_MONTHS, d, 23, 59, 59);
}

/** References of a format published in the last six months, newest first. */
export function recentReferences(format: string, now: number, list: Reference[] = REFERENCES): Reference[] {
  return list
    .filter((r) => r.format === format && Date.parse(`${r.publishedAt}T00:00:00Z`) <= now && now <= recentUntil(r.publishedAt))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
