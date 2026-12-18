# ADR 0008 — Nome IMUNIXX

Status: aceito (18/12/2026, decisão do responsável pelo produto)

## Contexto
O produto passa a se chamar **IMUNIXX**, nome reservado na Microsoft Store. O
identificador do app acompanha o nome: `app.creatordoc.desktop` passa a ser
`app.imunixx.desktop`. A pasta de dados no Windows deriva do identificador, então
ela também muda: `%APPDATA%\app.creatordoc.desktop` vira
`%APPDATA%\app.imunixx.desktop`.

## Decisões
1. **Nome visível**: IMUNIXX em toda a interface, no título da janela, nos
   instaladores, no `productName` e no manifesto da Loja. Nomes internos ficam
   como estão, porque não aparecem ao usuário e mudar traria risco sem ganho:
   - o crate `creatordoc`;
   - o arquivo `creatordoc.sqlite3`;
   - o prefixo `creatordoc_` dos backups;
   - os repositórios `creatordoc` e `creatordoc-releases`.
2. **Dados copiados, nunca movidos** (`src-tauri/src/legacy.rs`). Na primeira
   abertura da cópia direta, se a pasta nova não tem banco e a antiga tem:
   - o banco é copiado com `VACUUM INTO`, que inclui o que ainda está no WAL;
   - os backups são copiados;
   - a pasta antiga não é alterada.

   Se o banco antigo não abrir, os arquivos são copiados como estão, e a tela de
   recuperação cuida deles. A interface avisa uma vez que os dados vieram junto
   (`app_status.legacyDataImported`). A cópia da Loja começa do zero.
3. **Atualizador**: a chave e o endpoint não mudam. O CreatorDoc 0.1.0 instalado
   encontra a 0.1.1 em `creatordoc-releases` e instala o IMUNIXX. Como o
   `productName` mudou, o instalador novo vai para outra pasta e o CreatorDoc
   antigo continua instalado. As notas da versão explicam como desinstalá-lo sem
   apagar os dados. Não há desinstalação automática: o desinstalador antigo pode
   oferecer apagar dados, e isso fere a regra de nunca apagar dados do usuário.

## Consequências
- Quem tinha a 0.1.0 (4 downloads) fica com dois atalhos até desinstalar o antigo.
- A política de privacidade, o README público, os textos da Loja e as capturas
  usam o nome novo.
