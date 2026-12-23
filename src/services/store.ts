/**
 * The IMUNIXX Store (0.12): optional extra features, decided by the product
 * owner on 23/12/2026 (docs/adr/0019-loja.md). For now it is a showcase only:
 * nothing is sold and every item is marked "Em breve" until it exists and a
 * way to pay is chosen. Prices are in cents (BRL) and never repeat.
 */
export type StoreCategory = "script" | "visual" | "reach" | "plan" | "growth" | "studio";

export const STORE_CATEGORIES: { id: StoreCategory; label: string; color: string }[] = [
  { id: "script", label: "Roteiro e gancho", color: "#f5b83d" },
  { id: "visual", label: "Capa e visual", color: "#6489e3" },
  { id: "reach", label: "Legenda e alcance", color: "#43a074" },
  { id: "plan", label: "Planejamento", color: "#b48ef0" },
  { id: "growth", label: "Análise e crescimento", color: "#1ea6ab" },
  { id: "studio", label: "Gravação e produtividade", color: "#f0524a" },
];

/** Name of a lucide icon drawn on the product image (see StoreArt). */
export type StoreIcon =
  | "anchor" | "zap" | "feather" | "repeat" | "messages" | "mic" | "book" | "drama" | "list" | "quote"
  | "image" | "palette" | "type" | "layers" | "crop" | "frame" | "sparkles" | "sun" | "grid" | "badge"
  | "hash" | "search" | "globe" | "message" | "link" | "pen" | "megaphone" | "tags" | "languages" | "smile"
  | "calendar" | "map" | "target" | "flag" | "clock" | "route" | "trophy" | "gift" | "compass" | "flame"
  | "chart" | "trending" | "pie" | "eye" | "users" | "radar" | "lightbulb" | "scale" | "medal" | "activity"
  | "video" | "camera" | "scroll" | "timer" | "scissors" | "folder" | "bell" | "check" | "keyboard" | "moon";

export interface StoreItem {
  id: string;
  category: StoreCategory;
  icon: StoreIcon;
  title: string;
  /** What it does, in one or two short sentences. */
  description: string;
  /** Who gets the most out of it. */
  idealFor: string;
  priceCents: number;
}

type Row = [string, StoreCategory, StoreIcon, string, string, string, number];

const ROWS: Row[] = [
  // Roteiro e gancho
  ["hook-lab", "script", "anchor", "Laboratório de ganchos", "Gera 10 aberturas diferentes para o mesmo vídeo e mostra qual estilo segura mais nos primeiros 3 segundos.", "Quem perde público logo no começo do vídeo.", 990],
  ["script-90s", "script", "zap", "Roteiro de 90 segundos", "Transforma uma ideia em roteiro de vídeo curto com gancho, desenvolvimento e chamada final, no tempo certo.", "Quem faz Reels, Shorts e TikTok.", 790],
  ["storytelling", "script", "feather", "Estrutura de storytelling", "Monta o roteiro em começo, conflito e virada, para o público assistir até o fim.", "Quem conta histórias, vlogs e bastidores.", 1190],
  ["repurpose", "script", "repeat", "Um vídeo, cinco formatos", "Reaproveita um roteiro longo em versões para Shorts, carrossel, legenda e post de texto.", "Quem quer postar mais sem gravar mais.", 1290],
  ["comment-reply", "script", "messages", "Roteiro a partir de comentários", "Cola um comentário do público e recebe um roteiro de vídeo-resposta pronto para gravar.", "Quem quer engajar com a própria audiência.", 590],
  ["podcast-cuts", "script", "mic", "Pauta de podcast e cortes", "Organiza a pauta do episódio e marca os trechos com mais chance de virar corte.", "Podcasters e quem faz lives longas.", 1390],
  ["tutorial-builder", "script", "book", "Roteiro de tutorial", "Passo a passo didático com avisos de erro comum, ideal para ensinar sem enrolar.", "Criadores de conteúdo educativo.", 690],
  ["humor-pack", "script", "drama", "Fórmulas de humor", "Estruturas de esquete, expectativa x realidade e POV adaptadas ao seu nicho.", "Quem quer leveza e compartilhamento.", 449],
  ["listicle", "script", "list", "Vídeo em lista", "Roteiros no formato \"5 coisas que...\" com ordem pensada para segurar até o último item.", "Quem quer formato rápido de produzir.", 349],
  ["cta-bank", "script", "quote", "Banco de chamadas para ação", "Mais de 100 finais de vídeo que pedem seguir, comentar ou salvar sem parecer forçado.", "Quem esquece ou erra a chamada final.", 299],
  // Capa e visual
  ["thumb-studio", "visual", "image", "Estúdio de capas", "Modelos de capa por nicho com área de texto, contraste e rosto no lugar certo.", "Quem faz vídeos longos no YouTube.", 1490],
  ["brand-kit", "visual", "palette", "Kit de identidade visual", "Define suas cores, fontes e estilo uma vez e aplica em todas as capas e carrosséis.", "Quem quer um perfil reconhecível.", 1090],
  ["title-on-cover", "visual", "type", "Texto de capa que chama", "Sugere 3 a 5 palavras para a capa que completam o título sem repetir.", "Quem escreve demais na miniatura.", 399],
  ["carousel-pro", "visual", "layers", "Carrossel profissional", "Mais 30 modelos de carrossel com capa, desenvolvimento e slide final de salvar.", "Quem posta carrosséis no Instagram.", 940],
  ["safe-zones", "visual", "crop", "Zonas seguras por rede", "Mostra onde a interface do TikTok, Reels e Shorts cobre o seu vídeo e a sua capa.", "Quem já teve texto cortado pela tela.", 330],
  ["frame-templates", "visual", "frame", "Molduras e destaques", "Molduras, setas e marcações para destacar partes da tela em vídeos e capas.", "Quem faz reviews e tutoriais.", 490],
  ["cover-ab", "visual", "sparkles", "Comparador de capas", "Coloca duas capas lado a lado e aponta legibilidade, contraste e foco de cada uma.", "Quem testa várias miniaturas.", 870],
  ["light-guide", "visual", "sun", "Guia de luz e cenário", "Checklist visual de iluminação e fundo para gravar com o que você tem em casa.", "Quem está começando a gravar.", 379],
  ["feed-planner", "visual", "grid", "Organizador de feed", "Mostra como o seu perfil vai ficar com os próximos posts, antes de publicar.", "Quem cuida da estética do Instagram.", 689],
  ["badge-stickers", "visual", "badge", "Selos e adesivos", "Selos de \"novo\", \"parte 2\", \"série\" e outros para capas e vídeos.", "Quem faz séries e conteúdo recorrente.", 419],
  // Legenda e alcance
  ["hashtag-sets", "reach", "hash", "Conjuntos de hashtags", "Grupos de hashtags por nicho e tamanho, para não repetir sempre as mesmas.", "Quem copia as mesmas tags em todo post.", 459],
  ["seo-youtube", "reach", "search", "SEO para YouTube", "Sugere título, descrição e palavras-chave para o vídeo ser encontrado na busca.", "Quem quer visualizações que duram meses.", 1250],
  ["bilingual", "reach", "globe", "Legenda bilíngue", "Gera a versão da legenda em inglês ou espanhol para alcançar outros países.", "Quem quer público fora do Brasil.", 800],
  ["caption-styles", "reach", "message", "Estilos de legenda", "A mesma legenda em tom engraçado, direto, inspirador ou técnico, para escolher.", "Quem trava na hora de escrever.", 520],
  ["bio-link", "reach", "link", "Bio que converte", "Escreve a sua bio e organiza o link na bio para quem chega virar seguidor.", "Quem recebe visitas mas poucos seguidores.", 640],
  ["first-comment", "reach", "pen", "Comentário fixado", "Sugere o primeiro comentário para fixar e puxar a conversa no seu post.", "Quem quer mais comentários.", 319],
  ["launch-pack", "reach", "megaphone", "Kit de lançamento", "Sequência de posts e stories para lançar um produto, curso ou série.", "Quem vai lançar algo em breve.", 1480],
  ["keywords-niche", "reach", "tags", "Palavras do seu nicho", "Lista as palavras que o seu público usa para buscar, para usar em títulos e falas.", "Quem quer falar a língua do público.", 730],
  ["subtitle-pack", "reach", "languages", "Legendas na tela", "Estilos de legenda animada para vídeo curto, legíveis e dentro da zona segura.", "Quem grava falando para a câmera.", 980],
  ["emoji-tone", "reach", "smile", "Tom e emojis certos", "Ajusta a quantidade de emojis e o tom da legenda ao estilo do seu perfil.", "Quem quer legenda com a sua cara.", 579],
  // Planejamento
  ["calendar-30", "plan", "calendar", "Calendário de 30 dias", "Um mês de pautas para o seu nicho, já distribuídas no calendário do app.", "Quem não sabe o que postar amanhã.", 1150],
  ["season-map", "plan", "map", "Mapa de datas do ano", "Datas comemorativas e sazonais do Brasil que combinam com o seu nicho.", "Quem quer aproveitar datas especiais.", 560],
  ["goals-pro", "plan", "target", "Metas avançadas", "Metas de seguidores, publicações e horas de gravação com acompanhamento semanal.", "Quem gosta de números e metas.", 670],
  ["series-planner", "plan", "flag", "Planejador de séries", "Planeja séries de episódios com gancho entre um vídeo e outro.", "Quem quer o público voltando sempre.", 880],
  ["batch-day", "plan", "clock", "Dia de gravação em lote", "Organiza um dia para gravar vários vídeos de uma vez, com ordem de cenário e roupa.", "Quem tem pouco tempo na semana.", 600],
  ["funnel", "plan", "route", "Funil de conteúdo", "Equilibra posts para atrair, conectar e vender, para crescer sem só vender.", "Quem quer viver de conteúdo.", 1340],
  ["challenge-30", "plan", "trophy", "Desafio de 30 dias", "Um post por dia durante 30 dias, com pauta e lembrete diário no app.", "Quem quer criar o hábito de postar.", 750],
  ["collab-planner", "plan", "gift", "Planejador de collabs", "Organiza parcerias com outros criadores: ideia, divisão de tarefas e datas.", "Quem quer crescer junto com outros.", 840],
  ["niche-finder", "plan", "compass", "Descobridor de nicho", "Perguntas guiadas para achar o seu nicho e os subtemas com mais espaço.", "Quem ainda está decidindo o assunto.", 470],
  ["trend-slots", "plan", "flame", "Espaço para tendências", "Reserva espaços no calendário para tendências, sem bagunçar o planejamento.", "Quem quer pegar tendências sem perder o ritmo.", 429],
  // Análise e crescimento
  ["monthly-report", "growth", "chart", "Relatório mensal em PDF", "Um relatório bonito do seu mês: publicações, resultados e o que melhorar.", "Quem apresenta resultados a marcas.", 1400],
  ["growth-curve", "growth", "trending", "Curva de crescimento", "Mostra se o seu ritmo de postagem está acompanhando o crescimento que você quer.", "Quem quer saber se está no caminho.", 920],
  ["format-mix", "growth", "pie", "Mistura de formatos", "Compara os resultados dos seus vídeos curtos, longos e carrosséis importados.", "Quem não sabe qual formato rende mais.", 610],
  ["retention-notes", "growth", "eye", "Notas de retenção", "Anota onde o público saiu em cada vídeo e encontra padrões entre eles.", "Quem quer vídeos assistidos até o fim.", 1060],
  ["audience-persona", "growth", "users", "Personas do público", "Cria perfis detalhados do seu público para testar ideias antes de gravar.", "Quem quer conhecer melhor quem assiste.", 960],
  ["competitor-board", "growth", "radar", "Quadro de referências", "Guarda criadores de referência e o que funciona com eles, para se inspirar.", "Quem estuda o próprio nicho.", 820],
  ["idea-score", "growth", "lightbulb", "Nota da ideia", "Avalia a ideia antes de gravar: clareza, novidade, gancho e encaixe no nicho.", "Quem tem muitas ideias e pouco tempo.", 710],
  ["media-kit", "growth", "scale", "Mídia kit para marcas", "Monta seu mídia kit com números, público e valores para fechar publis.", "Quem quer fechar a primeira parceria paga.", 1470],
  ["milestones", "growth", "medal", "Conquistas e marcos", "Medalhas por sequência, metas batidas e marcos do canal, para comemorar.", "Quem se motiva com conquistas.", 359],
  ["weekly-review", "growth", "activity", "Revisão da semana", "Toda segunda, um resumo do que deu certo e um foco para a semana nova.", "Quem quer melhorar um pouco por semana.", 540],
  // Gravação e produtividade
  ["teleprompter-pro", "studio", "video", "Teleprompter avançado", "Teleprompter com controle por voz, espelhamento e marcação de pausas.", "Quem grava falando para a câmera.", 1200],
  ["shot-list", "studio", "camera", "Lista de cenas", "Transforma o roteiro em lista de cenas e enquadramentos para gravar sem esquecer nada.", "Quem grava sozinho.", 630],
  ["script-reader", "studio", "scroll", "Leitor de roteiro no celular", "Mostra o roteiro grande e em partes no celular enquanto você grava no outro aparelho.", "Quem grava com dois aparelhos.", 480],
  ["focus-timer", "studio", "timer", "Temporizador de foco", "Sessões de edição e gravação cronometradas que entram sozinhas na sua produtividade.", "Quem se distrai editando.", 339],
  ["edit-checklist", "studio", "scissors", "Checklist de edição", "Lista do que revisar antes de exportar: corte, áudio, legenda, capa e música.", "Quem já postou vídeo com erro.", 389],
  ["asset-packs", "studio", "folder", "Organização de arquivos", "Pastas e nomes padrão para brutos, edições e capas, aplicados com um toque.", "Quem perde arquivos no computador.", 569],
  ["smart-reminders", "studio", "bell", "Lembretes inteligentes", "Avisos no melhor horário de postar e quando um conteúdo está parado há dias.", "Quem esquece de postar.", 499],
  ["publish-checklist", "studio", "check", "Checklist de publicação", "Confere título, capa, legenda, hashtags e horário antes de cada post.", "Quem quer nunca mais esquecer um detalhe.", 309],
  ["shortcuts-pro", "studio", "keyboard", "Atalhos avançados", "Atalhos de teclado personalizados para as ações que você mais usa.", "Quem usa o app no computador todo dia.", 369],
  ["night-mode", "studio", "moon", "Modo descanso", "Silencia avisos e esconde metas nos dias de folga, sem quebrar a sua sequência.", "Quem quer criar sem se esgotar.", 409],
];

export const STORE_ITEMS: StoreItem[] = ROWS.map(([id, category, icon, title, description, idealFor, priceCents]) => ({
  id,
  category,
  icon,
  title,
  description,
  idealFor,
  priceCents,
}));

export function priceLabel(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export const STORE_MIN_CENTS = 299;
export const STORE_MAX_CENTS = 1490;
