# ADR 0014 — Android: APK direto pelo GitHub

Status: aceito (19/12/2026). Pedido do responsável pelo produto: "a versão
para celular... principalmente no Android... os usuários façam o download do
aplicativo diretamente no GitHub". Chave de assinatura: "Eu crio no navegador".

## Contexto
O layout já se adapta ao celular (gaveta lateral, inspetores em tela cheia).
O núcleo Tauri 2 compila para Android, mas três dependências do desktop não
têm equivalente pronto: o atualizador assinado, o cofre do sistema (`keyring`)
e os caminhos de arquivo comuns (o seletor do Android devolve `content://`).

## Decisões
- **Mesmo código, mesmo banco.** O app Android é o mesmo frontend e o mesmo
  núcleo Rust; só muda o que não existe lá. Identificador `app.imunixx.android`
  (`tauri.android.conf.json`), para não se confundir com o pacote da Store.
- **Atualizador e `keyring` só no desktop** (`Cargo.toml` por alvo, plugin do
  atualizador com `cfg(desktop)`, permissões em `capabilities/desktop.json`).
  No Android, Ajustes → Atualizações abre a página de versões.
- **Sem IA no celular por enquanto.** O cofre móvel do `OsVault` responde "não
  há chave" e recusa gravar, com mensagem clara. Gravar a chave no SQLite ou num
  arquivo comum violaria a regra dos segredos; a biblioteca `android-keyring`
  se declara experimental. Revisitar com um cofre do Android Keystore.
- **Licença** usa o slot em arquivo na pasta privada do app (o slot do cofre é
  vazio no celular). A chave `IMX1` vale nos dois.
- **Exportar** grava em `Download/IMUNIXX/` (comando `export_to_downloads`),
  sem sobrescrever e só `.json`/`.csv`; se a pasta pública não aceitar, cai na
  pasta de downloads do app.
- **Arquivos do usuário** (Asset Manager, vincular arquivo, restaurar de um
  arquivo, abrir pasta): desligados no Android com aviso, até o núcleo ler
  `content://`. Nada de fingir que funciona.
- **Assinatura**: chave RSA 2048 e certificado autoassinado de 30 anos criados
  no navegador do responsável (`tools/android/assinatura.html`, WebCrypto). A
  chave vai direto para os segredos do GitHub (`ANDROID_SIGNING_KEY`,
  `ANDROID_SIGNING_CERT`) e nunca passa pelo chat nem pelo repositório. O CI de
  PR usa uma chave descartável quando os segredos não existem; a release exige
  os segredos.

## Consequências
- Custo zero (classe C: GitHub Actions e Releases gratuitos).
- Quem desinstala perde os dados não exportados (comportamento do Android);
  a documentação e o aviso de exportação dizem isso.
- A Google Play fica para depois e exigirá AAB e conta de desenvolvedor paga
  (classe D, só com autorização).
