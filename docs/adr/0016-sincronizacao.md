# ADR 0016 — Sincronização entre aparelhos pelo Google Drive do usuário

**Status:** aceito (20/12/2026). Escolha do responsável pelo produto: opção A,
Google Drive (a opção B, Wi-Fi local com QR code, ficou de fora).

## Contexto
O criador usa o IMUNIXX no computador e no celular e quer que uma alteração num
apareça no outro sozinha. Regras que limitam a solução: custo zero para o
desenvolvedor (nenhum servidor nosso), local-first, nunca sincronizar o SQLite
aberto (spec §13), tokens só no cofre do sistema, nada sai sem o usuário saber.

## Decisão
- **Onde:** a pasta oculta do app (`appDataFolder`) no Google Drive do próprio
  usuário, com o escopo `drive.appdata`, que não enxerga nenhum outro arquivo e é
  "não sensível" (sem auditoria do Google). Classe de custo C.
- **O que vai:** as linhas inteiras das tabelas sincronizáveis (as que têm `id`,
  `updated_at`, `version`, `device_id` e `deleted_at`), descobertas pelo próprio
  schema. Não vão: `user_settings` (ajustes do aparelho), licença, chaves de IA e
  os arquivos de mídia (só o caminho, que no outro aparelho aparece como ausente).
- **Formato:** cada aparelho só escreve arquivos dele, então dois aparelhos nunca
  disputam o mesmo arquivo:
  - `imx1-c-<aparelho>-<n>.json.gz`: o n-ésimo lote de alterações (até 2.000 linhas);
  - `imx1-s-<aparelho>-<n>.json.gz`: tudo o que o aparelho tinha depois do lote n,
    com o último lote de cada aparelho incluído (`covers`); um a cada 50 lotes;
  - `imx1-d-<aparelho>.json`: nome e versão, para a lista de aparelhos.
  Cada aparelho guarda, em `sync_metadata`, até que lote já aplicou de cada um.
- **Conflitos:** vence a escrita mais nova por `updated_at`, depois `version`,
  depois `device_id`. A ADR 0002 previa `version` primeiro; mudou porque dez
  edições offline num aparelho não devem vencer uma edição mais recente no outro.
- **Aplicar:** uma transação com `defer_foreign_keys`, pais antes de filhos,
  `INSERT … ON CONFLICT(id) DO UPDATE` (nunca `INSERT OR REPLACE`, que apaga e
  dispara cascatas) e os triggers do change log desligados por `applying_remote`.
- **Regras de unicidade:** dois aparelhos podem criar a mesma etiqueta (ou série,
  modelo…) antes de se encontrarem. Fica a de id menor (UUIDv7 mais antigo) em
  todos os aparelhos; a outra vira exclusão lógica, fica registrada em
  `sync_merges` (migração 0008) e o que apontava para ela passa a apontar para a
  que ficou. Descoberto pelos índices únicos do schema, sem lista à mão.
- **Versões diferentes:** um lote de schema mais novo que o local faz o aparelho
  parar de receber (continua enviando) e pedir atualização, em vez de aplicar pela
  metade.
- **Limpeza:** ao gravar um snapshot, o aparelho apaga os lotes dele cobertos pelo
  snapshot anterior e mantém os dois últimos snapshots. Quem ficou para trás (ou
  chega agora) lê o snapshot do aparelho e depois os lotes seguintes.
- **Banco copiado:** cada instalação guarda um marcador fora do banco
  (`sync-installation`). Se o banco aberto tem o marcador de outra instalação (um
  backup do computador restaurado no celular), ele ganha um novo `device_id` e
  recomeça a troca, para dois aparelhos nunca escreverem com o mesmo id.
- **Login:** no computador, OAuth para apps de desktop (navegador, PKCE, retorno em
  127.0.0.1) com o refresh token no cofre do sistema. No Android, Google Identity
  Services (`AuthorizationClient`), que guarda o consentimento e entrega tokens
  curtos a cada pedido: nada é guardado no celular. O plugin Kotlin
  (`src-tauri/android/GoogleAuthPlugin.kt`) entra no projeto gerado pelo
  `scripts/build-android.sh`.
- **Quando roda:** só com a sincronização ligada e o app aberto. Envia 15 s depois
  da última alteração (ou no máximo 60 s depois da primeira pendente), busca as dos
  outros a cada 2 minutos e ao voltar para o app. Falhas esperam mais a cada
  tentativa (até 15 min); login expirado espera o usuário.
- **Configuração:** o ID e a chave do cliente OAuth entram na compilação pelos
  segredos `IMUNIXX_GOOGLE_CLIENT_ID`/`_SECRET` (docs/GOOGLE-CLOUD.md). Sem eles o
  app mostra que a sincronização ainda não está ativa nesta versão.

## Consequências
- Funciona entre qualquer número de aparelhos, sem servidor e sem custo.
- O espaço usado é da conta Google do usuário (texto comprimido, pequeno).
- Edições simultâneas do mesmo campo em dois aparelhos: fica a mais nova, a outra
  se perde. Texto longo com mescla (Automerge) fica para depois, se fizer falta.
- Mídia não sincroniza; o Asset Manager já mostra arquivos ausentes.
- Restaurar um backup com a sincronização ligada traz de volta, na próxima rodada,
  as alterações mais novas que estão no Drive.
