# Projeto do Google Cloud (sincronização)

A sincronização entre celular e computador (ADR 0016) usa a conta Google de cada
usuário. Para o Google deixar o IMUNIXX pedir esse acesso, o responsável pelo
produto cria **um projeto gratuito** no Google Cloud, uma vez. Não há servidor nem
cobrança: os arquivos ficam no Drive de cada usuário.

Permissão pedida: **só `drive.appdata`**, uma pasta oculta que só o IMUNIXX vê. É
um escopo "não sensível": o Google não exige auditoria para ele.

## 1. Criar o projeto e ativar a API

1. Entre em https://console.cloud.google.com com a conta do produto.
2. No seletor de projetos (topo), **Novo projeto** → nome `IMUNIXX` → Criar.
3. Menu → **APIs e serviços → Biblioteca** → procure **Google Drive API** → **Ativar**.

## 2. Tela de consentimento (Google Auth Platform)

Menu → **APIs e serviços → Tela de permissão OAuth** (ou "Google Auth Platform").

1. **Branding**: nome do app `IMUNIXX`, e-mail de suporte (o do produto), e-mail do
   desenvolvedor. Não envie logotipo por enquanto (logotipo exige verificação de marca).
   - Página inicial: `https://carloshenriquemartinssena-hub.github.io/creatordoc-releases/`
   - Política de privacidade: `https://carloshenriquemartinssena-hub.github.io/creatordoc-releases/privacidade.html`
   - Termos de serviço: em branco.
   - Domínio autorizado: `carloshenriquemartinssena-hub.github.io`
   - Não use links em `github.com`: o Google exige que o domínio de cada link seja
     autorizado, e `github.com` não é nosso. Para colocar o app em produção, a
     página inicial e a política são obrigatórias, por isso o site (GitHub Pages
     do repositório público) precisa estar no ar.
2. **Público**: tipo **Externo**.
3. **Acesso a dados → Adicionar ou remover escopos**: marque só
   `https://www.googleapis.com/auth/drive.appdata` → Atualizar → Salvar.
4. **Público → Publicar app** (sair do modo "Teste"). Isso é importante: em modo
   de teste só 100 contas cadastradas entram e o login expira a cada 7 dias.
   Com apenas esse escopo, publicar não pede verificação.

Sem a verificação de marca, a tela de login do Google pode mostrar o endereço do
projeto no lugar do nome "IMUNIXX". Funciona igual. A verificação de marca é
opcional e pode ser feita depois (exige domínio próprio verificado).

## 3. Cliente para o computador (Windows)

**Clientes → Criar cliente**:

- Tipo de aplicativo: **App para computador** (Desktop app)
- Nome: `IMUNIXX Windows`

Ao criar, o Google mostra o **ID do cliente** (termina em
`.apps.googleusercontent.com`) e a **chave secreta do cliente**. Para apps de
computador o Google não trata essa chave como segredo, mas ela fica fora do
repositório mesmo assim.

## 4. Cliente para o Android

**Clientes → Criar cliente** de novo:

- Tipo de aplicativo: **Android**
- Nome: `IMUNIXX Android`
- Nome do pacote: `app.imunixx.android`
- Impressão digital SHA-1 do certificado (da chave que assina o APK desde a 0.5.0):

```
BB:EA:61:5B:46:ED:F4:35:BA:27:BF:26:02:3E:5D:E9:82:0E:3D:6D
```

Esse cliente não tem chave secreta e não precisa ser copiado para lugar nenhum: o
Google reconhece o app pelo pacote e pela assinatura.

## 5. Guardar no GitHub

No repositório `creatordoc`: **Settings → Secrets and variables → Actions →
New repository secret**, um para cada:

| Nome | Valor |
|------|-------|
| `IMUNIXX_GOOGLE_CLIENT_ID` | o ID do cliente do passo 3 |
| `IMUNIXX_GOOGLE_CLIENT_SECRET` | a chave secreta do passo 3 |

Não cole esses valores no chat nem em arquivos. A próxima versão lançada (push em
`release/vX.Y.Z`) já sai com a sincronização ativa no Windows e no Android. Sem os
segredos, o app mostra "ainda não tem a sincronização ativada" e nada mais muda.

## Se algo der errado

| O app diz | Causa provável |
|-----------|----------------|
| "A API do Google Drive não está ativada no projeto" | Passo 1.3 |
| Login no navegador mostra "app bloqueado" ou "acesso negado" | O app ainda está em modo de teste (passo 2.4) |
| Android: "O Google não autorizou o acesso" | Cliente Android com pacote ou SHA-1 diferentes (passo 4) |
| "O acesso ao Google Drive foi retirado ou expirou" | O usuário removeu o acesso em myaccount.google.com; basta conectar de novo |
