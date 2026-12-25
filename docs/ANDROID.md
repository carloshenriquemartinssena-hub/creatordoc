# IMUNIXX no Android

O IMUNIXX roda no Android como um APK instalado direto, baixado da página de
versões no GitHub (ou pela landing page). Ainda não está na Google Play.
Decisão registrada no ADR 0014.

## O que funciona igual ao computador
- Todos os módulos locais: ideias, quadro, calendário, produtividade, Preflight
  sem IA, Gancho e Capa, Séries, Experimentos, templates, The Viral Web.
- Banco SQLite local, migrações, backups automáticos e manuais, restaurar um
  backup da lista, recuperação de arquivo danificado.
- Licença e teste grátis de 15 dias (a mesma chave `IMX1` do Windows).
- Notificações locais (o Android pede permissão na primeira vez).
- Exportar dados: o arquivo vai para `Download/IMUNIXX/` do celular. Nada é
  sobrescrito: um nome repetido ganha " (2)", " (3)"...
- Arquivos do celular (desde a 0.8.0, ADR 0017): o seletor do Android no Asset
  Manager, nos conteúdos, na Criação rápida, no Publisher e nas imagens do Carousel
  Studio. O IMUNIXX guarda só a referência (`content://…#nome`) com permissão
  persistente; o arquivo continua onde está. "Abrir o arquivo" abre no app padrão.
  O Android limita essas permissões (128 ou 512 por app); acima disso as mais
  antigas deixam de abrir e o arquivo aparece como ausente, sem ser apagado.
- Sincronização com o computador pela conta Google (0.16: nada se perde quando os
  dois mudam; Diferenças para escolher). Com **Levar também os arquivos** ligado,
  os vídeos e imagens vão e vêm só no Wi-Fi (permissão `ACCESS_NETWORK_STATE`,
  adicionada pelo `scripts/build-android.sh`); os recebidos ficam em
  `Download/IMUNIXX/` (Android 10+).
- Slides do Carousel Studio vão para a galeria (álbum IMUNIXX, Android 10+; antes
  disso, `Download/IMUNIXX/`).
- Publisher: **Enviar para o TikTok** copia o texto e abre o app do TikTok com o
  vídeo; **Compartilhar** manda o arquivo para qualquer app.

## IA no celular (0.15.0)
- **Cofre**: `VaultPlugin.kt` cria uma chave AES-256-GCM no Android Keystore e
  guarda só a chave de API cifrada, nas preferências privadas do app. O núcleo
  Rust é o único que pede o segredo (`ai/vault.rs`, `#[cfg(mobile)]`); a
  interface só sabe se há chave. Se o Keystore perder a chave (celular
  restaurado), o segredo antigo é descartado e a pessoa conecta de novo.
- **Login do OpenRouter** e chaves de API funcionam como no computador. O Ollama
  não aparece (roda só no computador).
- **"Usar o app da sua IA"**: em todo botão de IA, o app copia o pedido; a pessoa
  cola no ChatGPT, Gemini, Claude ou Copilot e traz a resposta. Nada é enviado
  pelo IMUNIXX, então não há chave nem consentimento de provedor.

## O que ainda não funciona no celular (e por quê)
| Recurso | Motivo | O que a tela mostra |
|---|---|---|
| Atualização automática | O atualizador assinado é do Windows. No Android o app baixa o APK da versão nova (GitHub Releases), confere o arquivo e abre o instalador do Android por cima (os dados ficam). | Configurações → Avançado → Atualizações → Atualizar. Na primeira vez o Android pede a permissão "instalar apps desconhecidos" para o IMUNIXX. Quem está na 0.8.0 instala a 0.9.0 uma vez pelo navegador (o botão antigo não funcionava). |
| Restaurar de um arquivo escolhido / abrir pasta | O restaurador lê caminhos de arquivo comuns, não links `content://`; o Android não tem "mostrar na pasta". | Botões escondidos |
| Conectar a conta do TikTok | O login do TikTok no Android exige o SDK deles (ADR 0017). Não faz falta: o envio usa o compartilhamento do Android. | Ajustes → TikTok explica |

## Onde ficam os dados
Na pasta privada do app (só o IMUNIXX lê). **Desinstalar o app apaga essa
pasta** — por isso, antes de desinstalar, exporte os dados (Ajustes → Exportar).
Instalar uma versão nova por cima não apaga nada.

O relógio do teste grátis também fica nessa pasta. Reinstalar do zero começa
um teste novo; a chave de licença continua valendo.

## Como a versão é montada (CI)
O job `android` do `build-windows.yml` (em PRs e na `main`) e o job
`publish-android` do `release.yml` rodam em Ubuntu:

1. Java 17, Android SDK e NDK do runner, alvos Rust do Android.
2. `pnpm tauri android init --ci` (o projeto Android é gerado na hora, não fica
   no repositório) e `pnpm tauri icon` com o ícone oficial. O `MainActivity.kt`
   gerado é trocado por `src-tauri/android/MainActivity.kt`: o modelo do Tauri
   desenha o app por baixo da barra de status (hora, Wi-Fi, bateria); o nosso
   afasta o conteúdo das barras do sistema, do recorte da câmera e do teclado.
   O teste no emulador confere que o app começa abaixo da barra de status.
3. `pnpm tauri android build --apk --ci` (um APK universal).
4. `zipalign` e `apksigner` com a chave de assinatura.

### A chave de assinatura
O Android só instala por cima uma versão assinada **com a mesma chave**. Perder
a chave obriga todos a desinstalar (e perder dados não exportados), então:

1. Abra `tools/android/assinatura.html` no seu navegador (baixe o arquivo do
   GitHub com "Download raw file" e abra com duplo clique). Tudo é gerado no
   seu computador; nada é enviado.
2. Clique em **Gerar chave**, depois em **Baixar cópia de segurança** e guarde
   o `.txt` em dois lugares seguros (por exemplo um pendrive e um cofre de
   senhas). Não mande essa chave para ninguém, nem para o Claude.
3. No repositório `creatordoc`: Settings → Secrets and variables → Actions →
   New repository secret. Crie `ANDROID_SIGNING_KEY` com o primeiro campo e
   `ANDROID_SIGNING_CERT` com o segundo.

Sem esses segredos, o CI de PR assina com uma chave descartável (o APK serve
só para teste) e o `release.yml` não publica APK nenhum.

A impressão digital SHA-256 do certificado aparece na página; ela identifica
o app e pode ser publicada (por exemplo para conferência do download).

## Instalar (usuário)
1. No celular, abra o link fixo
   `https://github.com/carloshenriquemartinssena-hub/creatordoc-releases/releases/latest/download/IMUNIXX-android.apk`
   (sempre a versão mais nova) ou, na página de versões, `IMUNIXX_x.y.z_android.apk`.
2. O Android pergunta se o navegador pode instalar apps de fontes
   desconhecidas: permita só para esse download.
3. Abra o IMUNIXX. Da 0.9.0 em diante, atualize pelo próprio app (Configurações →
   Avançado → Atualizações); também dá para repetir o download com a versão nova
   (os dados ficam).
