# Publicar o IMUNIXX na Microsoft Store

Por que a Loja: a Microsoft assina o app, o Windows deixa de mostrar o aviso azul
e quem instala só clica em **Obter** (ADR 0007). Tudo aqui é gratuito.

Partes que só o responsável pela conta pode fazer: os passos 1, 2, 4 e 5. O passo 3
é do Claude.

## 1. Criar a conta de desenvolvedor (uma vez, grátis)
1. Acesse **storedeveloper.microsoft.com** e clique em **Get started** (Começar).
2. Entre com a sua conta Microsoft (a mesma do Windows/Outlook serve).
3. Escolha **Individual** (pessoa física). O registro é gratuito.
4. Confirme sua identidade quando for pedido: documento com foto e, às vezes,
   uma selfie. A análise pode levar de minutos a alguns dias.

## 2. Reservar o nome e copiar a identidade do app
1. No Partner Center, abra **Apps e jogos → Novo produto → App MSIX ou PWA**.
2. Reserve o nome **IMUNIXX**. Se já estiver em uso, tente
   "IMUNIXX — Organizador de Conteúdo" e avise o Claude.
3. Abra o app criado → **Gerenciamento de produtos → Identidade do produto**.
4. Copie os três valores e mande para o Claude no chat. Eles não são senhas;
   são públicos e vão dentro do pacote:
   - `Package/Identity/Name` (ex.: `12345Fulano.IMUNIXX`)
   - `Package/Identity/Publisher` (começa com `CN=`)
   - `Package/Properties/PublisherDisplayName`

Identidade do IMUNIXX (gravada em 18/12/2026):
- `Package/Identity/Name`: `IMUNIXX.IMUNIXX`
- `Package/Identity/Publisher`: `CN=8664ED58-03A7-41B9-8B7F-CAADDF96FCA4`
- `Package/Properties/PublisherDisplayName`: `IMUNIXX`
- Store ID `9NVTNN5HM0BW` · https://apps.microsoft.com/detail/9NVTNN5HM0BW

## 3. Gerar o pacote (Claude)
O Claude grava os valores em `src-tauri/store/identity.json`. Daí em diante, o
arquivo `IMUNIXX_X.Y.Z_x64.msix` sai no artefato **imunixx-microsoft-store**:
- de cada publicação de versão (workflow **Release**);
- de cada execução do **Build & test** (pull request ou `main`).

Para baixar: aba **Actions** do repositório `creatordoc` → a execução → no fim da
página, **Artifacts** → **imunixx-microsoft-store**. Descompacte o zip.

## 4. Preencher o envio no Partner Center
Em **Envios → Iniciar envio**, cada seção:

| Seção | O que colocar |
|---|---|
| **Preços e disponibilidade** | Mercados: todos (ou só Brasil). A partir do pacote 0.3.0: preço **R$ 78,90** e **avaliação gratuita de 15 dias** (o app bloqueia sozinho no fim; ADR 0010). O primeiro envio deve ser o 0.3.0 já pago: quem baixar um app grátis mantém a licença completa quando ele passa a ser pago (regra da Microsoft). |
| **Propriedades** | Categoria **Produtividade**. Política de privacidade: `https://github.com/carloshenriquemartinssena-hub/creatordoc-releases/blob/main/PRIVACY.md`. Site: `https://github.com/carloshenriquemartinssena-hub/creatordoc-releases`. |
| **Classificações etárias** | Responda o questionário: o app não tem conteúdo gerado por outras pessoas, nem chat, nem compras, nem localização. O resultado esperado é "Livre". |
| **Pacotes** | Arraste o arquivo `.msix` do passo 3. |
| **Listagens da Store** | Idioma **Português (Brasil)**: copie os textos de `docs/store/listing-pt-BR.md` e envie as capturas de tela de `docs/store/screenshots/`. |
| **Opções de envio** | Em "Funcionalidades restritas", cole a justificativa do `runFullTrust` que está no fim de `docs/store/listing-pt-BR.md`. |

Depois clique em **Enviar para a Store**. A certificação costuma levar de algumas
horas a 3 dias úteis. Se a Microsoft pedir alguma correção, mande o print para o
Claude.

## 5. Depois de publicado
- O link da Loja aparece em **Visão geral do produto**. Mande para o Claude, que
  coloca o link no README do repositório público e nas notas das versões.
- A cada versão nova, o workflow gera o novo `.msix`. Basta criar um envio novo e
  trocar só o pacote, na seção **Pacotes**.

## Notas técnicas
- A cópia da Loja guarda os dados em
  `%LOCALAPPDATA%\Packages\<família do pacote>\LocalState` e não usa o
  atualizador interno. Ver ADR 0007.
- O CI instala e abre um pacote de teste em todo push (job `windows-installer`
  em `build-windows.yml`, scripts `scripts/build-msix.ps1` e `scripts/test-msix.ps1`).
- Gerar o pacote à mão no Windows, depois de `pnpm app:build`:
  `pwsh scripts/build-msix.ps1` (ou `-Test` para a identidade de teste).
