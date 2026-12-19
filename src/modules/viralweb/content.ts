/**
 * The Viral Web: material para aprender como as pessoas consomem conteúdo.
 * Não avalia vídeos, não dá nota e não promete alcance (ADR 0011).
 */

export type DimensionId =
  | "atencao"
  | "curiosidade"
  | "emocao"
  | "identificacao"
  | "retencao"
  | "valor"
  | "compartilhamento"
  | "participacao";

export interface Dimension {
  id: DimensionId;
  name: string;
  question: string;
  /** O que acontece com quem assiste. */
  explain: string;
  examples: string[];
  apply: string[];
  /** Onde costuma dar errado. */
  care: string;
}

export const DIMENSIONS: Dimension[] = [
  {
    id: "atencao",
    name: "Atenção",
    question: "O que faz alguém parar de rolar a tela?",
    explain:
      "No feed, a pessoa decide em um ou dois segundos se fica. Ela ainda não sabe do que o vídeo trata: reage ao que vê e ouve primeiro, como movimento, um rosto, um contraste ou uma frase que corta o automático.",
    examples: [
      "Começar no meio da ação: a massa já caindo na bancada, não a apresentação.",
      "Uma frase na tela que contraria o esperado: \"Parei de lavar o arroz\".",
      "Um objeto ou resultado estranho no primeiro quadro, que pede explicação.",
    ],
    apply: [
      "Olhe só o primeiro segundo, sem som: dá para entender que algo está acontecendo?",
      "Corte a introdução. Comece pela parte mais visual e explique depois.",
      "Use texto na tela para quem assiste sem som.",
    ],
    care: "Chamar atenção com algo que o vídeo não entrega gera frustração. A pessoa para, percebe a isca e vai embora.",
  },
  {
    id: "curiosidade",
    name: "Curiosidade",
    question: "O que faz alguém querer descobrir o que acontece depois?",
    explain:
      "Curiosidade é a distância entre o que a pessoa já sabe e o que ela quer saber. Quando o vídeo abre uma pergunta e deixa a resposta para mais adiante, assistir vira a forma de fechar essa lacuna.",
    examples: [
      "\"Testei as três marcas. A mais barata me surpreendeu.\"",
      "Mostrar o resultado final e voltar para mostrar como se chegou nele.",
      "Uma contagem que organiza a espera: \"o terceiro erro é o que mais vejo\".",
    ],
    apply: [
      "Escreva a pergunta que o seu vídeo responde e faça ela aparecer cedo.",
      "Guarde a resposta mais interessante para depois, mas entregue de verdade.",
      "Abra perguntas menores ao longo do vídeo, uma por vez.",
    ],
    care: "Uma pergunta aberta que nunca fecha é sentida como enganação e cansa o público com o tempo.",
  },
  {
    id: "emocao",
    name: "Emoção",
    question: "O que faz alguém sentir alguma coisa?",
    explain:
      "As pessoas lembram melhor do que sentiram do que do que ouviram. Riso, surpresa, alívio, raiva, saudade ou admiração deixam o conteúdo marcado e dão vontade de reagir.",
    examples: [
      "Uma história pessoal curta com um momento de virada.",
      "O exagero cômico de uma situação que todo mundo já viveu.",
      "O antes e depois de alguém que se esforçou muito por algo.",
    ],
    apply: [
      "Decida qual sentimento você quer provocar antes de gravar.",
      "Mostre a reação no rosto, na voz e no ritmo, não só no texto.",
      "Use música e silêncio a favor do sentimento, não por hábito.",
    ],
    care: "Emoção forçada, como drama fabricado ou indignação sem motivo, desgasta a confiança no criador.",
  },
  {
    id: "identificacao",
    name: "Identificação",
    question: "O que faz alguém se reconhecer no conteúdo?",
    explain:
      "Quando a pessoa pensa \"isso sou eu\" ou \"isso é a minha mãe\", o vídeo deixa de ser sobre o criador e passa a ser sobre ela. A identificação vem de detalhes específicos, não de frases genéricas.",
    examples: [
      "\"Quem trabalha de casa às 15h:\", seguido de uma cena precisa e reconhecível.",
      "O vocabulário, os objetos e os problemas reais do seu nicho.",
      "Admitir um erro comum que o público também comete.",
    ],
    apply: [
      "Releia o perfil do seu público: quais situações ele vive toda semana?",
      "Troque o \"todo mundo\" por um detalhe que só quem vive aquilo conhece.",
      "Fale como o seu público fala, não como um anúncio.",
    ],
    care: "Estereótipos e generalizações afastam quem não se vê neles e podem ofender.",
  },
  {
    id: "retencao",
    name: "Retenção",
    question: "O que dá motivos para continuar assistindo?",
    explain:
      "Cada segundo é uma nova decisão de ficar. As pessoas continuam quando sentem progresso, como um passo a mais, uma informação nova ou uma mudança de cena, e saem quando o vídeo parece repetir o que já disse.",
    examples: [
      "Cortar pausas e repetições: cada frase leva a algo novo.",
      "Mudar o enquadramento ou o elemento visual quando o assunto muda.",
      "Dizer o que vem a seguir: \"agora a parte que ninguém mostra\".",
    ],
    apply: [
      "Assista ao seu vídeo como quem não te conhece e marque onde você se distrai.",
      "Para cada trecho, pergunte o que ele acrescenta. Sem resposta, corte.",
      "Organize em etapas claras, para a pessoa saber onde está.",
    ],
    care: "Cortes frenéticos sem conteúdo cansam. Ritmo serve à ideia, não substitui a ideia.",
  },
  {
    id: "valor",
    name: "Valor",
    question: "O que faz alguém considerar o conteúdo útil ou memorável?",
    explain:
      "No fim, a pessoa se pergunta se valeu o tempo. Valor pode ser aprender algo, resolver um problema, ver de outro jeito ou simplesmente se divertir muito. O que é útil costuma ser salvo e revisto.",
    examples: [
      "Um passo a passo que funciona na primeira tentativa.",
      "Um dado ou comparação que muda a forma de decidir algo.",
      "Uma frase final que resume a ideia e fica na cabeça.",
    ],
    apply: [
      "Escreva em uma frase o que a pessoa leva ao terminar o vídeo.",
      "Prefira um ponto bem explicado a cinco pontos apressados.",
      "Confira os fatos. Valor depende de confiança.",
    ],
    care: "Prometer \"o segredo\" e entregar o óbvio ensina o público a não confiar nos seus próximos vídeos.",
  },
  {
    id: "compartilhamento",
    name: "Compartilhamento",
    question: "O que faz alguém querer enviar o vídeo para outra pessoa?",
    explain:
      "As pessoas compartilham para dizer algo sobre si ou sobre a relação com quem recebe: \"isso é a gente\", \"isso vai te ajudar\", \"olha que absurdo\". O vídeo vira uma mensagem entre duas pessoas.",
    examples: [
      "Um conteúdo que descreve um tipo de amigo, casal ou família.",
      "Uma dica que resolve o problema de alguém que a pessoa conhece.",
      "Algo tão surpreendente que ela quer ver a reação do outro.",
    ],
    apply: [
      "Imagine para quem o seu espectador mandaria o vídeo e por quê.",
      "Deixe a mensagem clara o bastante para funcionar sem explicação.",
      "Pense em vídeos que façam sentido também fora do seu perfil.",
    ],
    care: "Pedir \"compartilhe\" não cria o motivo para compartilhar. O motivo precisa estar no conteúdo.",
  },
  {
    id: "participacao",
    name: "Participação",
    question: "O que faz alguém querer interagir?",
    explain:
      "Comentar, responder, salvar ou fazer a sua própria versão acontece quando a pessoa tem algo a dizer: uma opinião, uma experiência, uma dúvida ou uma resposta a um desafio.",
    examples: [
      "Uma pergunta específica que todos sabem responder: \"qual foi o seu primeiro celular?\"",
      "Uma escolha entre duas opções defensáveis.",
      "Um formato fácil de copiar, que convida a pessoa a tentar também.",
    ],
    apply: [
      "Termine com uma pergunta concreta em vez de \"comenta aí\".",
      "Responda aos comentários. Conversa puxa mais conversa.",
      "Use os comentários como fonte de ideias para os próximos vídeos.",
    ],
    care: "Provocar brigas para ganhar comentários atrai um público que você talvez não queira.",
  },
];

/** Perguntas da intenção criativa, com um exemplo de resposta. */
export const INTENT: { question: string; why: string; example: string }[] = [
  {
    question: "Por que estou criando este vídeo?",
    why: "Um motivo claro guia cada escolha de gravação e de edição. Sem ele, o vídeo tenta fazer tudo e não faz nada direito.",
    example: "Ensinar a fazer pão sem sova, porque é a dúvida que mais recebo.",
  },
  {
    question: "Para quem estou criando?",
    why: "Falar com alguém específico deixa o vídeo mais preciso. Quem está fora desse público também percebe quando um conteúdo tem um destinatário claro.",
    example: "Para quem nunca fez pão e tem medo de errar.",
  },
  {
    question: "O que quero provocar em quem assistir?",
    why: "Sentir, aprender, rir, decidir ou agir. A resposta escolhe o tom, o ritmo e o final.",
    example: "Coragem de tentar no fim de semana.",
  },
  {
    question: "Por que alguém deveria dedicar seu tempo a esse conteúdo?",
    why: "O tempo de quem assiste é o que você está pedindo. Responda com honestidade o que essa pessoa ganha em troca.",
    example: "Em um minuto ela sabe o método inteiro, sem equipamento.",
  },
];

export interface Format {
  id: string;
  name: string;
  how: string;
  when: string[];
  care: string;
  /** Dimensões que o formato costuma trabalhar mais. */
  dims: DimensionId[];
}

export const FORMATS: Format[] = [
  {
    id: "tela-dividida",
    name: "Tela dividida: criador + conteúdo",
    how: "A tela é dividida em duas partes: numa, o conteúdo (um vídeo, um site, um jogo); na outra, o rosto de quem comenta. Quem assiste acompanha as duas coisas ao mesmo tempo.",
    when: ["Comentar notícias, tendências ou vídeos de outras pessoas", "Explicar algo que está na tela", "Reagir a resultados ao vivo"],
    care: "Use só conteúdo que você pode mostrar: comentário e crítica são diferentes de repostar o vídeo de alguém inteiro.",
    dims: ["atencao", "identificacao", "participacao"],
  },
  {
    id: "legendas-dinamicas",
    name: "Legendas dinâmicas",
    how: "As palavras aparecem no ritmo da fala, com destaque na palavra dita naquele momento. O vídeo funciona sem som e o olhar fica preso ao texto.",
    when: ["Vídeos falados para quem assiste sem som", "Destacar números e palavras-chave", "Conteúdo de opinião ou explicação"],
    care: "Legenda demais em cima do rosto ou com erros de transcrição atrapalha a leitura.",
    dims: ["atencao", "retencao"],
  },
  {
    id: "pov",
    name: "POV intencional",
    how: "A câmera assume o ponto de vista de alguém (\"POV: você é o cliente...\"). Quem assiste entra na cena no lugar de um personagem.",
    when: ["Situações do dia a dia que o público vive", "Humor sobre profissões e rotinas", "Mostrar uma experiência de dentro"],
    care: "O POV funciona quando a situação é específica. \"POV: você é feliz\" não coloca ninguém em lugar nenhum.",
    dims: ["identificacao", "emocao", "compartilhamento"],
  },
  {
    id: "cortes-rapidos",
    name: "Cortes rápidos",
    how: "Planos curtos e trocas frequentes de imagem tiram pausas e repetições. A informação chega em sequência, sem tempo morto.",
    when: ["Montagens de processo", "Listas e dicas em sequência", "Viagens e rotinas resumidas"],
    care: "Corte rápido demais em assunto difícil impede o entendimento. Desacelere onde a ideia pede.",
    dims: ["retencao", "atencao"],
  },
  {
    id: "storytelling",
    name: "Storytelling",
    how: "O conteúdo é contado como história: situação, conflito, virada e desfecho. A pessoa fica para saber como termina.",
    when: ["Experiências pessoais", "Casos de clientes ou alunos", "Explicar por que algo importa"],
    care: "Histórias longas demais no começo perdem quem ainda não decidiu ficar. Entre pelo conflito.",
    dims: ["emocao", "curiosidade", "retencao"],
  },
  {
    id: "green-screen",
    name: "Green screen",
    how: "O criador aparece na frente de uma imagem, print ou página, como se apresentasse algo atrás dele. Une rosto e prova visual no mesmo quadro.",
    when: ["Comentar uma manchete, post ou gráfico", "Mostrar referências enquanto explica", "Responder a uma pergunta mostrando a fonte"],
    care: "Mostre a fonte por tempo suficiente para ser lida e com permissão de uso quando necessário.",
    dims: ["valor", "atencao", "identificacao"],
  },
  {
    id: "reacoes",
    name: "Reações e comentários",
    how: "O criador reage a algo em tempo real e acrescenta a própria opinião, experiência ou conhecimento. O valor está no que é acrescentado.",
    when: ["Analisar algo do seu nicho com conhecimento", "Responder a comentários do público", "Comparar sua experiência com o que foi mostrado"],
    care: "Reação sem contribuição é só o conteúdo de outra pessoa. Acrescente algo e respeite os direitos de quem criou.",
    dims: ["identificacao", "participacao", "emocao"],
  },
  {
    id: "antes-depois",
    name: "Antes e depois",
    how: "Mostra o estado inicial e o final, com ou sem o processo no meio. A diferença entre os dois é o gancho e a recompensa.",
    when: ["Reformas, organização e limpeza", "Edição, design e maquiagem", "Evolução ao longo de meses"],
    care: "Antes e depois maquiado ou com condições diferentes de luz e ângulo engana e é percebido.",
    dims: ["curiosidade", "valor", "emocao"],
  },
  {
    id: "desafios",
    name: "Desafios e experimentos",
    how: "Uma pergunta é testada na prática: \"e se eu fizer X por 7 dias?\". O resultado é desconhecido até o fim.",
    when: ["Testar produtos, métodos ou mitos", "Séries com acompanhamento", "Comparações justas entre opções"],
    care: "Nada de desafio perigoso para você ou para quem copiar. Mostre o método para o resultado ser confiável.",
    dims: ["curiosidade", "retencao", "participacao"],
  },
  {
    id: "tutoriais",
    name: "Tutoriais visuais",
    how: "Ensina um passo a passo mostrando as mãos, a tela ou o objeto, com cada etapa clara. Quem assiste consegue repetir.",
    when: ["Receitas, ferramentas e técnicas", "Atalhos de programas", "Montagem, conserto e cuidados"],
    care: "Pular um passo \"óbvio\" é o que mais faz um tutorial falhar. Teste com quem nunca fez.",
    dims: ["valor", "retencao", "compartilhamento"],
  },
  {
    id: "voice-over",
    name: "Voice-over com B-roll",
    how: "A voz conta ou explica, enquanto imagens de apoio (B-roll) ilustram o que está sendo dito. O criador não precisa aparecer.",
    when: ["Explicações e curiosidades", "Criadores que preferem não mostrar o rosto", "Resumos de viagens e eventos"],
    care: "Imagens que não combinam com a fala distraem. Cada imagem deve mostrar o que a voz diz.",
    dims: ["valor", "retencao", "curiosidade"],
  },
  {
    id: "comparacoes",
    name: "Comparações",
    how: "Duas ou mais opções lado a lado com os mesmos critérios. A pessoa decide junto com o criador.",
    when: ["Produtos e serviços", "Métodos diferentes para o mesmo resultado", "Mitos contra fatos"],
    care: "Use critérios iguais para todos e diga se algo é patrocinado.",
    dims: ["valor", "curiosidade", "participacao"],
  },
  {
    id: "quebra-expectativa",
    name: "Quebra de expectativa",
    how: "O vídeo constrói uma expectativa e a vira de repente. A surpresa produz riso, espanto ou um novo ponto de vista.",
    when: ["Humor", "Revelações e plot twists", "Desmentir uma crença comum"],
    care: "A virada precisa fazer sentido quando revista. Aleatória, ela parece só confusão.",
    dims: ["emocao", "atencao", "compartilhamento"],
  },
  {
    id: "microdocumentario",
    name: "Microdocumentários",
    how: "Um tema real investigado em poucos minutos, com narração, imagens, dados e às vezes entrevistas. Profundidade em formato curto.",
    when: ["Histórias de lugares, marcas e pessoas", "Explicar como algo funciona por dentro", "Temas do seu nicho com pesquisa"],
    care: "Fatos precisam de fontes. Diga de onde vêm os dados e separe fato de opinião.",
    dims: ["valor", "curiosidade", "retencao"],
  },
  {
    id: "satisfacao-visual",
    name: "Conteúdos de satisfação visual",
    how: "Movimentos, texturas e sons agradáveis de acompanhar, como cortar, limpar, encaixar ou restaurar. O prazer está em assistir o processo.",
    when: ["Artesanato e restauração", "Culinária e confeitaria", "Organização e limpeza"],
    care: "Funciona pelo cuidado com imagem e som. Áudio ruim ou luz fraca anulam o efeito.",
    dims: ["atencao", "retencao", "emocao"],
  },
];

export const dimensionById = (id: DimensionId) => DIMENSIONS.find((d) => d.id === id)!;
