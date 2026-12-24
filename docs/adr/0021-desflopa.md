# ADR 0021 — Desflopa: autópsia do vídeo que flopou e Vacina

Data: 24/12/2026 · Pedido do responsável pelo produto (Carlos), documento
"Desflopa — Autópsia e Vacina".

## Contexto
Todo criador tem vídeos que não performaram e não sabe por quê. O pedido é um
módulo que receba o vídeo e as métricas da plataforma, diga com evidência onde e
por que o público desistiu (Autópsia) e entregue um plano para refazer o mesmo
conteúdo melhor (Vacina). As regras do projeto continuam valendo: nada sai do
aparelho sem o usuário pedir, custo zero para o desenvolvedor, nenhuma promessa
de visualizações e nenhum problema inventado.

## Decisão
1. **Medição no aparelho, sem rede** (`src/services/desflopa/extract.ts`): o
   vídeo é lido pelo próprio WebView (`<video>` + canvas, 64 px no lado maior,
   em tons de cinza) e o som pelo `OfflineAudioContext`. Funciona igual no
   Windows (WebView2) e no Android. Classe A. As medições (cortes, ritmo, luz,
   trechos parados, silêncios, loudness BS.1770, picos, final) são números
   puros, testados em `src/services/desflopa/measure.ts`.
2. **A curva de retenção** vem do usuário: texto "0:04 62%" (fonte da verdade)
   ou leitura do print com três toques (cantos e linha) e rastreamento da cor
   da linha (`curve.ts`). O print é lido em memória e nunca é guardado.
3. **Diagnóstico ranqueado** (`diagnose.ts`): cada causa tem fator, evidência,
   por que importa, correção, trecho e confiança (alta, média, baixa). A curva
   sobe a confiança quando uma queda acontece durante o problema ou até 1,5 s
   depois dele (nunca antes) e baixa quando a curva fica parada no trecho.
   Quedas sem causa visível aparecem como tal. Regras e limites em
   `docs/DESFLOPA-METODOLOGIA.md`; mudar regra sobe `METHODOLOGY`.
4. **Caso distribuição**: com a curva saudável (perda até 0:03 ≤ 35 pontos,
   nenhuma queda tardia > 15 pontos, nenhuma causa forte e, se houver, não muito
   pior que o acerto do criador), o veredito é "o vídeo está bom" e a Vacina só
   sugere dia e horário (os melhores do próprio criador, ou os estudos de 2026
   avisando que não são dele), capa conferida no Preflight e primeira linha da
   legenda.
5. **Régua pessoal**: o criador pode medir um vídeo seu que deu certo; a
   comparação (primeiro corte, ritmo, volume, retenção em 0:03) aparece lado a
   lado e reforça as causas.
6. **IA opcional e só texto** (`autopsyTask` em `src/services/ai/tasks.ts`),
   pelo `AiAction` (mostra o que vai, pede consentimento): fala/roteiro,
   legenda, intenção, quedas e medições. Nunca quadros, prints ou o arquivo. A
   confiança das causas da IA fica limitada a "média". No Android a leitura
   com IA ainda não existe (como as outras ações de IA).
7. **Vacina integrada**: correções na ordem, roteiro novo lado a lado com o
   antigo (diferença por palavra, `diff.ts`), plano de gravação no Production
   Board (uma tarefa por correção), Raio-X no Creator Preflight e comparação
   versão 1 × versão 2 em Experiments com os números da versão 1 na nota.
8. **Dados**: tabela `autopsies` (migração 0011, sincronizável, soft delete,
   exportada). Guarda as medições (com até 60 quadros de 160 px em JPEG), as
   métricas digitadas, a curva, o acerto, a leitura da IA e o roteiro novo.
   O arquivo de vídeo nunca entra no banco: para assistir de novo depois de
   reabrir o app, a pessoa escolhe o arquivo outra vez.

## Em breve (aparece assim na tela)
OCR dos números do print, transcrição da fala no aparelho, IA no próprio
celular sem chave, e mandar a análise pesada do celular para o computador.
Texto na tela, zona segura, cenário e ângulo de câmera aparecem como "não
avaliado".

## Consequências
- O vídeo é aberto da memória (URL `blob:`), então a CSP do app precisa de
  `media-src 'self' blob:`. Na 0.14.0 ela faltava e nenhum vídeo abria no app
  instalado (o navegador de pré-visualização não tem CSP); corrigido na
  0.14.1, com teste em `src/app/csp.test.ts`.
- Nenhum formato é exigido (0.14.1): se a imagem não abre no aparelho (por
  exemplo HEVC num Windows sem a extensão), a Autópsia segue com o som, a curva
  e os números, e diz que a imagem não foi avaliada. Só um arquivo em que nem a
  imagem nem o som abrem é recusado, com uma mensagem sem termos técnicos.
- Vídeos acima de 15 minutos são medidos sem o som (decodificar tudo pesaria
  demais na memória); a tela diz que o som não foi avaliado.
- Os limites são heurísticos e documentados; a tela sempre mostra a evidência
  e diz que nenhuma causa é certeza.

## Atualização 0.15.0
- O print é lido sem toques: a linha do gráfico é achada pela cor e pela forma
  (linha fina e longa) e os números saem por OCR (Tesseract em WebAssembly,
  português e inglês). Motor e idiomas vão dentro do app (≈ 5 MB), servidos pelo
  próprio app (`connect-src 'self'` na CSP); nada é baixado de CDN. Os 3 toques
  ficam como plano B.
- Os números da plataforma entram no veredito (METHODOLOGY 3), e a tela diz o
  que mudou depois que o criador soma dados.
- A IA também pode ser usada sem conexão: o app copia o pedido para o app de IA
  do usuário e lê a resposta colada com o mesmo validador.
