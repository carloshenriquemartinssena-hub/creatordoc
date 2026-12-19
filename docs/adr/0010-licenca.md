# ADR 0010 — Licença vitalícia e teste grátis

Status: aceito (18/12/2026, decisões do responsável pelo produto)

## Contexto
O IMUNIXX passa a ser pago, com pagamento único e acesso vitalício. As
decisões do responsável pelo produto:

- **Preço**: R$ 78,90, igual na Microsoft Store e na venda direta.
- **Teste grátis**: 15 dias.
- **Venda direta**: Hotmart, Kiwify e Ticto.
- **Entrega**: a chave é gerada sozinha e chega por e-mail logo depois da compra.
- **Quem usou o beta grátis** também compra, depois do próprio teste.
- **Fim do teste**: no dia e na hora exatos. Nesse momento o app bloqueia,
  sugere a compra e explica como ela funciona.

As regras do projeto continuam valendo:

- Custo zero para o desenvolvedor: nenhum servidor nosso, nenhum serviço pago.
- Nunca apagar dados do usuário.
- Nada escondido.

A Hotmart e a Kiwify não geram chaves de licença para software. A Microsoft
Store controla compra e teste da cópia dela, mas quem bloqueia o app no fim do
teste é o próprio app.

## Decisões

### 1. Chave assinada, conferida sem internet
A chave tem o formato `IMX1.<dados>.<assinatura>`, em base64url.

- **Dados**: um JSON com `v`, `p` = "imunixx", `t` = "lifetime", nome, e-mail,
  pedido, plataforma e data de emissão.
- **Assinatura**: RSASSA-PKCS1-v1_5 com SHA-256, feita com a chave privada do
  vendedor.
- **Conferência**: o app confere com a chave pública embutida
  (`src-tauri/license/public-key.txt`), usando `ring` no Rust. Ninguém
  consegue inventar uma chave, e não existe servidor de ativação.
- **Chave pessoal**: ela traz o nome e o e-mail do comprador, mostrados em
  **Ajustes → Licença**. Isso desestimula repassar a chave. Sem servidor, o app
  não consegue impedir o repasse nem revogar uma chave depois de um reembolso.
  Aceitamos esse limite em troca de custo zero e de funcionar offline.
- **Onde a chave fica**: no cofre do Windows (`license.key`) e em
  `<dados>/license/key`. Basta uma das duas cópias.
- **A chave privada nunca entra no repositório.** Ela é criada no computador do
  vendedor (`tools/licenca/licencas.html`) e fica nas propriedades do Apps
  Script e na cópia de segurança dele. O release só é publicado com a chave
  pública do vendedor, nunca vazia nem a de teste
  (`.github/workflows/release.yml`).

### 2. Entrega automática pelo Google Apps Script do vendedor
Ver `tools/licenca/apps-script.gs` e `docs/LICENCAS.md`.

- Um web app, na conta Google do vendedor, recebe o aviso de venda
  (webhook) da Hotmart, da Kiwify e da Ticto.
- Ele gera a chave, registra a venda na planilha e envia o e-mail.
- Não custa nada. O Gmail comum envia cerca de 100 e-mails por dia.
- O endereço do webhook leva um segredo. Uma mesma venda (plataforma + pedido)
  nunca gera duas chaves.
- Os nomes dos campos de cada plataforma podem mudar, por isso a leitura é
  tolerante. A aba "Recebidos" guarda cada aviso, para conferir.
- O aplicativo nunca fala com esse script.

### 3. Teste grátis de 15 dias, contado no Rust
- Começa na primeira abertura de uma versão com licença, inclusive para quem
  já usava o beta.
- O início e a última hora vista ficam no cofre do Windows e num arquivo ao
  lado dos dados.
- Vale o início mais antigo e a hora vista mais recente. Assim:
  - reinstalar não reinicia o teste;
  - apagar uma das cópias não reinicia o teste;
  - atrasar o relógio não dá dias extras. Há uma tolerância de 10 minutos, e o
    app avisa quando o relógio está atrasado;
  - um relógio que segue atrasado por 24 horas do próprio tempo volta a ser
    aceito. Isso corrige um salto para o futuro que aconteceu uma vez, como uma
    data errada ao ligar o computador. Quem atrasa o relógio de propósito só
    ganha dias enquanto viver com o relógio errado.
- O fim é `início + 15 × 24 h`, no milissegundo.
- A interface marca um temporizador para esse instante e confere o relógio a
  cada 30 s, para o caso de o computador ter dormido. No fim, ela pergunta de
  novo ao Rust.

### 4. Cópias da Microsoft Store
- O Windows informa a licença por `StoreContext.GetAppLicenseAsync`
  (`src-tauri/src/license/store.rs`): ativa, em teste e fim do teste.
- A última resposta fica guardada, para quando o Windows não puder responder.
- Sem resposta nenhuma, ou sem licença da Store (pacote instalado fora da
  Store), vale o teste local de 15 dias.
- A compra é feita na página do app na Store (`ms-windows-store://pdp/`).
- **Já comprei, verificar** pergunta de novo.
- Uma chave comprada fora também libera a cópia da Store.
- No Partner Center: preço de R$ 78,90 e avaliação de 15 dias.
- **Regra da Microsoft**: quando um app grátis passa a ser pago, quem já o
  baixou de graça continua com a licença completa, e o Windows responde
  "ativa, sem teste". O app não tem como diferenciar essas pessoas de quem
  pagou. Por isso, o primeiro envio à Store deve ser o pacote 0.3.0, já pago
  e com a avaliação de 15 dias. Até 18/12/2026, o IMUNIXX não tinha sido
  publicado na Store. Se ele for publicado de graça antes disso, quem baixar
  nesse período fica com acesso vitalício, uma exceção à regra do beta.
- **Pacote da Store só com a chave do vendedor**: `build-msix.ps1` e o CI não
  geram o pacote da Store sem a chave pública
  (`scripts/check-license-key.mjs`). Sem ela, uma chave comprada fora não
  liberaria a cópia da Store.

### 5. O bloqueio não toca nos dados
Com o teste encerrado, a tela de bloqueio fica na frente do app e mostra os
itens abaixo. Ela é um `<dialog>` modal sobre o app, que continua montado por
baixo, então o que estava sendo digitado não se perde.

- o preço;
- como funciona a compra;
- os botões Comprar, Tenho uma chave e, na Store, Já comprei;
- **Exportar meus dados**.

O banco, os backups e os arquivos ficam intactos. Se a licença não puder ser
lida por algum erro, o app abre normalmente: um defeito nosso nunca tranca o
usuário fora do próprio trabalho.

## Consequências
- O comprador não precisa de conta nem de internet para ativar.
- Uma chave repassada continua funcionando. O nome e o e-mail dentro dela são
  o único freio.
- Trocar a chave privada invalida todas as chaves já vendidas. Ela nunca deve
  ser trocada, e a cópia de segurança precisa ser guardada.
- Os links de compra ficam na seção "Comprar" do README do repositório de
  instaladores, e o app abre essa página. Mudar de plataforma não exige versão
  nova do app.
