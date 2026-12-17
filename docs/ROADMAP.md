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

### Etapa 1.3 — Lançamento de testes
- [ ] Build do instalador Windows no CI (`.github/workflows/build-windows.yml`) e teste
      manual em Windows 10 e 11
- [ ] Assinatura de código (certificado tem custo — decidir antes de distribuir)
- [ ] Guia de instalação e uso para testadores
- [ ] Revisão dos 12 critérios de aceite (spec §22)

## Expansão — inteligência, produtividade e IA do usuário
Especificação em `docs/SPEC-EXPANSION.md`. Auditoria e plano em
`docs/EXPANSION-PLAN.md` — **aguardando aprovação** da ordem e das decisões do §8.
Ordem proposta: A Fundação (perfil, estados de recurso, auditoria de custo) →
B Produtividade (absorve "Goals" da Fase 2) → AI Provider Manager → Repurposer (texto)
→ Analytics (YouTube primeiro) → Publisher → Hashtags → Trend Radar → Repurposer (vídeo).

## Fase 2 — Workflow
Asset Manager · Goals (metas na Overview) · Templates · Notificações locais ·
Sync Center (Google Drive / OneDrive, conflitos — avaliar Automerge) · tema claro

## Fase 3 — Social Publisher
OAuth + Windows Credential Manager (crate `keyring`) · adaptadores YouTube, TikTok,
Instagram · filas independentes · agendamento por plataforma

## Fase 4 — Carousel Studio
## Fase 5 — Mobile (Android/iOS via Tauri mobile)

## Decisões tomadas pelo responsável pelo produto
- **Licenciamento (17/12/2026):** quem compra tem acesso vitalício a todas as
  atualizações e a todos os módulos futuros (Publisher, Carousel Studio, mobile e o
  que vier). Sem cobrança recorrente e sem cobrança por funcionalidade nova: o
  usuário recebe tudo o que o produto anunciar.

## Decisões em aberto (para o responsável pelo produto)
1. Certificado de assinatura de código para Windows (evita o alerta do SmartScreen).
2. Nome e domínio oficiais para o identificador `app.creatordoc.desktop` — adiado
   de propósito para a reta final; até lá o identificador provisório continua.
