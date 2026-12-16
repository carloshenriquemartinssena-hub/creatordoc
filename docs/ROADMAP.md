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

### Etapa 1.2 — Produção (próxima)
- [ ] Repositório de conteúdos (`content_items`, plataformas, subtarefas, histórico)
- [ ] **Production Board** (Kanban das 8 colunas, arrastar, prioridade, prazos,
      subtarefas, plataformas, histórico por cartão)
- [ ] **Content Calendar** (mês, semana, dia, lista; arrastar entre datas; filtro
      por plataforma; fuso local)
- [ ] Atividades automáticas: "em produção" ao entrar em Gravação/Edição,
      "publicado" ao marcar publicado
- [ ] Botão "Transformar em conteúdo" no IdeaVault (repositório já pronto e testado)
- [ ] Ações rápidas "Novo conteúdo" e "Abrir calendário"

### Etapa 1.3 — Lançamento de testes
- [ ] Build do instalador Windows no CI (`.github/workflows/build-windows.yml`) e teste
      manual em Windows 10 e 11
- [ ] Assinatura de código (certificado tem custo — decidir antes de distribuir)
- [ ] Guia de instalação e uso para testadores
- [ ] Revisão dos 12 critérios de aceite (spec §22)

## Fase 2 — Workflow
Asset Manager · Goals (metas na Overview) · Templates · Notificações locais ·
Sync Center (Google Drive / OneDrive, conflitos — avaliar Automerge) · tema claro

## Fase 3 — Social Publisher
OAuth + Windows Credential Manager (crate `keyring`) · adaptadores YouTube, TikTok,
Instagram · filas independentes · agendamento por plataforma

## Fase 4 — Carousel Studio
## Fase 5 — Mobile (Android/iOS via Tauri mobile)

## Decisões em aberto (para o responsável pelo produto)
1. Licenciamento: os módulos futuros entram na licença vitalícia ou são vendidos à
   parte? (A interface hoje não promete nenhum dos dois.)
2. Certificado de assinatura de código para Windows (evita o alerta do SmartScreen).
3. Nome e domínio oficiais para o identificador `app.creatordoc.desktop`.
