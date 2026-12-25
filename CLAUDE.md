# IMUNIXX (antigo CreatorDoc) — memória do projeto

> Leia isto antes de qualquer trabalho. Depois: `docs/SPEC.md` (especificação mestre,
> fonte da verdade), `docs/SPEC-EXPANSION.md` (expansão + custo zero; vence em custos,
> credenciais e liberação), `docs/EXPANSION-PLAN.md` (plano da expansão),
> `docs/ROADMAP.md` (o que está pronto e o que vem a seguir),
> `docs/DESIGN.md` (design system), `docs/adr/` (decisões de arquitetura),
> `docs/RELEASING.md` (publicar versões), `docs/STORE.md` (Microsoft Store),
> `docs/LICENCAS.md` (venda e entrega de licenças), `docs/CONVIDE-E-GANHE.md`
> (programa de indicação aprovado para depois),
> `docs/PREFLIGHT-METHODOLOGY.md` (critérios do Creator Preflight) e
> `docs/DESFLOPA-METODOLOGIA.md` (critérios do Desflopa).

## O produto
**IMUNIXX** (nome oficial desde 18/12/2026; ADR 0008 — o código e os repositórios
ainda usam "creatordoc" internamente). App desktop (Windows 10/11 primeiro, mobile depois) para criadores de conteúdo
organizarem ideias, planejarem, produzirem e, no futuro, publicarem. **Local-first**,
pagamento único, sem conta obrigatória. Idioma da interface: pt-BR.

## Regras inegociáveis (spec §2)
- Nada de funcionalidade falsa, dado fictício ou publicação simulada. Módulo que não
  funciona aparece como "Em desenvolvimento"/"Planejado" (`src/app/modules.ts`).
- Funções locais funcionam offline. Usuário pode exportar tudo.
- Nunca senha de rede social; só OAuth oficial; tokens fora de tabelas comuns.
- Nunca apagar dados do usuário: exclusões são *soft delete*; restauração e migração
  fazem backup antes; arquivo danificado é guardado ao lado, nunca removido.
- Nada é "pronto" sem testes.
- **Custo zero para o desenvolvedor** (expansão §15): nenhum recurso pode depender de
  serviço pago ou servidor do desenvolvedor. IA e integrações usam credenciais do
  próprio usuário, guardadas no cofre do sistema (nunca no SQLite nem no frontend).
  Classifique toda integração externa (A local · B paga pelo usuário · C gratuita ·
  D custo do desenvolvedor — D nunca liberada sem autorização). Nada de IA em
  segundo plano; antes de enviar conteúdo a um provedor externo, mostrar o que sai.
- Licença vitalícia: todas as atualizações e módulos futuros inclusos, sem cobrança
  recorrente (decisão do responsável pelo produto, 17/12/2026). Exceção decidida em
  23/12/2026 (ADR 0019): a **Loja** vende recursos extras opcionais (R$ 2,99–14,90);
  nada já entregue vira pago, e compra nunca se perde ao atualizar.

## Arquitetura em uma tela (ADR 0001)
- **Rust (`src-tauri/`)** é dono da conexão SQLite, migrações, backups, restauração,
  recuperação e operações nativas. Comandos em `src-tauri/src/commands/`.
- **TypeScript** contém a lógica de domínio (repositórios em `src/services/repos/`)
  sobre uma interface `SqlDriver` com 3 implementações: `tauri` (desktop),
  `browser` (sql.js + IndexedDB, pré-visualização) e `memory` (testes).
- Ponte SQL protegida: só `db_select` (somente leitura) e `db_batch` (transação
  atômica). ATTACH/PRAGMA/VACUUM etc. são recusados nos dois lados.
- **Schema único**: `src-tauri/migrations/NNNN_nome.sql`, usado pelo Rust e pelo TS.
  Nunca editar migração já distribuída; criar uma nova e registrá-la em
  `src-tauri/src/database/migrations.rs` (o TS carrega por glob).
- Toda entidade sincronizável: id UUIDv7, `created_at/updated_at/deleted_at` (epoch ms
  UTC), `version`, `device_id`. Triggers gravam cada escrita em `sync_changes`.
- Busca: função SQL `fold()` (sem acento, minúsculas) registrada nos dois runtimes —
  manter `src/services/db/fold.ts` e `fold` em `database/mod.rs` idênticos.

## Comandos
```
pnpm install
pnpm dev            # interface no navegador (http://localhost:1420), dados em IndexedDB
pnpm app:dev        # app desktop (Tauri) com hot reload
pnpm test           # testes de domínio (Vitest, SQLite real via sql.js)
pnpm typecheck
pnpm audit:cost     # regenera docs/COST-AUDIT.md (teste falha se estiver velho)
cd src-tauri && cargo test   # testes do núcleo Rust
pnpm app:build      # instalador (NSIS/MSI no Windows)
git push origin main:release/vX.Y.Z   # lança uma versão (docs/RELEASING.md)
pwsh scripts/build-msix.ps1          # pacote da Microsoft Store, depois do app:build (Windows)
```

## Convenções
- Escritas: o repositório monta `Statement[]` e chama `driver.batch` uma vez
  (atômico). Atividades do heatmap entram na mesma transação (`activityInsert`).
- Após escrever, a UI invalida as queries do domínio (`useInvalidate` em `src/app/queries.ts`).
- Componentes de UI em `src/components/ui/`; módulos em `src/modules/<módulo>/`.
- Diálogos e popovers: campo inicial com `data-autofocus` (o `autoFocus` do React
  falha em `<dialog>` e em popover ainda invisível).
- Conteúdos: a etapa é a fonte, o status é derivado (ADR 0003). Datas: instantes
  UTC + fuso; dia inteiro e prazos são dias (ver `src/lib/zoned.ts`). O fuso do
  usuário vem de `session.tz()`; nos testes o fuso é America/Sao_Paulo.
- Datas/horas na interface: `DateField`/`TimeField` (`src/modules/content/fields.tsx`),
  nunca `<input type="date|time">`.
- Arrastar e soltar: `usePointerDrag` (pointer events), sempre com alternativa
  por teclado.
- Visual: siga `docs/DESIGN.md` (único acento âmbar "tally", sem cards genéricos,
  sem CAIXA ALTA, Instrument Sans com eixo de largura).
- Recursos novos nascem em `src/app/features.ts` (classe de custo, requisitos,
  serviços, `released`) — ADR 0004. Telas não liberadas só atrás de
  `DEV_FEATURES_BUILD`; build de desenvolvimento com `CREATORDOC_DEV_FEATURES=1`.
  Depois de mexer no registro ou em dependências, rode `pnpm audit:cost`.
- O perfil do criador (`src/services/repos/profile.ts`) é a única fonte de nicho,
  público e preferências; módulos novos leem dele em vez de perguntar de novo.
- Produtividade (ADR 0005): números vêm só do que está no banco (atividades,
  histórico de etapas, sessões registradas à mão). Nunca monitorar o computador.
  Observações exigem dados mínimos e mostram a evidência; feedback em
  `recommendation_feedback`.
- Preflight, Strategy, Experiments e IA (ADR 0009): achados sempre com evidência,
  tipo (objetivo/oportunidade/subjetivo) e ação; mudar regra exige subir
  `METHODOLOGY` e registrar em `docs/PREFLIGHT-METHODOLOGY.md`. Rede e segredos de
  IA só no Rust (`src-tauri/src/ai/`); o frontend usa `ai()` de
  `src/services/ai/client.ts` e toda ação de IA passa por `AiAction` (linha "vai
  enviar" + consentimento na primeira vez por provedor). Tarefas de IA em
  `src/services/ai/tasks.ts`, com o perfil como contexto e saída validada.
- Licença (ADR 0010): teste de 15 dias e chave `IMX1` conferidas só no Rust
  (`src-tauri/src/license/`); a interface lê `license` de `src/services/license.ts`
  e o bloqueio fica em `src/modules/license/`. A chave privada do vendedor nunca
  entra no repositório nem no chat; só a pública (`src-tauri/license/public-key.txt`).
  O bloqueio nunca apaga nem esconde a exportação dos dados.
- Sincronização (ADR 0016): motor em `src-tauri/src/sync/`, genérico sobre o schema
  (toda tabela com `id/updated_at/version/device_id/deleted_at` entra sozinha).
  Tabela nova sincronizável precisa dos triggers de `sync_changes` como as outras.
  Escritas sempre sobem `updated_at` e `version`; nada de `INSERT OR REPLACE`.
  Desde a 0.16: relógio por linha (`_vv`/`sync_clock`) e mescla campo a campo
  (`merge_rows`); coluna nova de texto longo entra em `LONG_TEXT`, de estado de
  trabalho em `NO_DIFF` (`engine.rs`); conflito de valor único vai para
  `sync_conflicts` (tela Diferenças). Preferência do usuário que deve viajar entra em
  `SHARED_SETTINGS`. Arquivos (opcional) em `sync/blobs.rs`; para abrir um caminho
  guardado use `resolve`/`file_resolve`, que acha a cópia vinda de outro aparelho.
- TikTok e arquivos do celular (ADR 0017): rede e token do TikTok só no Rust
  (`src-tauri/src/tiktok/`), envio só para rascunhos. Arquivo do celular é
  `content://…#nome`: use `fileNameOf`/`isPhoneFile` (`src/lib/files.ts`) e confira
  o arquivo só no aparelho dono dele. Reqwest sempre por `crate::net::builder()`.
- Assistente (ADR 0018): conversas em `assistant_threads/messages`; o contexto só
  sai das fontes que o usuário marcou (`src/services/assistant/context.ts`) e as
  mudanças sugeridas pela IA (blocos ```imunixx) só são aplicadas com um toque,
  nunca apagam. Streaming pelo comando `ai_chat_stream` (evento `ai:stream`).
- Envio direto às redes pausado (23/12/2026): `DIRECT_SEND = false` em
  `src/app/flags.ts` esconde o envio ao TikTok, o compartilhamento para apps e o
  "Concluir no app oficial"; o Publisher só copia título, descrição e hashtags
  (`copyParts`). O código continua; reativar é mudar a constante.
- Doações por Pix (`docs/DOACOES.md`) e melhores horários do calendário
  (`src/services/bestTimes.ts`: estudos de 2026 embutidos + os resultados do
  próprio usuário; as fontes ficam só em Configurações → Ajuda).
- Tela Hoje (0.11): módulo `today` é a página inicial (`src/modules/today/`),
  dados em `src/services/repos/today.ts`; a meta da semana é o `postsPerWeek` do
  perfil. Visual e animações: `docs/DESIGN.md` → Tela Hoje.
- Loja, Comunidade e Meu mês (0.12, ADR 0019): catálogo em `src/services/store.ts`
  (preços únicos, testado), vitrine "em breve"; destaques mensais em
  `src/services/community.ts` (só com consentimento); foto/nome/@ no perfil
  (migração 0010); ferramentas escondidas em `nav.hidden`; cartão de stories do
  mês em `src/modules/recap/` com dados de `src/services/repos/recap.ts`.
- Feed e candidaturas (0.13, ADR 0020): destaques e sorteio da Loja vêm de
  `feed/imunixx.json` no creatordoc-releases (comando Rust `community_feed`,
  hook `useFeed`), editado pelo painel `admin.html` do site; vitrine de 5 itens por
  mês com `monthlyItems` (igual no painel); candidatura vai ao Discord pelo
  webhook `IMUNIXX_DISCORD_WEBHOOK` (secret). Catálogo do painel:
  `npx tsx scripts/export-catalog.ts`.
- Desflopa (0.14, ADR 0021): vídeo e prints lidos só no aparelho
  (`src/services/desflopa/`: `extract` lê, `measure` mede, `curve` lê a curva,
  `diagnose` ranqueia, `diff` compara roteiros); tabela `autopsies` (migração
  0011) guarda medições e o que o criador digitou, nunca o arquivo. Mudar regra
  ou limite sobe `METHODOLOGY` e atualiza `docs/DESFLOPA-METODOLOGIA.md`. IA só
  com texto, via `autopsyTask` + `AiAction`; causa da IA nunca passa de "média".
  Desde a 0.15: print lido sem toques (`screenshot.ts`: `findCurve` + `readMetricsText`;
  OCR Tesseract empacotado pelo plugin `ocrAssets` do `vite.config.ts`, nunca CDN);
  números entram no veredito (`numbers`, `whatChanged`); outro formato em `formats.ts`.
- IA no celular (0.15): cofre do Android = `VaultPlugin.kt` (Keystore) atrás de
  `OsVault` (`ai/vault.rs`, `#[cfg(mobile)]`); comandos que tocam o cofre são
  `async` (o plugin precisa da thread principal livre). Todo `AiAction` oferece
  "no app da sua IA" (`AppBridge`, `promptForApp`): o app só copia o pedido.
- Interface: módulo novo em `src/app/modules.ts` com `essential`, `hint` (explicação
  em português) e `help` ("Para que serve?"). Configurações: seção nova em `NAV`
  (essencial) ou `ADVANCED`. Não rode o Prettier (o projeto não usa).
- Commits pequenos e descritivos; atualize `docs/ROADMAP.md` ao concluir algo.

## Como trabalhar (spec §23)
Antes de cada fase: analisar estado, listar arquivos, riscos, tarefas → implementar →
testar (unitário + app real) → corrigir → documentar. Ao fim: concluído, pendente,
testes, problemas, próximos passos.
