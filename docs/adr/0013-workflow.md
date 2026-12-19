# ADR 0013 — Workflow: Asset Manager, Templates e notificações locais

Status: aceito (18/12/2026). Itens da Fase 2 aprovados pelo responsável pelo
produto ("Sim, faça essas coisas"). O Sync Center fica para depois: depende de
contas de desenvolvedor no Google e na Microsoft.

## Contexto
A Fase 2 do roadmap pedia Asset Manager, Templates, notificações locais, tema
claro e Sync Center. O tema claro já entrou (0.4.0). Os três primeiros são
locais (classe A): não dependem de rede, conta nem serviço pago.

## Decisões

### Migração 0006 (`0006_workflow.sql`)
Tabelas novas, todas sincronizáveis (UUIDv7, `created_at/updated_at/deleted_at`,
`version`, `device_id`, gatilhos em `sync_changes`): `assets`, `asset_tags`,
`content_assets` e `content_templates`. Nenhuma tabela existente muda. Um teste
em Rust confirma que a atualização preserva os conteúdos.

### Asset Manager
- **O arquivo continua onde está.** O app guarda caminho, tipo, extensão,
  tamanho e data de modificação; nunca copia, move ou apaga o arquivo.
- **Arquivo sumido não some da lista.** "Conferir arquivos" (e uma conferência
  silenciosa a cada visita, no desktop) marca o item como "não encontrado" e
  oferece "Localizar arquivo". Só as linhas que mudaram são gravadas.
- **Sem duplicata:** o mesmo caminho (sem diferenciar maiúsculas) não entra duas
  vezes; o app diz quantos "já estavam".
- **Vínculo com conteúdo** nos dois sentidos (tela do arquivo e propriedade
  "Biblioteca" no inspetor do conteúdo). Remover é *soft delete* com desfazer;
  os vínculos voltam junto.
- **Navegador:** a pré-visualização não lê caminhos reais. Guarda
  `navegador:<nome>` e avisa isso na tela, em vez de fingir que achou o arquivo.

### Templates
- Um template guarda título, notas, roteiro, plataformas, checklist (vira
  subtarefas), prioridade e duração.
- Criar conteúdo a partir de um template acontece num único `batch`: conteúdo,
  subtarefas e o contador de uso.
- "Salvar como template" a partir de um conteúdo existente; três modelos prontos
  são oferecidos, nunca criados sem pedido.

### Notificações locais
- Plugin oficial `tauri-plugin-notification` (notificações do Windows); no
  navegador, a Notification API. Permissão pedida só quando a pessoa liga.
- O que avisa: publicação próxima (15 min, 1 h ou 3 h antes), itens de dia
  inteiro do dia, atrasados (agrupados), backup com mais de 7 dias e versão
  nova. Cada aviso tem uma chave e sai uma vez só.
- Tudo calculado no computador a partir do banco. Nada vai para servidor,
  nenhum push remoto, nenhuma conta.
- Preferências em `notifications.prefs` (Settings → Notificações).

## Consequências
- `EXPORT_TABLES` inclui as quatro tabelas novas; um teste falha se uma tabela
  com `deleted_at` ficar fora da exportação.
- Registro de recursos: `asset_manager`, `content_templates`,
  `local_notifications` (classe A, liberados).
