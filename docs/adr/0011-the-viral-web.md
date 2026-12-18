# ADR 0011 — The Viral Web

Status: aceito (18/12/2026). Pedido pelo responsável pelo produto no prompt
"IMUNIXX — The Viral Web + atualizações pendentes + Git + onboarding".

## Contexto
O Creator Preflight revisa um conteúdo antes de publicar. Faltava um lugar para
**aprender** por que as pessoas param, ficam e compartilham, sem transformar isso
em nota. O pedido deixa claro que a área é educativa:
- não avalia vídeos;
- não prevê alcance nem viralização;
- não dá pontuação;
- nenhum formato é apresentado como garantia.

## Decisões

### 1. Onde fica
- Dentro do Creator Preflight, na rota `#/preflight/viral-web`, com botão no
  cabeçalho do módulo e item na paleta `Ctrl K`.
- Recurso `viral_web` no registro (classe A, sem serviços externos).
- Tudo é conteúdo estático do app (`src/modules/viralweb/content.ts`). Nada vai
  para o banco e nada sai do computador.

### 2. A teia
- Uma aranha no centro e oito fios: Atenção, Curiosidade, Emoção, Identificação,
  Retenção, Valor, Compartilhamento e Participação.
- Cada dimensão tem pergunta, explicação, exemplos práticos, como aplicar, um
  cuidado e os formatos da biblioteca que costumam trabalhá-la.
- Os fios são um grupo de opções (`radiogroup`): clique ou setas do teclado.
  A aranha gira para o fio escolhido; com "reduzir movimento" a animação some.
- Os fios têm o mesmo tamanho de propósito: a teia não é um gráfico de radar e
  não mede nada.

### 3. Intenção criativa
- Seção destacada com quatro perguntas: por que existe, para quem, o que quer
  provocar e por que alguém deveria dedicar seu tempo.
- São um jeito de pensar, não um formulário: nada é salvo nem conferido.

### 4. Biblioteca de formatos
- Quinze formatos, cada um com desenho esquemático próprio (SVG no app, sem
  imagem de terceiros), como funciona, quando usar, cuidado e dimensões ligadas.
- Desenho em vez de captura de vídeo: não depende de direitos de imagem e não
  envelhece.

### 5. Vídeos reais de referência
- Lista em `src/modules/viralweb/references.ts`, com plataforma, criador, link,
  data de publicação e data em que alguém conferiu.
- Só entra vídeo aberto e conferido por uma pessoa. Nada de exemplo inventado.
- O app mostra só o que foi publicado nos últimos seis meses, mais novo primeiro.
  Um vídeo sai da lista sozinho no dia seguinte a completar seis meses, para
  nunca apresentar um exemplo antigo como recente.
- Links abrem no navegador do usuário; o app não busca nada na internet.
- Enquanto a lista estiver vazia para um formato, a tela diz isso com
  honestidade.

## Consequências
- A lista de referências precisa de curadoria a cada versão: sem ela, os
  exemplos desaparecem com o tempo (o comportamento correto).
- Testes conferem: 8 dimensões, 4 perguntas, 15 formatos com desenho, nenhuma
  promessa de viralização no texto e o corte de seis meses.
