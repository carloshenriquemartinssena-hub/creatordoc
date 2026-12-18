# Creator Preflight — metodologia

**Versão: `2026.12-1`.** É o valor de `METHODOLOGY` em
`src/services/preflight/types.ts`, gravado em cada avaliação.

Este documento é a referência para entender um relatório do Preflight. Quem mudar
uma regra, um limite ou um peso precisa fazer três coisas:
- subir a versão;
- registrar a mudança no fim deste arquivo;
- manter o código em sincronia: `quality.ts`, `hook.ts` e `cover.ts`, em
  `src/services/preflight/`.

## Princípios
- **Só o que dá para mostrar.**
  - Todo achado traz a evidência (o trecho, o número, o limite), por que importa
    e o que fazer.
  - Nada prevê visualizações, retenção ou cliques.
- **Três tipos de achado.**
  - *Problema objetivo*: uma regra verificável, um limite documentado pela
    plataforma ou um tema que o próprio criador marcou para evitar.
  - *Oportunidade de melhoria*: plausível e explicada, mas não é regra.
  - *Sugestão subjetiva*: gosto ou estilo, que pode ser dispensada sem culpa.
- **Fontes que divergem viram oportunidade.** Quando as fontes discordam, o limite
  mais permissivo vale como problema e o mais comum vale só como alerta.
- **"Não avaliado" é dito.** Se falta material (sem roteiro, sem capa, sem
  duração), o critério aparece como não avaliado, com o motivo. A revisão fica
  **parcial** até haver material.

  A simulação de personas é opcional e não deixa a revisão parcial.
- **O perfil do criador é a régua do nicho.** O nicho e os temas a evitar vêm de
  Configurações → Perfil do criador.

## Publication Quality Lab

| Regra | Plataforma | Tipo | Critério |
|---|---|---|---|
| `yt.title.max` | YouTube | objetivo | Título com até 100 caracteres |
| `yt.title.angle` | YouTube | objetivo | Título sem `<` nem `>` |
| `yt.title.visible` | YouTube | oportunidade | O essencial nos primeiros ~70 caracteres, antes do corte em busca e celular |
| `title.short` | todas | subjetiva | Título que diz do que se trata (não curto demais) |
| `title.caps` | todas | subjetiva | Sem excesso de maiúsculas |
| `yt.description.bytes` | YouTube | objetivo | Descrição com até 5.000 bytes (acentos e emojis ocupam mais de 1 byte) |
| `description.empty` | todas | oportunidade | Descrição ou legenda preenchida |
| `yt.hashtags.max` | YouTube | objetivo | Até 60 hashtags; acima disso o YouTube ignora todas |
| `ig.caption.max` | Instagram | objetivo | Legenda com até 2.200 caracteres |
| `ig.hashtags.max` | Instagram | objetivo | Até 5 hashtags (limite anunciado em dezembro de 2025) |
| `ig.caption.visible` | Instagram | oportunidade | Ideia principal nos primeiros ~125 caracteres, antes do "mais" |
| `tt.caption.max` | TikTok | objetivo acima de 4.000 · oportunidade acima de 2.200 | As fontes divergem |
| `yt.short.duration` | YouTube Shorts | objetivo | Até 3 minutos (desde outubro de 2024) |
| `script.duration` | todas | oportunidade se o roteiro passa de 125% da duração · subjetiva se fica abaixo de 40% (vídeos de 1 minuto ou mais) | Fala estimada em 150 palavras por minuto |
| `profile.avoid` | todas | objetivo | Nenhum tema marcado para evitar no título, descrição ou roteiro |
| `profile.niche` | todas | subjetiva | O assunto do nicho aparece no título ou na descrição |

## Hook & Retention Studio
A abertura analisada é o equivalente a 15 segundos de fala: cerca de 38 palavras,
a 150 por minuto. Sem roteiro, nada é avaliado.

| Regra | Tipo | Critério |
|---|---|---|
| `hook.opening` | oportunidade | A abertura não começa com saudação ou introdução genérica ("fala galera", "hoje vamos…") |
| `hook.cta` | oportunidade | Sem pedido de inscrição, curtida ou sininho antes do conteúdo |
| `hook.topic` | oportunidade | Uma palavra do título aparece na abertura |
| `hook.first_sentence` | oportunidade | Primeira frase com até 25 palavras |
| `hook.promise` | oportunidade | O roteiro retoma ao menos um terço das palavras-chave do título (roteiros com 60 palavras ou mais) |
| `structure.blocks` | oportunidade | Nenhum parágrafo passa de 1 minuto de fala sem pausa |
| `structure.repeats` | subjetiva | Sem frases quase iguais (semelhança de palavras ≥ 70%) |

"Outras formas de abrir" traz modelos fixos para adaptar à mão. Com uma IA
conectada, aparecem também aberturas escritas para o roteiro (veja abaixo).

**Limite declarado:** nada aqui prevê retenção real.

## Thumbnail & Cover Inspector
A imagem é lida no próprio computador. O arquivo original não é copiado nem
enviado.

| Regra | Tipo | Critério |
|---|---|---|
| `cover.ratio` | oportunidade | Proporção a até 3% do alvo. YouTube: 16:9. Shorts, Reels e TikTok: 9:16. Post e carrossel do Instagram: 4:5 |
| `cover.size` | objetivo abaixo de 640 px de largura (YouTube) · oportunidade abaixo de 1280 px | Resolução |
| `cover.bytes` | oportunidade | Até 2 MB no YouTube |
| `cover.contrast` | oportunidade | Faixa de luminância entre os percentis 2 e 98 de pelo menos 0,30 |
| `cover.brightness` | oportunidade | Luminância média entre 0,18 e 0,88 |
| `cover.busy` | subjetiva | Densidade de bordas até 0,22 |

**Limites declarados:**
- o IMUNIXX não lê o texto da capa nem reconhece rostos;
- nada prevê cliques (CTR).

## Audience Persona Simulator e sugestões com IA (opcionais)
- **Personas** são descrições escritas pelo criador. A simulação:
  - só acontece com uma IA conectada e com um clique;
  - entra como sugestão subjetiva, marcada "Simulação feita por uma IA… não é a
    opinião de pessoas reais nem prevê resultados".
- **Títulos e descrição sugeridos pela IA** passam pelas mesmas regras objetivas
  acima antes de aparecer. Uma sugestão que quebraria um limite é descartada.
- **Aberturas escritas pela IA** não ficam guardadas.
- **O que é enviado** aparece antes de cada envio:
  - título, descrição e roteiro;
  - plataforma e duração;
  - as personas escolhidas;
  - campos do perfil.

## Aprovação
- Aprovar exige uma avaliação.
- Com problema objetivo aberto, a aprovação pede confirmação explícita, e a
  observação fica registrada.
- Avaliar de novo retira a aprovação: a nova avaliação precisa ser aprovada.

## Histórico de versões
- **2026.12-1** (18/12/2026): primeira versão.
