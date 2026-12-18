# ADR 0009 — Creator Preflight, Content Strategy, Experiments e Conexões de IA

Status: aceito (18/12/2026). O plano `IMUNIX_Plano_Completo_Nova_Atualizacao.pdf`
foi aprovado pelo responsável pelo produto, assim como os ajustes apresentados antes
da implementação.

## Contexto
A atualização 0.2.0 acrescenta o que acontece **antes** de publicar:
- revisar o conteúdo (Creator Preflight);
- planejar séries e enxergar lacunas do catálogo (Content Strategy);
- testar uma mudança de cada vez (Experiments).

Ela também traz a IA opcional, conectada pelo próprio usuário. Nada disso pode
contrariar as regras do produto:
- nada de função falsa ou número inventado;
- custo zero para o desenvolvedor;
- nunca apagar dados;
- mostrar o que sai antes de enviar a um provedor.

## Decisões

### 1. Dados (migração 0005)
- A migração só **acrescenta**: colunas com valor padrão e tabelas novas vazias.
  Por isso ela passa pelo backup automático pré-migração (ADR 0001) sem risco
  para dados antigos.
- O conteúdo ganha `script`, `duration_seconds` e `series_position`.
- `series` deixa de ser só um rótulo e vira um plano, com:
  - objetivo, público, plataforma e formato;
  - cadência de 1 a 90 dias;
  - status ativa, pausada ou concluída.
- Tabelas novas, todas sincronizáveis (UUIDv7, `version`, `device_id`, triggers de
  `sync_changes`) e com *soft delete*:
  - `preflight_reviews`;
  - `preflight_runs`;
  - `preflight_findings`;
  - `preflight_covers`;
  - `personas`;
  - `experiments`;
  - `experiment_results`.

### 2. Creator Preflight
- **Revisão, avaliações e achados.** Uma revisão é um assunto (conteúdo ou ideia)
  conferido para uma plataforma e um formato. Cada **avaliação** (run) congela:
  - o que foi lido;
  - a versão da metodologia (`METHODOLOGY`);
  - os achados.

  Um relatório antigo continua sendo lido com as regras com que foi feito.
- **Três tipos de achado**, sempre com evidência, motivo e ação:
  - *problema objetivo*: regra, limite ou campo obrigatório;
  - *oportunidade*: melhoria plausível;
  - *sugestão subjetiva*: gosto ou estilo, que pode ser dispensada.
- **Decisões que continuam valendo.** Um achado aplicado ou dispensado continua
  assim na avaliação seguinte, se a regra e o trecho forem os mesmos.
- **Aprovação.** Aprovar com problema objetivo aberto exige confirmação explícita.
  `approvedForPublishing` existe para o futuro Publisher.
- **Capas.** São analisadas no próprio computador (proporção, resolução, peso,
  contraste p2–p98, brilho, densidade de bordas). O arquivo original só é lido, e
  o banco guarda uma prévia pequena (até 400 kB).
- **Personas.** São descrições escritas pelo criador. A simulação só existe com
  IA conectada, é rotulada como simulação e não deixa a revisão "parcial".
- **Metodologia.** Critérios, limites e fontes estão em
  `docs/PREFLIGHT-METHODOLOGY.md`.

### 3. Content Strategy
- **Séries.** Episódios em ordem (botões ↑ e ↓) e ideias da série que ainda não
  viraram conteúdo. As **observações de continuidade** saem só do que está no banco:
  - cadência atrasada;
  - próximo episódio sem data;
  - ideias esperando;
  - ordem diferente das datas;
  - série pausada com episódio agendado.
- **Lacunas.**
  - Exigem catálogo mínimo (5 itens) e mostram a evidência.
  - São plataforma ou formato sem uso, nicho do perfil sem conteúdo, ideias
    acumuladas sem conversão, série parada e ideias aprovadas paradas.
  - "Dispensar" esconde a lacuna por 90 dias (`recommendation_feedback`).
  - O texto diz que é leitura do catálogo, não pesquisa de mercado.

### 4. Experiments
- Um experimento tem:
  - uma hipótese e **uma variável** (título, capa, gancho, duração, horário, formato,
    plataforma ou outra);
  - os conteúdos A e B, quando houver;
  - as métricas escolhidas **antes** de começar.
- Depois de iniciado, o desenho fica congelado.
- Resultados são digitados à mão, sem data futura e só para as métricas escolhidas.
- A leitura é cautelosa e diz quando não dá para atribuir a diferença à variável:
  - mais de uma coisa mudou;
  - a janela de medição ainda está aberta;
  - faltam dados;
  - a base é zero;
  - a diferença é menor que 10%;
  - as idades dos conteúdos são diferentes;
  - há um único par de conteúdos.

  Percentuais aparecem em pontos percentuais.

### 5. Conexões de IA (opcionais)
- **O Rust é dono de tudo o que é de rede e de segredo** (`src-tauri/src/ai/`):
  - O frontend nunca vê uma chave: só sabe se cada provedor está conectado.
  - As chaves ficam no cofre do sistema (crate `keyring`; no Windows, o Gerenciador
    de Credenciais), com serviço `IMUNIXX` e conta `ai.<provedor>`. Nunca vão para
    o SQLite, os backups ou os logs.
  - Os logs registram só o provedor e o status HTTP.
- **Provedores.**
  - **OpenRouter**: login no navegador com OAuth PKCE e retorno em
    `http://localhost:<porta>/callback/<nonce>`; a chave emitida vai para o cofre.
    É o caminho "clicar em conectar e autorizar" para modelos da OpenAI,
    Anthropic, Google, Meta e outros, inclusive gratuitos.
  - **Ollama**: local, detectado em `127.0.0.1:11434`.
  - **OpenAI, Anthropic e Gemini**: chave de API colada pelo usuário.
- **Por que não "entrar com ChatGPT / Claude"?** A OpenAI só libera o login com
  ChatGPT para apps aprovados (prévia limitada, sob inscrição). A Anthropic proíbe
  usar assinaturas Claude em apps de terceiros. A tela diz isso em linguagem simples
  (`SUBSCRIPTION_NOTE`). Se a OpenAI aprovar o IMUNIXX, o login entra como mais um
  provedor OAuth.
- **Transparência.**
  - Toda ação de IA mostra a linha "vai enviar para {provedor} · {modelo}: …" com
    "ver tudo".
  - Na primeira vez por provedor, uma tela de consentimento diz para onde vai, o
    custo, quando roda e onde está a política do provedor. O consentimento é
    guardado em `ai.consents` e pode ser retirado em Configurações.
  - Nada roda em segundo plano.
- **Contexto.** O perfil do criador entra em toda tarefa:
  - nicho e nichos secundários;
  - público e objetivos;
  - estilo e temas a evitar.

  A instrução de sistema proíbe inventar números e respeita os temas a evitar e o
  idioma do perfil.
- **Saída verificada.**
  - Títulos e descrições sugeridos passam pelas mesmas regras do Quality Lab: nada
    com problema objetivo chega ao usuário.
  - As sugestões entram como achados subjetivos com `source = 'ai'`.
  - As aberturas escritas pela IA não ficam guardadas: o usuário copia a que quiser.
- **Classes de custo** (ADR 0004):
  - `ai_local`: classe A;
  - `ai_external`: classe B, paga pelo usuário quando ele escolhe um modelo pago;
  - nada de classe D.

### 6. Aviso de uso
Na primeira abertura da 0.2.0, o app mostra o aviso de uso (`POLICY_VERSION`
2026-12). Ele diz o que as análises são e o que não são. Uma versão nova do aviso
pede nova confirmação. O texto fica em Configurações → Avisos e uso.

## Consequências
- Publisher e Creator Analytics continuam planejados. Quando chegarem, poderão ler:
  - a aprovação do Preflight;
  - os resultados de experimentos.
- Mudança em regra, limite ou peso do Preflight exige subir `METHODOLOGY` e
  documentar a mudança.
- Um provedor novo de IA entra em três lugares, cada um com testes:
  - o enum `Provider` no Rust;
  - `PROVIDER_INFO`;
  - o registro de recursos.
