# Licenças: passo a passo do vendedor

Como funciona a venda do IMUNIXX, com a decisão técnica em `docs/adr/0010-licenca.md`:

- Quem compra na **Hotmart**, na **Kiwify** ou na **Ticto** recebe por e-mail,
  na hora, uma chave de licença.
- A chave é gerada por uma planilha do Google, na sua conta, sem custo.
- O comprador cola a chave no app e pronto, sem internet.
- Na **Microsoft Store**, a própria Store vende e controla a licença.

Você faz a configuração uma vez só. São quatro partes:

- **A**: criar as chaves;
- **B**: criar a planilha;
- **C**: ligar as plataformas;
- **D**: configurar a Store.

A seção E reúne o que fazer no dia a dia.

---

## A. Criar o par de chaves (uma vez só)

1. Abra o arquivo `tools/licenca/licencas.html` no Chrome ou no Edge. O Claude
   envia esse arquivo, e ele também fica no GitHub. A página funciona sem
   internet e não envia nada para lugar nenhum.
2. Clique em **Criar o par de chaves**. Aparecem duas chaves:
   - **Chave privada (secreta)**: é ela que assina as licenças.
     - Clique em **Baixar cópia de segurança (.txt)**.
     - Guarde o arquivo em dois lugares seguros, por exemplo um pendrive e o seu
       Google Drive pessoal.
     - **Nunca mande essa chave para ninguém, nem para o Claude.**
     - Se ela se perder, as próximas licenças não podem mais ser geradas.
     - Se ela vazar, qualquer pessoa consegue criar licenças.
   - **Chave pública**: clique em **Copiar chave pública** e mande para o
     Claude no chat. Ela vai dentro do app, para ele conferir as chaves.
3. Não feche a página antes de guardar a chave privada. Ela é usada na parte B.

> Nunca crie um segundo par. Uma chave privada nova invalida todas as licenças
> já vendidas.

## B. Planilha e entrega automática

1. Abra <https://sheets.new> e dê o nome **IMUNIXX — Licenças** à planilha.
2. Instale o script:
   - No menu, abra **Extensões → Apps Script**.
   - Apague o que estiver em `Código.gs`.
   - Cole todo o conteúdo de `tools/licenca/apps-script.gs`.
   - Clique em **Salvar** (ícone de disquete).
3. Crie as duas propriedades:
   - No Apps Script, clique na engrenagem **Configurações do projeto**.
   - Em **Propriedades do script → Adicionar propriedade do script**, crie:
     - `CHAVE_PRIVADA`: cole a chave privada da parte A, inteira.
     - `SEGREDO`: crie uma senha longa só com letras e números, por exemplo 30
       caracteres. Não use espaços nem os símbolos `& ? = # /`. Anote a senha:
       ela vai no endereço do webhook.
   - Clique em **Salvar propriedades do script**.
4. Publique o script como app da Web:
   - Clique em **Implantar → Nova implantação**.
   - Na engrenagem de tipo, escolha **App da Web**.
   - Em **Executar como**, escolha **Eu**.
   - Em **Quem pode acessar**, escolha **Qualquer pessoa**.
   - Clique em **Implantar** e autorize com a sua conta Google.
   - Se o Google mostrar "O Google não verificou este app", clique em
     **Avançado** e depois em **Acessar IMUNIXX (não seguro)**. O script é seu,
     e o aviso aparece porque ele não foi publicado para outras pessoas.
   - Copie o **URL do app da Web**, que termina em `/exec`.
5. Teste:
   - Abra o URL no navegador. A página deve mostrar *IMUNIXX: entrega de
     licenças ativa.*
   - Recarregue a planilha. Aparece o menu **IMUNIXX**.
   - Escolha **IMUNIXX → Enviar uma licença de teste para mim**.
   - O e-mail chega na sua caixa. Cole a chave no app para conferir.
   - Essa licença de teste funciona de verdade: não repasse.

## C. Ligar a Hotmart, a Kiwify e a Ticto

Cada plataforma recebe o mesmo URL, mudando só o nome dela no final:

```
<URL do app da Web>?p=hotmart&s=<SEGREDO>
<URL do app da Web>?p=kiwify&s=<SEGREDO>
<URL do app da Web>?p=ticto&s=<SEGREDO>
```

Os nomes dos menus mudam de vez em quando. Procure por **Webhook** (na Ticto,
às vezes, **Postback**).

- **Hotmart**:
  - Abra **Ferramentas → Webhook (API e notificações)** e cadastre o URL com
    `p=hotmart`.
  - Escolha o produto IMUNIXX e o evento **Compra aprovada**.
- **Kiwify**:
  - Abra **Apps → Webhooks** e crie um webhook com o URL `p=kiwify`.
  - Escolha o produto e o evento **Compra aprovada**.
- **Ticto**:
  - Abra **Integrações → Webhook/Postback** e cadastre o URL com `p=ticto`.
  - Escolha o produto e o evento de venda **aprovada/paga**.

Depois de salvar, use o botão de teste da plataforma, se houver. Cada aviso
aparece na aba **Recebidos** da planilha.

- **Venda aprovada**: gera uma linha na aba **Licenças** e envia o e-mail.
- **Reembolso, boleto gerado e outros eventos**: ficam só em Recebidos.

> Algumas plataformas mostram o envio como "falha", mesmo quando funcionou. O
> Google responde ao webhook com um redirecionamento, e elas estranham isso. A
> plataforma pode tentar de novo, mas uma mesma venda nunca gera duas chaves.
> Confira sempre pela aba Licenças.

Na **primeira venda real**, confira a linha na aba **Licenças**. A coluna
*E-mail enviado* deve mostrar "enviado …". Se a venda não aparecer, mande ao
Claude o conteúdo da linha em **Recebidos**. Antes de mandar, apague o CPF, o
telefone e o endereço. Ele ajusta a leitura daquela plataforma.

## D. Microsoft Store

Faça isto quando enviar o pacote da versão 0.3.0 ou mais nova, que já tem o
bloqueio do teste. Com um pacote antigo, o teste nunca terminaria.

1. No Partner Center, abra **Preços e disponibilidade**.
2. Em **Preço**, escolha R$ 78,90.
3. Em **Avaliação gratuita**, escolha 15 dias.

O app lê essa licença do Windows sozinho.

> **Importante:** quando um app grátis passa a ser pago, quem já o baixou de
> graça continua com a licença completa para sempre. Essa regra é da Microsoft.
> Por isso, o primeiro envio à Store deve ser o pacote 0.3.0, já com o preço e a
> avaliação.
>
> O pacote da Store só é gerado depois que a chave pública da parte A estiver
> no app. Até lá, o CI avisa e não gera o pacote.

## E. No dia a dia

- **"Não recebi a chave"**:
  - Peça para o comprador olhar o spam.
  - Na aba **Licenças**, selecione a linha e use **IMUNIXX → Reenviar e-mail
    da linha selecionada**.
- **Licença de cortesia (divulgadores, parceiros, sorteios)**: é uma licença
  vitalícia igual às vendidas. Use **IMUNIXX → Gerar licença à mão** com o nome
  e o e-mail da pessoa (escreva "cortesia" na observação, se quiser separar das
  vendas) ou a parte 2 de `licencas.html`. Mande a chave `IMX1-…` pelo canal que
  preferir. A chave privada fica só com você; nunca a mande para ninguém.
- **E-mail digitado errado, ou venda por outro canal**: use **IMUNIXX → Gerar
  licença à mão**. Se a planilha não estiver por perto, use a parte 2 de
  `licencas.html` e mande a licença você mesmo.
- **Limite de e-mails**:
  - Uma conta Gmail comum envia cerca de **100 e-mails por dia** pelo script.
  - Passou disso, a coluna mostra "ERRO". Reenvie no dia seguinte pelo menu.
  - Com Google Workspace, o limite é bem maior.
- **Reembolso ou chargeback**: a chave continua funcionando, porque o app não
  consulta servidor nenhum. Esse é o preço de não ter custo nem depender de
  internet.
- **Mexeu no código do script?** Abra **Implantar → Gerenciar implantações**,
  clique no lápis, escolha **Nova versão** e depois **Implantar**. O URL
  continua o mesmo.
- **Segurança da planilha**: o que o comprador digita, como o nome, entra
  sempre como texto. Um nome começando com "=" não vira fórmula.
- **Dados pessoais**:
  - A planilha guarda o nome e o e-mail dos compradores.
  - A aba Recebidos guarda tudo o que a plataforma enviou. Isso pode incluir
    CPF, telefone e endereço.
  - Não compartilhe a planilha (LGPD).
  - Para limpar a aba Recebidos, apague linhas antigas quando quiser. A aba
    Licenças é o seu registro de vendas.
- **Links de compra**: mande ao Claude os links de checkout da Hotmart, da
  Kiwify e da Ticto. Eles vão para a seção "Comprar" do README do repositório
  de instaladores, que é a página que o botão **Comprar** do app abre.
