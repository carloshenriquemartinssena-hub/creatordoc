# Desflopa — metodologia (METHODOLOGY = 3)

Critérios da Autópsia. Mudar qualquer regra ou limite exige subir `METHODOLOGY`
em `src/services/desflopa/measure.ts` e registrar aqui. Decisão: ADR 0021.

## 1. Leitura do vídeo (`extract.ts`)
- Amostras: a cada `clamp(duração / 600, 0,25 s, 2 s)`, no máximo 600.
- Cada amostra: quadro reduzido a 64 px no lado maior, em tons de cinza.
  Mede brilho médio, brilho do centro (x 25–75%, y 20–70%, onde costuma estar o
  rosto), contraste (desvio padrão), diferença média para a amostra anterior e
  distância de histograma (32 faixas, L1/2).
- Até 60 quadros de prévia (160 px, JPEG) para a tela.
- Som: decodificado no aparelho (até 15 min); RMS em dB por janela de 0,1 s;
  loudness integrado ITU-R BS.1770 (filtro K para qualquer taxa, blocos de
  400 ms com 75% de sobreposição, portões −70 LUFS e −10 LU); picos e trechos
  cortados (≥ 3 amostras seguidas em ≥ 0,999).
- **Qualquer formato** (METHODOLOGY 2, versão 0.14.1): o app lê o que o
  aparelho consegue abrir, sem pedir formato. Se a imagem não abre (o
  `<video>` falha, um quadro não pode ser lido, ou todas as amostras saem
  pretas e lisas: brilho < 0,02 e contraste < 0,01, sinal de que o aparelho
  não decodifica a imagem), as medições ficam sem quadros, com `imageNote`, e a
  Autópsia segue com o som, a curva e os números. A duração vem do som quando
  o vídeo não a informa. Só quando nem a imagem nem o som abrem o arquivo é
  recusado.

## 2. Medições (`measure.ts`)
| Medida | Regra |
|---|---|
| Corte | histograma ≥ 0,38 **e** diferença ≥ 0,08, com 0,4 s entre cortes |
| Trecho parado | plano ≥ 5 s com movimento médio < 0,02 |
| Escuro | brilho do centro < 0,28; trecho escuro ≥ 2 s |
| Preto no fim | brilho < 0,06 nos últimos quadros |
| Silêncio | abaixo de `min(−40, max(−60, p95 − 30))` dB; no meio, ≥ 1,2 s |

## 3. Curva de retenção (`curve.ts`)
- Cada linha "0:04 62%" é um ponto; toda curva começa em 100% em 0:00.
- **Queda forte**: grade de 0,5 s, janelas de até 3 s, perda ≥ 8 pontos e pelo
  menos 2× o ritmo médio de perda do vídeo; janelas vizinhas se juntam e as
  pontas planas são aparadas.
- Leitura do print **sem toques** (`screenshot.ts`, desde a 3): entre as cores
  saturadas mais comuns, vence a que forma a linha fina mais longa (no máximo 3%
  da altura de espessura, sem saltos grandes de uma coluna para a outra), com
  pelo menos 30% da largura da imagem. O 100% é o começo da linha (toda curva
  começa em 100%). O 0% é a última linha da grade espaçada por igual abaixo da
  curva ou, sem grade, onde termina a área colorida embaixo da linha. Sem certeza,
  nada é chutado: a tela pede os 3 toques.
- Leitura com toques: cor da linha tocada (ou a cor saturada dominante), meio da
  linha em cada coluna, um ponto a cada 0,5 s (8 a 40 pontos).
- **Números do print**: OCR no aparelho (Tesseract, português e inglês, empacotado
  no app). Cada número é o valor ao lado (ou embaixo) do rótulo que a plataforma
  usa: visualizações, tempo médio assistido/de visualização/duração média, viram
  até o fim, curtidas, comentários, compartilhamentos, salvos e as origens (Para
  Você, perfil, seguindo, pesquisa). "Tempo total de reprodução", "novos
  seguidores" e "alcance" são ignorados. "12,4 mil" = 12.400; "0:24" = 24 s.

## 4. Causas (`diagnose.ts`)
Pontuação = gravidade × peso da confiança (alta 3, média 2, baixa 1).

| Causa | Quando | Gravidade |
|---|---|---|
| Gancho lento | primeiro corte > 2,5 s e movimento até ele < 0,03 | 1 |
| Começa em silêncio | silêncio inicial ≥ 0,8 s | 0,9 |
| Trecho parado | plano parado ≥ 5 s | 0,8 |
| Ritmo lento | plano médio > 6 s (vídeos até 3 min) ou plano médio ≥ 3 s e 2× o do acerto | 0,7 |
| Silêncio no meio | ≥ 1,2 s | 0,7 |
| Imagem escura | centro escuro em ≥ 50% do vídeo ou brilho médio do centro < 0,25 (senão, até 2 trechos escuros, 0,4) | 0,6 |
| Áudio baixo | loudness < −20 LUFS | 0,6 |
| Áudio cortado | picos cortados | 0,5 |
| Preto no fim | ≥ 0,4 s | 0,5 |
| Fala lenta ou corrida | < 110 ou > 200 palavras por minuto (≥ 20 palavras) | 0,4 |
| Imagem lavada | contraste médio < 0,1 | 0,3 |
| Áudio alto demais | loudness > −8 LUFS | 0,3 |
| Final congelado | ≥ 1 s parado no fim | 0,35 |
| Cintilação | variação de brilho > 0,035 | 0,35 |
| Queda sem causa | queda ≥ 10 pontos que nenhuma causa explica (confiança baixa) | perda / 30 |

### Confiança e a curva
- Uma queda **responde** a um problema quando começa até 1,5 s depois do fim
  do problema e termina depois do começo dele (+0,25 s). Nunca uma queda que
  acabou antes do problema começar.
- Com queda que responde: confiança **alta**, e a queda entra como evidência.
- Gancho: sem queda, perda até 0:03 ≥ 30 pontos → alta; ≥ 20 → média; menos →
  baixa.
- Curva quase parada no trecho (perda < 4 pontos em trecho ≥ 2 s): **baixa**.
- O acerto do criador muito melhor no mesmo ponto sobe um nível.
- Causas da IA: no máximo **média**.

## 4b. O que os números dizem (desde a 3)
- **Retenção média** = tempo médio ÷ duração. Até 3 min: bom ≥ 55%, fraco < 35%.
  Mais longos: bom ≥ 40%, fraco < 20%.
- **Viram até o fim**: bom ≥ 30%, fraco < 12%.
- **Interações por visualização** (curtidas + comentários + compartilhamentos +
  salvos): bom ≥ 6%, fraco < 3%. Bom gera a nota "quem viu gostou".
- **Compartilhados e salvos**: bom ≥ 8 a cada mil visualizações.
- **Para Você**: bom ≥ 50%, fraco < 30%.
- Retenção média fraca **sem curva**: as causas de gancho ganham um nível de
  confiança e a evidência; sem causa de gancho, entra "A maioria sai cedo"
  (média). Com curva, a curva manda nas causas.
- Depois que o criador soma dados, a tela diz o que mudou (veredito, causa n.º 1,
  confiança, número de causas).

## 5. Veredito
- **Distribuição**: perda até 0:03 ≤ 35 pontos, nenhuma queda depois de 0:03
  acima de 15 pontos, nenhuma causa objetiva alta e, com acerto, retenção em
  0:03 no máximo 15 pontos abaixo dele e "viram até o fim" pelo menos 80% do
  dele. Todas as causas objetivas passam a baixa.
- Retenção média fraca derruba uma curva que parecia saudável (vira **vídeo**).
- **Sem curva**, retenção média boa e nenhuma causa objetiva alta também é
  **distribuição**.
- **Vídeo**: qualquer outro caso. Sem curva e sem tempo médio, a tela marca
  "falta o print" e não decide entre vídeo e distribuição.
- **Incompleto**: sem o vídeo medido.
- Para Você abaixo de 30% das visualizações gera uma nota de distribuição em
  qualquer veredito.

## 6. Não avaliado (sempre listado)
Imagem não lida (então gancho lento, cortes, ritmo, luz, trechos parados e
final não viram causa, e a régua pessoal não compara cortes); curva ausente;
som não lido; fala sem texto; roteiro, compreensão, call to
action e "estético demais" sem IA; texto na tela, zona segura, cenário e ângulo
de câmera.

## Histórico
- **1** (0.14.0): primeira versão.
- **2** (0.14.1): vídeo em qualquer formato; sem imagem, a Autópsia usa só o
  som, a curva e os números, e nenhuma causa de imagem é apontada.
- **3** (0.15.0): print lido sem toques (curva e números); os números da
  plataforma entram no diagnóstico e no veredito (§4b); Vacina sugere outro
  formato para a mesma ideia (§7).

## 7. Outro formato (Vacina, `formats.ts`)
Dez formatos (resultado primeiro, lista rápida, versão curta, final em loop,
história em 3 atos, POV, resposta a comentário, mito ou verdade, carrossel,
série). Cada um tem os fatores que resolve; a pontuação soma esses fatores pelas
causas do vídeo (a n.º 1 pesa 3, a n.º 2 pesa 2, as outras 1; alta × 1,5, média
× 1, baixa × 0,5) e bônus dos números (perda no gancho > 35 pontos, retenção
média baixa num vídeo longo, poucas interações, "foi a distribuição", duração).
Os 3 primeiros aparecem, com o porquê ligado a este vídeo, a estrutura, dicas e
frases de abertura com a intenção do criador. Nada promete visualizações.
