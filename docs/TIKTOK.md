# TikTok — configuração do responsável pelo produto

> **Decisão de 22/12/2026:** o app fica em **Sandbox**. A revisão de produção do TikTok
> exige site em domínio próprio (não aceita `github.io`), e domínio custa dinheiro.
> Para todos os usuários, o **Publisher** usa o caminho que não precisa de aprovação:
> no computador, copia a legenda, mostra o vídeo na pasta e abre a página de envio do
> TikTok no navegador; no celular, entrega o vídeo ao app do TikTok. O envio direto
> para rascunhos (abaixo) continua só para as contas de teste do sandbox, em
> Configurações → TikTok → **Conta de teste do TikTok**.

O IMUNIXX envia vídeos para a caixa de entrada do TikTok como rascunho (ADR 0017).
Para isso existe um app no **TikTok for Developers** (gratuito). Nada aqui exige
servidor nosso.

## 1. O app no TikTok for Developers
- Produtos: **Login Kit** e **Content Posting API** (sem "Direct Post").
- Escopos: **`user.info.basic`** e **`video.upload`**.
- Plataforma: **Área de trabalho** (Desktop). O celular não usa a API: ele envia
  pelo compartilhamento do Android.
- Redirect URI (Login Kit → Desktop):
  `http://localhost:47615/callback` (o TikTok só aceita localhost para Desktop)
- Termos de uso: `https://carloshenriquemartinssena-hub.github.io/creatordoc-releases/termos.html`
- Política de privacidade: `https://carloshenriquemartinssena-hub.github.io/creatordoc-releases/privacidade.html`

Se preferir registrar `http://localhost:47615/callback` como Redirect URI, crie no
repositório a **variável** (não segredo) `IMUNIXX_TIKTOK_REDIRECT_URI` com esse valor
e lance de novo. O app escuta sempre na porta 47615.

## 2. As chaves no GitHub
Em Settings → Secrets and variables → Actions → **Secrets** do repositório do app:
- `IMUNIXX_TIKTOK_CLIENT_KEY`
- `IMUNIXX_TIKTOK_CLIENT_SECRET`

Nunca cole esses valores em chat, issue ou commit. Sem eles a versão sai normalmente
e a seção TikTok diz que a conexão ainda não está ativada nesta versão (o CI avisa).

## 3. Sandbox e produção
- Enquanto o app não é aprovado, use as chaves do **Sandbox** (começam com `sb`) e
  adicione a sua conta do TikTok em **Target users**. Com chave de sandbox, a seção
  TikTok avisa que a conexão está em análise e só contas de teste conseguem conectar.
- Depois da aprovação, troque os dois segredos pelas chaves de produção e lance uma
  versão nova.

## 4. Onde aparece no app (para o vídeo da revisão)
1. **Configurações → TikTok**: o que vai ser pedido, **Conectar TikTok**, a
   autorização no navegador, a conta conectada (nome e foto) e **Desconectar**.
2. **Publisher** → uma publicação com destino TikTok e um vídeo → **Enviar para o
   TikTok**: mostra arquivo, tamanho e conta; **Enviar rascunho**; a barra de
   progresso; o aviso para terminar no app do TikTok.
3. No app do TikTok: o vídeo na caixa de entrada (notificação), pronto para editar e
   publicar.

## 5. Como testar (sandbox)
As chaves entram no app na hora da compilação: uma versão lançada antes de salvar os
segredos continua sem o TikTok. Depois de salvar, é preciso lançar uma versão nova.

No TikTok for Developers, com o app em **Sandbox**:
1. **Target users**: adicione a conta do TikTok que vai testar (só ela consegue conectar).
2. Confira se o sandbox tem os mesmos produtos (Login Kit e Content Posting API), os
   escopos `user.info.basic` e `video.upload` e a Redirect URI do item 1.

No computador (Windows), com a versão nova:
1. **Configurações → TikTok → Conectar TikTok**; o navegador abre o TikTok; entre com
   a conta de teste e autorize. A seção mostra o nome e a foto da conta.
2. **Publisher**: uma publicação com destino TikTok e um vídeo do computador →
   **Enviar para o TikTok** → **Enviar rascunho**.
3. No celular, abra o app do TikTok com a mesma conta: o vídeo chega na caixa de
   entrada (notificação) como rascunho. Termine e publique por lá.

No celular (Android) não há login: **Enviar para o TikTok**, no Publisher, abre o app
do TikTok pelo compartilhamento do Android com o vídeo, e o texto fica copiado. Isso
funciona sem as chaves.
