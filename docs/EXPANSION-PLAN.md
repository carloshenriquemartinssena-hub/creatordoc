# Expansão — auditoria técnica e plano de implementação

> Resposta ao pedido do §14 de `docs/SPEC-EXPANSION.md`: auditar o projeto e
> apresentar o plano **antes** de qualquer modificação grande. Escrito em
> 17/12/2026, sobre a etapa 1.2 (PR #1). Status: **aprovado em 17/12/2026** (decisões
> no §8); etapa A em andamento.

## 1. Resumo

- O projeto já tem quase toda a base que a expansão pede: banco local com sync,
  atividades e heatmap, histórico de etapas por conteúdo, metas no schema, paleta,
  design system e uma ponte Rust segura. Nada precisa ser reconstruído.
- **O que é 100% local e pode começar já:** Perfil do Criador, Produtividade (metas,
  sessões de trabalho, gargalos por etapa, heatmap estendido), AI Provider Manager e
  a parte de texto do Content Repurposer usando a IA configurada pelo usuário.
- **O que depende das plataformas** (Analytics, Trend Radar, Hashtags, Auto Fill)
  esbarra em limites reais das APIs, listados no §3. Vários são incompatíveis com a
  regra de custo zero *do jeito óbvio* e precisam de decisão sua (§8).
- Proponho uma ordem que entrega primeiro o que funciona sem aprovação de
  plataforma (§6). A ordem A→G do documento também é viável; a diferença está no §6.

## 2. Auditoria do que existe

| Pedido da expansão | O que já existe | Ação |
|---|---|---|
| `productivity_events` | `activities` (heatmap; 4 tipos + manual), gravadas na mesma transação das escritas | Reutilizar. Sessões de trabalho com duração ficam numa tabela nova `work_sessions` (o heatmap passa a ler as duas). |
| Tempo por etapa, gargalos | `content_history` registra cada mudança de etapa com horário | Derivar "tempo em cada etapa" do histórico — sem registro extra nem monitoramento. |
| "Roteiros criados", "vídeos produzidos" | Etapas do Board (Roteirização → Gravação → Edição → Revisão → Pronto) | Contar transições de etapa no histórico. |
| `productivity_goals` | Tabela `goals` (semana/mês, 4 métricas), ainda sem interface e vazia | Migração que recria `goals` com mais métricas, copiando as linhas (o `CHECK` do SQLite não se altera no lugar). Não criar tabela duplicada. |
| Heatmap de produtividade | Heatmap de 365 dias com filtro por tipo na Overview | Estender tipos e período; acrescentar a regra "concluído pesa mais que iniciado" só na leitura de insights, não no desenho. |
| Perfil do criador | Não existe (só `user_settings` chave→JSON) | Tabela `creator_profiles` (linha única, sincronizável). |
| Estados de módulo | `src/app/modules.ts`: `available` / `building` / `planned` (roteiro) | Manter para a navegação. Criar `src/app/features.ts` com os **7 estados do §15.7** para disponibilidade em tempo de execução. São coisas diferentes: "está no roteiro" ≠ "está configurado". |
| Credenciais seguras | Nenhuma ainda (fase 3 previa `keyring`) | Adotar o crate `keyring` (Windows Credential Manager) já para a IA. |
| Chamadas HTTP | Nenhuma; CSP só libera IPC | Toda chamada externa sai do **Rust** (`reqwest`). O frontend nunca vê chave nem token, e a CSP continua fechada. |
| Integrações | Nenhuma | Pasta `src-tauri/src/integrations/` com um adaptador por plataforma, compartilhada por Analytics e Publisher. |
| Pré-visualização no navegador | Driver sql.js + IndexedDB | Sem cofre e sem Rust: IA e integrações aparecem como indisponíveis lá, com o motivo. |

Estrutura sugerida no §11, adaptada ao padrão atual (sem duplicar):
- `src/services/repos/` → `profile.ts`, `productivity.ts`, `aiProviders.ts`,
  `repurpose.ts`, `analytics.ts`, `trends.ts`, `hashtags.ts`, `feedback.ts`.
- `src/services/intelligence/` → a Creator Intelligence Layer: monta o contexto
  (perfil + histórico + métricas) e o rótulo de origem de cada dado.
- `src/modules/` → `productivity/`, `repurposer/`, `analytics/`, `trends/`.
  Hashtags vive dentro do inspector de conteúdo e do Publisher, não como página solta.
- `src-tauri/src/` → `ai/` (adaptadores de IA), `integrations/` (OAuth, plataformas),
  `secrets.rs` (cofre).

## 3. Realidade das APIs

> Conhecimento atual. Este ambiente não alcança os portais de desenvolvedor, então
> **cada linha será conferida na documentação oficial no início da fase que a usa**,
> e a conclusão registrada num ADR.

| Plataforma | O que a API autorizada entrega | O que **não** entrega | Classe (§15.5) |
|---|---|---|---|
| YouTube Analytics API | Views, tempo de exibição, duração média, inscritos ganhos/perdidos, curtidas, comentários, compartilhamentos, retenção por vídeo, por dia, para o **próprio canal** (OAuth) | Impressões e CTR do Studio | C (gratuita) |
| YouTube Data API | Dados públicos de vídeos e canais, "mais populares" por região e categoria, busca | Tendências, volume de busca, popularidade de hashtag. Cota padrão de **10 mil unidades/dia por projeto, dividida entre todas as instalações**; uma busca custa 100 | C, com o limite da cota |
| Instagram API (login do Instagram) | Perfil e mídia de contas **profissionais**, insights (alcance, views, interações), publicação | Contas pessoais; tendências. A busca de hashtag só existe pela rota com Facebook (fora do escopo), limitada a 30 hashtags/semana | C, mas exige revisão da Meta e segredo de servidor (§4, C1) |
| TikTok (Login Kit + Display API) | Perfil e lista dos **próprios** vídeos com contagens públicas; publicação exige auditoria do app | Tendências: o Creative Center não tem API pública e a Research API é restrita a pesquisa acadêmica | C, mas exige segredo de servidor (C1) |
| Popularidade de hashtags | — | Nenhuma das três entrega por via autorizada para este uso | — |

**Consequências honestas:**
- Trend Radar **entre plataformas** não é viável hoje com fontes autorizadas: TikTok e
  Instagram não fornecem tendências. O que dá para fazer de verdade é YouTube
  (populares por região/categoria + buscas do nicho, com crescimento medido por
  observações repetidas ao longo do tempo) e sinais do próprio criador. TikTok e
  Instagram aparecem como `AUTHORIZATION_REQUIRED`, com a explicação, e a camada de
  fontes fica pronta para um provedor autorizado no futuro.
- Hashtag Intelligence **sem números de popularidade**: análise do conteúdo pela IA do
  usuário (rotulada "sugestão de IA"), histórico do próprio criador (hashtags usadas
  × desempenho real, quando houver Analytics) e regras de cada plataforma.

## 4. Conflitos e riscos

1. **C1 — Segredo de servidor (Instagram e TikTok).** A troca do código OAuth por
   token exige o segredo do app. Um segredo dentro do app desktop deixa de ser
   segredo, e o §15.4 proíbe tanto expô-lo quanto criar um proxy do desenvolvedor.
   Já o Google aceita apps desktop sem segredo confidencial (PKCE + redirecionamento
   local), então o YouTube não tem esse problema. Decisão no §8.
2. **C2 — Cota compartilhada do YouTube.** Analytics gasta pouca cota e cabe no projeto
   do app. Buscas de tendência (100 unidades cada) esgotariam a cota de todos os
   usuários juntos. Proposta: o Trend Radar usa uma chave gratuita do próprio usuário
   (`SETUP_REQUIRED`, com passo a passo).
3. **C3 — Verificação do Google.** Escopos de leitura do YouTube exigem que o app seja
   verificado (gratuito, mas pede **domínio próprio, política de privacidade e vídeo
   de demonstração**). Sem isso: tela de "app não verificado" e no máximo 100 usuários
   de teste. Isso se liga à decisão do identificador e domínio, que você adiou. Não
   bloqueia o desenvolvimento, mas bloqueia o lançamento público do Analytics.
4. **C4 — Auto Fill depende do Publisher** (fase 3 original), que ainda não existe.
   Até lá, as hashtags escolhidas vão para os metadados do conteúdo por plataforma e
   o Auto Fill passa a usá-las quando o Publisher chegar.
5. **C5 — Analytics e Publisher dividem a mesma infraestrutura** (OAuth, cofre, contas,
   renovação de token, backoff). Ela é construída uma vez, em `integrations/`.
6. **C6 — Repurposer de vídeo.** Sugerir cortes e timestamps exige transcrição. O
   caminho de custo zero é transcrição local (whisper.cpp) com download do modelo só
   com consentimento (de ~75 MB a ~1,5 GB). Começo pelo **texto** (roteiro, título,
   descrição), que não precisa disso.
7. **C7 — "Goals" da Fase 2 original e "Metas" da expansão são a mesma coisa.** Uno
   as duas na Produtividade e tiro da Fase 2.
8. **C8 — Novas dependências Rust:** `reqwest` (HTTP com rustls) e `keyring` (cofre do
   sistema). As duas são gratuitas e de código aberto; ficam registradas na auditoria
   de custo.
9. **C9 — A etapa 1.3 continua pendente** (testar o instalador num Windows real,
   assinatura). Ela precisa do seu computador e pode correr em paralelo.

## 5. Arquitetura proposta (Fase A)

### Disponibilidade e liberação (§15.6–15.7) — ADR 0004
- `src/app/features.ts`: registro central com, para cada recurso, `id`, módulo,
  classe de custo (A–D), se está **liberado neste release**, dependências e o texto
  que explica o requisito.
- O estado de tempo de execução (os 7 do §15.7) é calculado a partir de: liberado no
  release? → senão `DISABLED`; precisa de provedor? → `EXTERNAL_PROVIDER_REQUIRED` /
  `SETUP_REQUIRED`; precisa de conta? → `AUTHORIZATION_REQUIRED`; falhou agora? →
  `TEMPORARILY_UNAVAILABLE`; só local? → `LOCAL_ONLY`; senão `AVAILABLE`. Um único
  componente explica o motivo na interface.
- **Restrição no build, não em tela:**
  - No build de produção, um flag de compilação faz o código restrito ser removido
    do pacote.
  - Os comandos Rust restritos ficam atrás de uma *cargo feature* que não entra no
    instalador.
  - Assim nada restrito é alcançável "por chamada direta". Liberar um recurso =
    publicar uma atualização assinada com o flag ligado. Não há servidor de ativação.
- **Teste e CI:**
  - Um teste falha se algum recurso classe D estiver liberado.
  - O CI confere que o build de produção não contém os identificadores restritos.
- **Auditoria de custo (§15.9):** `docs/COST-AUDIT.md`, gerado por script a partir do
  registro + dependências e anexado a cada release.

### AI Provider Manager (§15.1–15.4) — ADR 0005
- Adaptadores independentes em Rust: **Ollama** (local), **compatível com OpenAI**
  (cobre OpenAI, LM Studio, OpenRouter e similares, incluindo endpoints locais),
  **Anthropic** e **Google Gemini**.
- A configuração (nome, endpoint, modelo, status) fica no SQLite. A **chave fica só no
  Windows Credential Manager**; o banco guarda apenas a referência. Remover o provedor
  apaga a chave.
- Comandos: salvar, testar conexão, listar modelos, executar tarefa. O frontend manda
  a tarefa e o trecho de conteúdo; o Rust lê a chave e chama o provedor.
- **Antes de enviar a um provedor externo:**
  - um diálogo mostra provedor, modelo, o texto exato que sai do computador e a
    estimativa de tokens;
  - o custo aparece se você informar o preço do seu plano, sempre rotulado como
    estimativa.
- Há um interruptor geral "IA externa desligada" e nenhuma chamada em segundo plano.
- Local primeiro:
  - detectar o Ollama e listar os modelos instalados;
  - orientar sobre hardware;
  - nunca baixar modelo sem clique explícito.
- Toda saída de IA é salva com a origem `ai` + provedor/modelo e aparece com o rótulo
  "Sugestão de IA".

### Integrações de plataforma (Fase C) — ADR 0006
- OAuth com PKCE e redirecionamento para `127.0.0.1`.
- Tokens no cofre, com renovação automática.
- Desconectar = revogar + apagar.
- Backoff e tratamento de cota esgotada / permissão revogada.
- Um adaptador por plataforma.
- Snapshots de métricas datados e com fonte, para comparar períodos equivalentes e
  mostrar "atualizado em".

## 6. Ordem de implementação

| # | Etapa | Conteúdo | Classe | Depende de |
|---|---|---|---|---|
| A | Fundação | Registro de recursos + 7 estados + gating de build + auditoria de custo; Perfil do Criador (tela + onboarding); migração 0003; ADRs 0004–0005 | A | — |
| B | Produtividade | Painel; metas (migração de `goals`); sessões de trabalho; tempo por etapa e gargalos; heatmap estendido; insights sem julgamento; feedback "útil/descartar" | A | A |
| IA | AI Provider Manager | Adaptadores, cofre, teste de conexão, diálogo de transparência, interruptor geral | A / B | A |
| F1 | Repurposer (texto) | Roteiro → versões Shorts/TikTok/Reels, ganchos, títulos, descrições, legendas, série, checklist de qualidade; salvar como conteúdos ligados ao original no Board/Calendário | A / B | IA |
| C | Analytics | Integrações + YouTube Analytics; snapshots; comparativos; desempenho por conteúdo; recomendações com evidência. Instagram/TikTok conforme C1 | C | A |
| 3 | Publisher (fase 3 original) | Reusa integrações | C | C |
| E | Hashtags | IA + histórico + regras por plataforma; Auto Fill quando o Publisher existir | A / B | IA, C |
| D | Trend Radar | YouTube com chave do usuário; observações repetidas → crescimento; score com confiança; TikTok/Instagram como `AUTHORIZATION_REQUIRED` | C | C |
| F2 | Repurposer (vídeo) | Transcrição local opcional → cortes e timestamps sugeridos | A | F1 |
| G | Qualidade | Contínua em cada etapa + revisão final de conformidade | — | — |

**Por que essa ordem e não A→G literal:**
- B, IA e F1 funcionam hoje, offline, sem aprovação de nenhuma plataforma.
- C, D e E dependem de OAuth, verificação e cotas que levam tempo para sair.
- D é a etapa com mais limitações reais, então fica por último.

Em cada etapa: testes de domínio sobre SQLite real, testes de integração com
respostas de API simuladas **só no ambiente de teste**, validação no app real e o
relatório do §13 (funcionalidades, arquivos, banco, APIs e permissões, testes,
limitações, pendências).

## 7. Modelo de dados (rascunho)

Toda tabela nova segue a convenção sync-ready (UUIDv7, timestamps, `version`,
`device_id`, soft delete, triggers), exceto onde indicado.

- **0003 (A+B):**
  - `creator_profiles`
  - `work_sessions` (conteúdo, etapa ou tipo, início, duração, nota)
  - `goals` recriada com mais métricas (cópia das linhas)
  - `recommendation_feedback` (tipo, assunto, evidência, útil/descartado)
  - `ai_providers` (configuração sem chave). **Não sincroniza**: cada aparelho tem
    seu cofre.
  - `ai_generations` (tarefa, provedor/modelo, entrada resumida, saída, data)
- **Fase F1:** `repurposed_content` (original, plataforma, campos, rascunho/aceito)
- **Fase C:**
  - `platform_accounts` (sem token; o token fica no cofre)
  - `analytics_snapshots`
  - `content_performance` (conteúdo ↔ id do post na plataforma)
- **Fase E:** `hashtag_recommendations` (conteúdo, plataforma, tag, categoria, fonte,
  confiança, verificado em)
- **Fase D:** `trend_sources`, `trend_observations`

## 8. Decisões (17/12/2026)

1. **Ordem:** a recomendada no §6 (nenhuma objeção do responsável pelo produto).
2. **Instagram e TikTok:** o responsável pelo produto quer conexão de **um ou dois
   cliques** — escolher a conta, confirmar e autorizar na página oficial da rede.
   Para isso **autorizou a opção (c)**: um serviço de troca de token no **Cloudflare
   Workers, plano gratuito**, na conta dele. É classe D, registrada como autorizada
   em `src/app/features.ts` e na auditoria de custo. O serviço só troca e renova
   tokens: não guarda tokens nem dados e não recebe conteúdo do usuário. Instagram e
   TikTok seguem desativados até as revisões da Meta e do TikTok. O YouTube não
   precisa do serviço (PKCE).
3. **Domínio e política de privacidade:** adiados junto com o identificador do app;
   são pré-requisito da verificação no Google e das revisões da Meta e do TikTok,
   não do desenvolvimento.
4. **Divisão de trabalho:** Claude conduz o projeto; o responsável pelo produto só
   entra onde for indispensável (criar contas no Cloudflare, Meta, TikTok e Google,
   que exigem a identidade dele), sempre com passo a passo.
