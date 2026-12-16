# ADR 0001 — Rust é dono dos dados; o domínio vive em TypeScript

**Status:** aceito (16/12/2026)

## Contexto
O spec pede Tauri 2 + Rust para operações nativas, SQLite local, testes de
persistência e uma interface que precisa ser revisada visualmente com frequência.

## Opções
1. Domínio inteiro em Rust (um comando por operação).
2. `tauri-plugin-sql` direto do frontend.
3. **Rust é dono da conexão e das operações nativas; repositórios em TS sobre uma
   interface `SqlDriver`** com implementações desktop, navegador e testes.

## Decisão
Opção 3.
- Uma única implementação da lógica de domínio, testada contra SQLite real
  (sql.js) em milissegundos, e a mesma que roda no app.
- Rust mantém o que precisa ser nativo e confiável: conexão única, transações,
  migrações com backup prévio, backup/restauração/recuperação, arquivos e, no
  futuro, credenciais, sync e atualizações.
- A interface pode ser desenvolvida no navegador com dados reais persistidos.

## Consequências e salvaguardas
- A ponte SQL aceita só leitura (`db_select`, verificada com `stmt.readonly()`) e
  lotes atômicos (`db_batch`); recusa ATTACH, PRAGMA, VACUUM, extensões e a tabela
  de migrações. O guard é espelhado no driver do navegador para os testes falharem
  igual.
- O webview carrega apenas código local empacotado (CSP restritiva).
- Valores do usuário sempre entram por parâmetros, nunca concatenados em SQL.
- Tokens OAuth (Fase 3) não passarão por essa ponte: ficarão no Credential Manager,
  acessados só por comandos Rust dedicados.
