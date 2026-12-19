# Como lançar uma versão

Os instaladores e o manifesto de atualização (`latest.json`) ficam no repositório
**público** `carloshenriquemartinssena-hub/creatordoc-releases`. O código continua
privado. O workflow `.github/workflows/release.yml` compila, assina e publica.

## Configuração (uma vez)
No repositório **creatordoc** (privado), crie estes *secrets* de Actions em
Settings → Secrets and variables → Actions → New repository secret:

| Nome | Valor |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | O conteúdo inteiro do arquivo `creatordoc-updater.key` |
| `RELEASES_TOKEN` | Um token *fine-grained* com acesso só ao repositório `creatordoc-releases` e a permissão **Contents: Read and write** |
| `ANDROID_SIGNING_KEY` | O primeiro campo de `tools/android/assinatura.html` (a partir da 0.5.0; ver `docs/ANDROID.md`) |
| `ANDROID_SIGNING_CERT` | O segundo campo da mesma página, da mesma geração |

Guarde uma cópia da chave privada fora do GitHub, por exemplo num gerenciador de
senhas. A chave pública correspondente está em `src-tauri/tauri.conf.json`
(`plugins.updater.pubkey`). Sem a chave privada, nenhuma versão nova consegue ser
instalada pelo atualizador dos apps já distribuídos. Os usuários teriam de baixar
o instalador à mão uma vez.

Os tokens *fine-grained* expiram. Ao renovar o token, atualize o secret
`RELEASES_TOKEN`.

A partir da 0.3.0, o release também exige a **chave pública de licença** do
vendedor em `src-tauri/license/public-key.txt` (ADR 0010, `docs/LICENCAS.md`).
O job `verify` falha se o arquivo estiver vazio ou tiver a chave de teste. Antes
do primeiro release pago, os links de compra precisam estar na seção "Comprar"
do README do `creatordoc-releases`, que é a página aberta pelo botão **Comprar**.

## A cada versão
1. Suba a versão nos três lugares: `package.json`, `src-tauri/Cargo.toml` e
   `src-tauri/tauri.conf.json`.
2. Escreva as notas em `docs/releases/vX.Y.Z.md`. Elas viram o texto da release.
3. Junte na `main` e envie uma branch com o nome da versão:
   `git push origin main:release/vX.Y.Z`.
4. O workflow confere se a branch bate com a versão, roda os testes e publica a
   release no repositório público, com os instaladores, as assinaturas e o
   `latest.json`. A tag `vX.Y.Z` é criada lá.

Os apps instalados que procuram atualizações encontram a versão nova em
`releases/latest/download/latest.json`.

## Se a publicação falhar
O primeiro passo do job `publish-windows` confere as duas chaves e diz qual está
errada. Corrija o secret e envie um novo commit para a mesma branch
(`git push origin main:release/vX.Y.Z`). Reenviar o mesmo commit não dispara o
workflow de novo. Uma release só aparece no repositório público quando tudo deu
certo.
