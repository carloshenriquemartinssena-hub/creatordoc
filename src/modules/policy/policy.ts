/**
 * Usage policies and content disclaimer (update plan §13). Transparency, not a
 * shield: accepting it is recorded locally with its version and date, and a new
 * version asks for one new reading — never a recurring popup.
 * Mirror any change in docs/legal/AVISO-DE-USO.md and bump the version.
 */
export const POLICY_VERSION = "2026-12";

export interface PolicySection {
  title: string;
  items: string[];
}

export const POLICY_SUMMARY =
  "O IMUNIXX ajuda você a organizar, revisar e decidir. Ele não promete resultados e não envia nada para fora do seu computador sem você pedir.";

/** The notice in three sentences, for the first start; the full text is one tap away. */
export const POLICY_SHORT = [
  "O IMUNIXX ajuda você a organizar, revisar e decidir; ele não promete visualizações, seguidores nem resultados.",
  "Seus dados ficam com você: nada sai do aparelho sem você pedir, e antes de usar uma IA externa você vê o que vai ser enviado.",
  "Você responde pelo que publica, como direitos autorais, publicidade e as regras de cada rede.",
];

export const POLICY_SECTIONS: PolicySection[] = [
  {
    title: "O que o IMUNIXX faz",
    items: [
      "Organiza, analisa e apoia as suas decisões sobre conteúdo.",
      "Não garante visualizações, alcance, seguidores, receita, aprovação de conteúdo ou desempenho nos algoritmos de nenhuma plataforma.",
    ],
  },
  {
    title: "Análises e recomendações",
    items: [
      "Revisões, critérios e pontuações são avaliações internas do IMUNIXX, com metodologia descrita no próprio relatório. Podem conter erros ou ficar desatualizadas.",
      "Regras das plataformas mudam. Antes de publicar, confira os limites na própria plataforma.",
      "Sugestões subjetivas são opiniões. Você decide o que aplicar.",
    ],
  },
  {
    title: "Personas simuladas",
    items: [
      "As personas são perfis escritos por você e as reações delas são simulações feitas por uma IA que você conectou.",
      "Não são pesquisas, entrevistas, dados demográficos verificados nem opiniões de pessoas reais.",
    ],
  },
  {
    title: "Sua responsabilidade",
    items: [
      "Você responde pelo que publica: direitos autorais e licenças (músicas, imagens, vídeos de terceiros), veracidade das informações, identificação de publicidade e parcerias, e as regras de cada plataforma.",
    ],
  },
  {
    title: "Plataformas",
    items: [
      "YouTube, TikTok e Instagram são serviços independentes e marcas dos seus donos. O IMUNIXX não é afiliado, patrocinado nem aprovado por eles.",
    ],
  },
  {
    title: "Seus dados",
    items: [
      "Tudo fica neste computador. O IMUNIXX não tem servidor recebendo o seu conteúdo e não usa nada seu para treinar modelos de IA.",
      "Se você conectar uma IA externa, o IMUNIXX mostra o que vai ser enviado antes do primeiro envio. O que você enviar vai para o provedor escolhido e segue os termos e a política de privacidade dele, que pode cobrar pelo uso.",
      "Chaves e acessos de IA ficam no cofre do sistema (Windows ou Android Keystore), nunca no banco de dados do aplicativo.",
    ],
  },
  {
    title: "Mudanças neste aviso",
    items: ["Se este aviso mudar, o IMUNIXX mostra a nova versão uma vez para você ler de novo."],
  },
];

export interface PolicyAcceptance {
  version: string;
  at: number;
}

export function policyAccepted(value: PolicyAcceptance | null): boolean {
  return value?.version === POLICY_VERSION;
}
