# ADR 0017 — TikTok (rascunhos) e arquivos no celular

**Status:** aceito (21/12/2026), pedido do responsável pelo produto para o envio do
app à revisão do TikTok e para guardar as mídias também no celular.

## Contexto
- O Publisher (ADR 0015) prepara a publicação e manda o usuário terminar no app
  oficial. O TikTok oferece o Login Kit e a Content Posting API, que permitem
  mandar um vídeo para a caixa de entrada do app do TikTok como rascunho.
- A revisão do TikTok pede um vídeo do app real mostrando onde o usuário conecta a
  conta, Termos de uso e Política de privacidade publicados.
- No Android, os arquivos escolhidos vinham como `content://` e o núcleo não os lia
  (ADR 0014): o Asset Manager, o Publisher e o Carousel Studio ficavam limitados.
- Regras: custo zero, só OAuth oficial, token só no cofre do sistema, nada é
  publicado em nome do usuário sem ele ver o que sai.

## Decisão
### TikTok
- **Escopos:** `user.info.basic` (nome e foto da conta conectada) e `video.upload`
  (enviar para rascunhos). Não pedimos `video.publish`: o IMUNIXX nunca publica;
  o usuário termina a publicação no app do TikTok (legenda, som, privacidade).
- **Onde:** só no aplicativo para Windows. Login por PKCE no navegador do sistema;
  o TikTok volta para a página `callback.html` do site (GitHub Pages), que repassa
  `code` e `state` para `http://localhost:47615/callback`, onde o app escuta só
  durante o login e confere o `state`. O endereço de retorno pode ser trocado na
  compilação (`IMUNIXX_TIKTOK_REDIRECT_URI`).
- **Segredos:** `client_key` e `client_secret` entram na compilação pelos segredos do
  GitHub (`IMUNIXX_TIKTOK_CLIENT_KEY`/`_SECRET`); sem eles a seção avisa que a
  conexão ainda não está ativada nesta versão. O token do usuário fica no cofre do Windows (conta
  `tiktok`), nunca no SQLite, nos backups nem na sincronização.
- **Envio:** o núcleo Rust lê o arquivo e envia em pedaços (até 64 MB num pedaço só;
  acima disso pedaços de 10 MB, com até 3 tentativas cada), só para endereços HTTPS
  `*.tiktokapis.com`, e acompanha o estado até "na caixa de entrada". Antes de
  enviar, a tela mostra o arquivo, o tamanho e a conta. Um envio por vez.
- **Celular:** o login do TikTok no Android exige o SDK do TikTok e o app registrado
  também como plataforma Android, e o próprio Android já entrega arquivos a outros apps.
  Por isso, no celular, "Enviar para o TikTok" copia o texto e abre o app do TikTok
  pelo compartilhamento do Android, com o vídeo. Nada de login nem token.
- **Classe de custo:** C (gratuita, conta do usuário).

### Arquivos no celular
- Plugin Kotlin `MediaPlugin` (`src-tauri/android/`): seletor do sistema com
  permissão persistente, informações do arquivo, leitura de imagem (até 25 MB),
  abrir num app, compartilhar e salvar na galeria (álbum IMUNIXX, Android 10+).
- O caminho guardado é `content://…#nome`, para mostrar o nome sem perguntar ao
  sistema. Arquivo do celular só é conferido no celular, e do computador só no
  computador; no outro aparelho aparece como "no celular" ou "no computador".
- Exportar slides do Carousel Studio no celular salva na galeria; se falhar, cai na
  pasta Download/IMUNIXX como antes.

## Consequências
- Para ativar o TikTok o responsável salva os segredos e lança de novo (docs/TIKTOK.md).
  Enquanto o app não for aprovado, só contas de teste (sandbox) conseguem conectar.
- O Android guarda um número limitado de permissões persistentes por app (128 ou
  512, conforme a versão); acima disso as mais antigas deixam de abrir. O arquivo
  continua listado como ausente, nunca é apagado.
- Os arquivos de mídia continuam fora da sincronização (só o caminho vai).


## Atualização (22/12/2026): caminho pelo navegador
A revisão de produção do TikTok recusou o app por usar site em `github.io` (pede
domínio próprio) e o responsável pelo produto escolheu não pagar domínio. O app fica
em sandbox. No computador, **Enviar para o TikTok** passa a copiar a legenda, mostrar
o vídeo na pasta e abrir `https://www.tiktok.com/upload` no navegador — sem API, sem
login no IMUNIXX, nada enviado pelo app. O envio por API (Login Kit + Content Posting
API) fica para as contas de teste do sandbox, recolhido em Configurações → TikTok. Se
um dia houver domínio próprio e aprovação, basta trocar as chaves: o código continua.
