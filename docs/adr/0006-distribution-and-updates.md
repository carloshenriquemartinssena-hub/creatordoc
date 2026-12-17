# ADR 0006 — Distribuição, atualizações e versão beta

Status: aceito (v1, 17/12/2026, aprovado pelo responsável pelo produto)

## Contexto
A primeira versão sai em 18/12/2026, como beta. O código é privado. Os usuários
precisam de três coisas:
- um lugar público para baixar o instalador;
- atualizações sem cobrança, porque a licença é vitalícia;
- um canal para mandar sugestões.

Nada disso pode custar ao desenvolvedor (expansão §15).

## Decisões
1. **Repositório público só de instaladores**, `creatordoc-releases`. Ele guarda
   as releases do GitHub: instaladores `.exe` e `.msi`, assinaturas e `latest.json`.
   Não guarda código. Classe C: gratuito.
2. **Atualizador oficial do Tauri** (`tauri-plugin-updater`):
   - Endpoint: `releases/latest/download/latest.json` do repositório público.
   - Cada pacote é assinado com uma chave minisign. A chave pública vai embutida
     no app. A privada fica só no secret de Actions e numa cópia do responsável.
     O app recusa pacote sem assinatura válida.
   - Antes de instalar, o app faz um backup completo. A versão nova roda as
     próprias migrações, que fazem outro backup (`pre_migration`).
   - Ao abrir, o app procura atualizações uma vez, de forma silenciosa. O ajuste
     "Procurar atualizações ao abrir" desliga isso, e "Procurar atualizações"
     permite checar à mão.
   - Nada é instalado sem o clique do usuário. O instalador NSIS roda em modo
     passivo.
3. **Publicação pelo workflow `release.yml`**, disparado pelo envio da branch
   `release/vX.Y.Z`. A tag é criada no repositório público:
   - confere que a branch bate com as três declarações de versão;
   - roda os testes e a checagem de recursos não liberados;
   - publica com `tauri-action` no repositório público, usando um token
     *fine-grained* restrito a ele.
4. **Sugestões** pela aba Discussions do repositório público, abertas no navegador
   (classe C). Sem servidor próprio e sem coleta automática. Para escrever é
   preciso uma conta gratuita no GitHub.
5. **Selo "Beta"** ao lado do nome, na barra lateral e em Settings → Sobre,
   controlado por `BETA` em `src/app/links.ts`. O aviso do SmartScreen fica nas
   notas da release (instalador sem assinatura de código; ver ROADMAP 1.3).

## Consequências
- Perder a chave privada impede atualizar pelo app. O usuário teria de reinstalar
  à mão uma vez. Por isso a chave fica em dois lugares.
- Releases marcadas como *prerelease* não aparecem em `releases/latest`. Uma beta
  é publicada como release normal, e o selo Beta comunica o estágio.
- Para lançar uma versão, a versão sobe em `package.json`, `Cargo.toml` e
  `tauri.conf.json` (docs/RELEASING.md).
