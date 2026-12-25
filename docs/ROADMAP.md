# Roadmap e estado atual

Legenda: [x] concluído e testado · [ ] pendente

## Fase 1 — MVP para testes (em andamento)

### Etapa 1.1 — Fundação ✅ (16/12/2026)
- [x] Estrutura Tauri 2 + React 19 + TypeScript + Tailwind 4
- [x] SQLite local por instalação, WAL, `synchronous=FULL`, chaves estrangeiras
- [x] Migrações versionadas, com checksum, recusa de banco de versão mais nova
- [x] Schema da Fase 1 com metadados de sync e change log por triggers
- [x] Backup manual e automático (`VACUUM INTO`, verificado, retenção por tipo)
- [x] Backup automático antes de migrações
- [x] Restauração com cópia de segurança prévia; resumo do conteúdo de cada backup
- [x] Recuperação de banco danificado (tela própria; arquivo danificado preservado)
- [x] Exportação JSON completa e CSV (ideias, atividades)
- [x] Design system, shell, sidebar com estado real dos módulos, paleta `Ctrl K`
- [x] **Overview**: heatmap de 365 dias (4 tipos + filtro), detalhes por dia,
      estatísticas, sequência atual/melhor, evolução semanal/mensal, atividade
      recente, registro manual de atividade, ideias aprovadas
- [x] **IdeaVault**: criar, editar (autosave), excluir com desfazer, status,
      categorias, tags, séries, favoritas, referências, observações, busca sem
      acento, filtros, navegação por teclado
- [x] **Settings**: início da semana, backup/restauração, exportação, sobre
- [x] Testes: 16 Rust + 24 TypeScript; validação no app desktop real (Xvfb)

### Etapa 1.2 — Produção ✅ (17/12/2026)
- [x] Repositório de conteúdos: etapa (fonte) e status (derivado) — ADR 0003;
      plataformas com formato, subtarefas, histórico por cartão, referências,
      arquivo vinculado (só o caminho, com aviso de arquivo ausente)
- [x] **Production Board**: 8 colunas, arrastar e soltar (com autoscroll, Esc
      cancela), `Alt + setas`, prioridade, prazos, filtros por plataforma e texto,
      cancelados ocultáveis, painel de detalhes
- [x] **Content Calendar**: mês, semana, dia e lista (próximos e anteriores);
      arrastar entre dias e horários; trilho "Sem data"; criar com clique duplo;
      filtro por plataforma; fuso local com dias inteiros estáveis (migração 0002)
- [x] Atividades automáticas: "em produção" (1 por conteúdo por dia) e
      "publicado" (retirada se o cartão sair de Publicado)
- [x] "Transformar em conteúdo" no IdeaVault (leva anotações e referências)
- [x] Ações rápidas, "Próximas publicações" na Overview, conteúdos na paleta
- [x] Exportação CSV de conteúdos
- [x] Seletores de data/hora próprios em pt-BR (ADR 0003 §7)
- [x] Testes: 17 Rust + 44 TypeScript; validação no app desktop real (migração
      v1→v2 com backup prévio, arrastar, datas, persistência após reiniciar)

### Etapa 1.3 — Lançamento de testes (v0.1.0 beta, 18/12/2026)
- [x] Build do instalador Windows no CI (`.github/workflows/build-windows.yml`)
- [x] Publicação assinada no repositório público `creatordoc-releases`
      (`.github/workflows/release.yml`, por branch `release/vX.Y.Z`; docs/RELEASING.md) — ADR 0006
- [x] Repositório público `creatordoc-releases` com guia de download (README)
- [x] Atualização automática dentro do app, com backup antes de instalar e opção de
      desligar; "Enviar sugestão" (GitHub Discussions); selo Beta
- [x] Guia de instalação com o aviso do SmartScreen (`docs/releases/v0.1.0.md`)
- [x] v0.1.0 publicada em 17/12/2026: instaladores NSIS e MSI assinados para o
      atualizador e `latest.json` (chave conferida com a do app)
- [ ] Ativar Discussions no `creatordoc-releases` (destino de "Enviar sugestão")
- [ ] Teste manual do instalador em Windows 10 e 11
- [x] Assinatura de código: decidido publicar na Microsoft Store, que assina de graça (ADR 0007)
- [x] Pacote MSIX + teste de instalação no CI; dados em `LocalState`; atualizador
      interno desligado na cópia da Loja; log de falhas (panic) no arquivo de log
- [x] Guia de envio (`docs/STORE.md`), textos e capturas da listagem, política de privacidade
- [x] Conta de desenvolvedor no Partner Center (editor `CN=8664ED58-…`)
- [x] `Package/Identity/Name` em `src-tauri/store/identity.json` (`IMUNIXX.IMUNIXX`, Store ID 9NVTNN5HM0BW)
- [ ] Primeiro envio à Microsoft Store e certificação
- [x] Nome IMUNIXX e identificador `app.imunixx.desktop`, com cópia dos dados do
      CreatorDoc na primeira abertura (ADR 0008)
- [ ] Revisão dos 12 critérios de aceite (spec §22)

## Expansão — inteligência, produtividade e IA do usuário
Especificação em `docs/SPEC-EXPANSION.md`; auditoria, plano e decisões em
`docs/EXPANSION-PLAN.md` (aprovado em 17/12/2026). Ordem: A Fundação →
B Produtividade (absorve "Goals" da Fase 2) → AI Provider Manager → Repurposer (texto)
→ Analytics (YouTube primeiro) → Publisher → Hashtags → Trend Radar → Repurposer (vídeo).

### Etapa A — Fundação ✅ (17/12/2026)
- [x] Registro central de recursos com classe de custo (A–D) e os 7 estados de
      disponibilidade, com motivo em linguagem simples — ADR 0004
- [x] Recursos não liberados ficam fora do build distribuído (flag de compilação
      `CREATORDOC_DEV_FEATURES`, cargo feature `dev-features`); o CI confere
- [x] Auditoria de custo gerada do código (`docs/COST-AUDIT.md`, `pnpm audit:cost`);
      teste falha se ficar desatualizada ou se houver classe D sem autorização
- [x] **Perfil do criador** (migração 0003): nicho, até 2 nichos secundários, público,
      idioma, região, plataformas, formatos, objetivos, frequência, temas a evitar,
      estilo; em Settings, na paleta e com convite discreto na Overview; entra na
      exportação JSON
- [x] Settings → "Recursos e custos": o que cada recurso usa e quem pagaria
- [x] Testes: 18 Rust + 63 TypeScript; validação no app desktop real (migração
      v2→v3 com backup prévio, perfil salvo pela ponte nativa)
- [ ] "Aprender com meu conteúdo" (§8): campo pronto no banco, sem interface até
      existirem contas conectadas (etapa C)

### Etapa B — Produtividade ✅ (17/12/2026)
- [x] Módulo **Produtividade** (ADR 0005): números da semana ou do mês comparados
      ao período anterior, navegação por períodos passados
- [x] **Metas** de publicações (total ou por plataforma), conteúdos produzidos,
      roteiros, ideias, sessões, horas e dias ativos; histórico dos últimos 8
      períodos, contado só desde a criação da meta
- [x] **Sessões de trabalho** registradas à mão (migração 0004), com tipo, duração,
      horário opcional, conteúdo e nota; entram no heatmap (filtro "Sessões") e no
      feed; nada é monitorado
- [x] **Tempo em cada etapa** (mediana dos últimos 90 dias) e o que está esperando
- [x] **Observações** com evidência e linguagem neutra; "Útil" ou "Dispensar"
      (some por 30 dias)
- [x] "Goals & Analytics" dividido: Produtividade (disponível) e Creator
      Analytics (planejado, etapa C)
- [x] Testes: 19 Rust + 78 TypeScript; validação no navegador e no app desktop
      real (migração v3→v4 com backup prévio, sessão gravada pela ponte nativa)

### Atualização 0.2.0 — Preflight, Strategy, Experiments e IA do usuário ✅ (publicada em 18/12/2026)
Plano `IMUNIX_Plano_Completo_Nova_Atualizacao.pdf`, aprovado; decisões no ADR 0009.
- [x] Migração 0005 (só acréscimos): roteiro e duração no conteúdo, séries com
      plano, revisões, avaliações, achados, capas, personas, experimentos
- [x] Aviso de uso na primeira abertura (Configurações → Avisos e uso)
- [x] **Creator Preflight**: Quality Lab (16 regras), Hook & Retention (7), Capas
      (6, análise local), relatório com transparência, decisões que continuam
      valendo entre avaliações, aprovação — metodologia em
      `docs/PREFLIGHT-METHODOLOGY.md`
- [x] **Content Strategy**: séries com plano, episódios em ordem, observações de
      continuidade; lacunas do catálogo com evidência e "dispensar" por 90 dias
- [x] **Experiments**: hipótese, uma variável, métricas decididas antes,
      resultados à mão, leitura cautelosa, aprendizados
- [x] **Conexões de IA** (opcionais): OpenRouter com login no navegador (OAuth
      PKCE), Ollama local, chaves da OpenAI, Anthropic e Gemini no cofre do
      Windows; consentimento por provedor e linha "vai enviar"; perfil como contexto
- [x] IA no Preflight: aberturas para o roteiro, títulos e descrição checados
      pelas regras, simulação de personas
- [x] Percurso de primeiro uso no Windows cobre os módulos novos e o cofre
- [ ] "Entrar com ChatGPT": depende de inscrição e aprovação da OpenAI (texto da
      inscrição preparado para o responsável pelo produto)
- [x] Publisher e Creator Analytics, primeira etapa sem API (ADR 0015)

### Licença vitalícia e teste grátis (sai na 0.4.0)
A 0.3.0 não foi lançada sozinha: a licença sai junto com a 0.4.0, por decisão
do responsável pelo produto (19/12/2026). Decisões no ADR 0010; passo a passo
do vendedor em `docs/LICENCAS.md`.
- [x] Chave de licença assinada (RSA-SHA256), conferida sem internet no Rust
- [x] Teste grátis de 15 dias no cofre do Windows e em arquivo; relógio
      atrasado não dá dias extras; fim no instante exato
- [x] Licença da Microsoft Store (`StoreAppLicense`) nas cópias da Store
- [x] Tela de bloqueio com preço, como funciona, compra, chave, "Já comprei"
      (Store) e exportação dos dados; contador na barra lateral; seção Licença
- [x] Ferramentas do vendedor: `tools/licenca/licencas.html` (par de chaves e
      licença à mão) e `apps-script.gs` (Hotmart, Kiwify e Ticto, e-mail na hora)
- [x] Release recusa publicar sem a chave pública do vendedor
- [x] Responsável pelo produto: criar o par de chaves e mandar a chave pública (19/12/2026)
- [ ] Responsável pelo produto: planilha + Apps Script + webhooks (docs/LICENCAS.md)
- [ ] Links de compra (Hotmart, Kiwify, Ticto) na seção "Comprar" do README de instaladores
- [ ] Partner Center: preço R$ 78,90 e avaliação de 15 dias junto com o pacote 0.4.0

### Atualização 0.4.0 — Licença, The Viral Web, tour guiado e Workflow ✅ (publicada em 19/12/2026)
- [x] **The Viral Web** no Creator Preflight (ADR 0011): teia com 8 dimensões,
      intenção criativa e biblioteca de 15 formatos com desenho próprio; sem
      notas nem promessas
- [x] **Tour guiado opcional** (ADR 0012): convite único, 7 passos em elementos
      reais, nunca bloqueia; refazer em Settings → Ajuda ou `Ctrl K`
- [x] Settings → Ajuda: tour e atalhos de teclado
- [x] **Tema claro** (Fase 2): Escuro, Claro ou Sistema em Settings → Geral
- [x] Vídeos reais de referência: 27 vídeos do YouTube publicados nos últimos
      6 meses, em 14 dos 15 formatos, com data conferida nos dados do YouTube
      (via vidIQ, 18 e 19/12/2026); cada um some sozinho da tela 6 meses depois
      da publicação. Green screen ainda sem exemplo: a busca não achou um vídeo
      recente que mostrasse o formato com clareza
- [x] **Asset Manager** (ADR 0013, migração 0006): biblioteca de arquivos com
      tipo, tags, vínculo com conteúdos e aviso de arquivo não encontrado
- [x] **Templates de conteúdo** (ADR 0013): modelos com roteiro, checklist e
      plataformas; "Salvar como template"; três modelos prontos opcionais
- [x] **Marca**: logotipo do planeta no ícone do app e do instalador, no menu
      lateral, na tela de bloqueio e em Settings → Sobre (`docs/store/logo/`)
- [x] **Layout para celular** (pré-visualização no navegador): abaixo de 768px
      o menu vira gaveta e as telas se ajustam à largura
- [x] **Notificações locais** (ADR 0013): publicação próxima, atrasados,
      backup antigo e versão nova; Settings → Notificações

### Atualização 0.5.0 — Android, painel, Carousel Studio, Publisher e Creator Analytics (lançada em 20/12/2026)
- [x] APK do Android assinado, anexado à versão e com link fixo (ADR 0014)
- [x] Painel visual na Overview
- [x] Carousel Studio, Publisher e Creator Analytics sem API (ADR 0015)

### Atualização 0.6.0 — Criação rápida, barra de status no Android e sincronização (lançada em 20/12/2026)
- [x] **Criação rápida** (`src/modules/quick/`, `src/services/repos/quick.ts`): um
      passo de cada vez (vídeo → título → descrição → hashtags → redes → capa →
      revisão), com os limites de cada rede; grava conteúdo "Pronto para
      publicar", publicação do Publisher e capa no Asset Manager numa só transação
- [x] Android: o app começa abaixo da barra de status
- [x] Sincronização pelo Google Drive incluída, ainda inativa até existirem as
      credenciais do Google

### Atualização 0.7.0 — Ideias sem fim, atualização no Android, celular e sincronização (lançada em 20/12/2026)
- [x] **Ideias sem fim** (`src/modules/suggestions/`, `src/services/suggestions.ts`):
      sugestões montadas no aparelho a partir do perfil (nicho, público, formatos,
      assuntos a evitar), com abertura e roteiro; busca por assunto, ideia do dia,
      "Mais ideias" sem fim, guardar no IdeaVault, virar conteúdo, deixar de lado.
      Também na paleta (Ctrl K), no Overview e numa notificação diária opcional
- [x] Android procura versão nova e oferece baixar o APK (backup antes), como o Windows
- [x] Celular: telas sem estrutura de computador (grades, listas em duas linhas,
      cabeçalhos que quebram linha, botões visíveis na tela de toque)
- [x] Sincronização: edições feitas nos dois aparelhos antes do primeiro envio
      não apagam campos preenchidos (teste de dois aparelhos com conteúdo pronto)
- [x] A versão só é lançada com as credenciais do Google salvas (sincronização ativa)

### Atualização 0.8.0 — TikTok, arquivos no celular e Termos de uso (preparada)
- [x] **TikTok** (ADR 0017, `src-tauri/src/tiktok/`, `src/modules/tiktok/`): Login Kit
      com PKCE no Windows, token no cofre, envio do vídeo para os rascunhos do TikTok
      pelo Publisher (pedaços com novas tentativas, progresso, estado final); no
      celular, compartilhamento do Android para o app do TikTok. Configuração em
      docs/TIKTOK.md
- [x] **Arquivos no celular** (`src-tauri/android/MediaPlugin.kt`, `src-tauri/src/media/`):
      seletor com permissão persistente, nome, tamanho, abrir, compartilhar, imagens
      no Carousel Studio e slides na galeria
- [x] Termos de uso e política de privacidade com TikTok no site

### Atualização 0.9.0 — Assistente, interface amigável e atualização no celular
- [x] **Assistente** (ADR 0018, `src/modules/assistant/`, `src-tauri/src/ai/stream.rs`):
      conversa com a IA conectada, respostas aos poucos com Parar, fontes escolhidas
      pelo usuário com "vai enviar", ações sugeridas aplicadas com um toque, conversas
      sincronizadas com exclusão lógica (migração 0009)
- [x] **Interface amigável**: menu curto com "Mais ferramentas" (opção para mostrar
      tudo), explicações em português dos nomes, "Para que serve?" em cada tela,
      Overview para iniciantes, aviso inicial curto, Configurações com Avançado
      recolhido, etapas explicadas, tour atualizado
- [x] **Android**: atualização baixada e instalada dentro do app (backup antes,
      instalador do Android, permissão de instalar apps); links da tela liberados
      (`opener:allow-default-urls`)
- [x] Backups salvos recolhidos em Configurações
- [x] 0.9.1: conexão com o TikTok ativada com as chaves do sandbox (só contas de
      teste até a aprovação); passo a passo do teste em docs/TIKTOK.md
- [x] TikTok pelo navegador no computador (sem aprovação do TikTok, custo zero); envio
      direto para rascunhos só para as contas de teste do sandbox
- [x] 0.9.3: links abertos pelo núcleo (comando `open_link`, com aviso e cópia do link
      se o sistema recusar); The Viral Web com 3 referências em todos os 15 formatos
- [x] 0.10.0: envio direto às redes pausado (DIRECT_SEND), com botões de copiar
      título, descrição e hashtags e o aviso "em breve"; doação por Pix (QR +
      copia e cola); melhores horários por plataforma no Content Calendar
- [x] 0.11.0: tela Hoje como página inicial (ideia do dia com Virar roteiro,
      Guardar e Outra ideia; melhor horário de hoje; evolução do Preflight; meta
      da semana; sequência de dias; ideia parada no IdeaVault; do vídeo ao post),
      menu novo e barra de atalhos no celular, cantos e animações novos
- [x] 0.12.0: Loja (vitrine de 60 recursos extras opcionais, em breve), Comunidade
  (destaques do mês, em breve), foto/nome/@ no perfil, esconder ferramentas do
  menu e o cartão "Meu mês no IMUNIXX" para os stories (ADR 0019).
  Próximo: abrir as compras (pagamento + chave de desbloqueio), primeira edição
  de destaques, comunidade no Discord.
- [x] 0.13.0: destaques e vitrine mensal da Loja (5 itens sorteados) chegando
  sozinhos pelo feed, painel de administração no site, candidatura pelo Discord,
  Configurações e filtros sem rolagem lateral no celular, site com novidades
  (ADR 0020).
- [x] 0.14.0: **Desflopa** (ADR 0021, migração 0011): Autópsia do vídeo que
  flopou medida no aparelho (luz, cortes, ritmo, trechos parados, silêncio,
  loudness, final), curva de retenção digitada ou lida do print, quedas ligadas
  ao trecho, causas ranqueadas com evidência e confiança, régua pessoal, caso
  "foi a distribuição", leitura opcional com IA (só texto) e Vacina (correções,
  roteiro lado a lado, plano no Production Board, Raio-X no Preflight, v1 × v2
  em Experiments). Critérios em docs/DESFLOPA-METODOLOGIA.md.
  Depois: texto na tela, zona segura, cenário e ângulo de câmera.
- [x] 0.14.1: Desflopa abre o vídeo no app instalado (faltava `media-src blob:`
  na CSP) e aceita qualquer formato: sem imagem, a Autópsia usa o som, a curva e
  os números. Tutorial "Onde achar os números" com desenhos dos 3 passos no
  TikTok, Instagram e YouTube; o essencial (print + visualizações + tempo médio)
  separado do opcional; guia dos 3 toques no leitor de print; tempo médio aceita
  "0:24" e "8,6 s".
- [x] 0.15.0: Desflopa lê o print sozinho (a linha do gráfico sem toques e os
  números por OCR no aparelho, vários prints de uma vez, arrastar ou colar);
  os números mudam o diagnóstico e o veredito ("O que os números dizem" e
  "Diagnóstico atualizado"); renomear a Autópsia no cabeçalho; tela mais limpa
  (próximo passo em destaque, painéis secundários recolhidos); Vacina com
  "Teste outro formato" e dicas de ouro. IA no celular: cofre do Android
  (Keystore) para chaves e login do OpenRouter, e "Usar o app da sua IA"
  (ChatGPT, Gemini, Claude, Copilot) sem chave, no celular e no computador;
  transcrição da fala pela IA do usuário. METHODOLOGY 3.
- [x] 0.16.0: Sincronização sem perder nada (ADR 0016, atualização 0.16,
  migração 0012): relógio por linha e mescla campo a campo (vazio é preenchido,
  listas e @ somam, textos longos juntam), **Diferenças entre aparelhos** para
  título/nome/@/nicho com "Usar o do outro aparelho"; preferências do usuário
  sincronizam; vídeos e imagens pelo Drive se o usuário ligar (até 500 MB, celular
  só no Wi-Fi). Calendário no celular: mês com pontinhos e a lista do dia tocado,
  semana em lista, controles em duas linhas.
- [ ] Transcrição da fala no próprio aparelho (modelo de voz local): depende de
      empacotar um modelo de dezenas de MB; por ora, a IA do usuário transcreve.
- [ ] Visual novo nas outras telas (Ideias sem fim, IdeaVault, Preflight, Calendário, Publisher)
- [ ] Reativar o envio direto para várias redes com 1 clique (quando houver investimento)
- [ ] Conectar a IA ao app por MCP (pedido do responsável; quando houver um jeito
      seguro e local)
- [ ] Convide e ganhe (programa de indicação): ideia aprovada para quando o app
      estiver pronto para distribuição; não construir antes do pedido
      (docs/CONVIDE-E-GANHE.md)

## Fase 2 — Workflow
- [x] Asset Manager · Templates · Notificações locais · tema claro (0.4.0)
- [x] Sincronização entre celular e computador pelo Google Drive do usuário
  (ADR 0016): lotes por aparelho, a escrita mais nova vence, colisões de nomes
  resolvidas igual em todos os aparelhos, snapshots, login no Windows e no
  Android. Ativa quando o projeto do Google existir (docs/GOOGLE-CLOUD.md).
- [ ] OneDrive como alternativa; mescla de texto longo (Automerge) se fizer falta;
  sincronizar os arquivos de mídia.
      Depende de o responsável criar os apps de desenvolvedor no Google Cloud e
      no Microsoft Entra (gratuitos) para o OAuth

## Fase 3 — Social Publisher e Creator Analytics
Primeira etapa pronta (ADR 0015, migração 0007), sem depender de aprovação das plataformas:
- [x] **Publisher**: preparar uma vez, um destino por rede com formato, texto,
      data e status independentes; conferência pelos limites do Preflight;
      "Concluir no app oficial" (copia o texto, abre o envio da rede, mostra o
      arquivo); "Já publiquei" com link; nada é publicado em nome do usuário
- [x] **Creator Analytics**: importar os CSV do YouTube Studio, TikTok Studio
      e Meta; colunas reconhecidas e editáveis; painel com totais, visualizações
      por semana, por rede e melhores publicações (engajamento)
- [x] TikTok: envio do vídeo para os rascunhos pela Content Posting API (0.8.0,
      ADR 0017); ativo com as chaves do app (sandbox até a aprovação)
- [ ] Envio direto e leitura das contas do YouTube e da Meta pelas APIs oficiais
      (OAuth, tokens no cofre do sistema): depende de o responsável criar e
      aprovar os apps de desenvolvedor no Google Cloud e na Meta

## Fase 4 — Carousel Studio
- [x] Slides (capa, texto, lista, imagem, chamada), temas e cores, numeração e
      assinatura, reordenar e duplicar; exporta PNG em 1080×1350, 1080×1080 ou
      1080×1920; "Preparar publicação" leva ao Publisher (ADR 0015)

## Fase 5 — Mobile (Android/iOS via Tauri mobile)
- [x] Android: APK assinado direto pelo GitHub (ADR 0014)

## Decisões tomadas pelo responsável pelo produto
- **Licenciamento (17/12/2026):** quem compra tem acesso vitalício a todas as
  atualizações e a todos os módulos futuros (Publisher, Carousel Studio, mobile e o
  que vier). Sem cobrança recorrente e sem cobrança por funcionalidade nova: o
  usuário recebe tudo o que o produto anunciar.
- **Venda (18/12/2026):** R$ 78,90, igual na Microsoft Store e na venda direta
  (Hotmart, Kiwify e Ticto); teste grátis de 15 dias, que termina no instante
  exato e bloqueia sugerindo a compra; chave gerada e enviada por e-mail
  automaticamente; quem usou o beta grátis também compra depois do teste (ADR 0010).

## Decisões em aberto (para o responsável pelo produto)
1. Certificado de assinatura de código para Windows (evita o alerta do SmartScreen).
2. ~~Nome e identificador oficiais~~ — resolvido em 18/12/2026: IMUNIXX,
   `app.imunixx.desktop` (ADR 0008).
