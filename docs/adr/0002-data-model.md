# ADR 0002 — Modelo de dados preparado para sincronização

**Status:** aceito (16/12/2026)

- **Ids UUIDv7**: únicos entre dispositivos e ordenados por tempo.
- **Tempo** em epoch ms UTC. Calendário guarda também o fuso IANA (`scheduled_tz`).
  Atividades guardam `local_date` (dia local no momento do fato), para o heatmap não
  mudar se o usuário viajar.
- **Metadados de sync** em toda tabela sincronizável: `version`, `updated_at`,
  `deleted_at` (tombstone), `device_id`.
- **Change log por triggers** (`sync_changes`): nenhuma escrita escapa, qualquer que
  seja o caminho do código. Enquanto o motor de sync aplica mudanças remotas,
  `sync_metadata.applying_remote` desliga o registro.
- O Sync Center (Fase 2) exportará alterações (não o arquivo SQLite aberto) para a
  pasta do provedor escolhido. Estratégia inicial prevista: last-writer-wins por
  linha (`version`, `updated_at`, `device_id` como desempate), com Automerge avaliado
  para campos de texto longo.

## Desvios deliberados do spec §18
- `references` é palavra reservada do SQL → tabela `reference_links` (serve para
  ideias e conteúdos).
- Cartões do Production Board **são** `content_items` (um conteúdo percorre ideia →
  quadro → calendário → publicação). `tasks` são as subtarefas do cartão e
  `content_history` é o histórico de alterações. `task_subtasks` não foi criada.
- Backups não ficam numa tabela: restaurar um backup voltaria essa tabela no tempo.
  Os arquivos se descrevem pelo nome, e o resumo do conteúdo é lido do próprio arquivo.
- Tabelas de fases futuras (assets, publication_jobs, connected_accounts…) entram em
  migrações próprias quando os módulos forem implementados.
