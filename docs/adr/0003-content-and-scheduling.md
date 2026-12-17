# ADR 0003 — Conteúdos, quadro e agenda

Status: aceito (etapa 1.2, 17/12/2026)

## Contexto
A spec define duas listas para o mesmo conteúdo: as **8 colunas** do Production
Board (§8) e os **7 status** do Content Calendar (§7). Guardar as duas como campos
independentes deixaria o quadro e o calendário se contradizerem ("Publicado" no
quadro, "Em produção" no calendário).

## Decisões

### 1. A etapa é a fonte; o status é derivado
`content_items.stage` é o que a pessoa move. `status` é recalculado em toda
escrita (`deriveStatus` em `src/services/repos/content.ts`):

| Etapa (quadro) | Status (calendário) |
|---|---|
| Backlog | Ideia |
| Ideias aprovadas | Planejado |
| Roteirização, Gravação, Edição | Em produção |
| Revisão | Em revisão |
| Pronto para publicar | Agendado (com data) · Planejado (sem data) |
| Publicado | Publicado |

**Cancelado** é a única exceção: é um estado sobreposto à etapa. Cancelar não
move o cartão; "descancelar" devolve ao status da etapa em que ele está.
Escolher um status no calendário move o cartão para a etapa correspondente
(`stageForStatus`); "Agendado" exige data.

O status continua gravado na tabela (e não só calculado na leitura) para que
filtros e exportações em SQL funcionem e para a futura sincronização.

### 2. Datas e fusos
- `scheduled_at` é um instante UTC; `scheduled_tz` guarda o fuso IANA em que a
  pessoa planejou; `scheduled_all_day` (migração 0002) marca planos só com dia.
- Com horário: o calendário mostra no fuso de quem está vendo (um vídeo às
  18:30 em São Paulo aparece às 06:30 do dia seguinte em Tóquio — é o mesmo
  instante).
- Dia inteiro: `scheduled_at` = meia-noite daquele dia em `scheduled_tz`, e o
  dia é sempre lido nesse fuso. "Dia 20" continua dia 20 em qualquer lugar.
- Prazos são dias: guardados ao meio-dia local, estáveis a horário de verão e a
  pequenas mudanças de fuso.
- Conversões em `src/lib/zoned.ts` (sem dependência), testadas com horário de
  verão de Nova York, inclusive horários que não existem.

### 3. Atividades do heatmap a partir do quadro
- **Em produção**: ao entrar em Roteirização, Gravação ou Edição, no máximo uma
  por conteúdo por dia (arrastar o cartão várias vezes não infla o heatmap).
- **Publicado**: ao chegar em Publicado; `published_at` recebe o instante.
  Tirar o cartão de Publicado apaga (soft delete) a atividade e limpa a data: o
  heatmap não pode mostrar uma publicação que não houve. A data de publicação
  pode ser corrigida (nunca para o futuro) e a atividade acompanha.

### 4. Histórico por cartão
`content_history` registra criação, título, etapa, status, prioridade, datas,
plataformas, arquivo, série e subtarefas. Descrição e anotações (texto livre
com salvamento automático) ficam de fora para o histórico continuar legível.

### 5. Ordem no quadro
`board_position` é `REAL` com inserção no ponto médio entre os vizinhos; quando o
intervalo se esgota (< 1e-6), a coluna é renumerada na mesma transação.

### 6. Arrastar e soltar por pointer events
Eventos HTML5 de drag são interceptados pelo WebView do Tauri no Windows e não
permitem cancelar com Esc nem desenhar a prévia. `src/hooks/usePointerDrag.ts`
implementa: limiar de 5px (clique continua clique), autoscroll em contêineres
`data-autoscroll`, Esc cancela, clique pós-arraste é descartado e a posição é
aplicada de forma otimista até a confirmação do banco. Teclado: `Alt + setas`
no quadro.

### 7. Seletores de data e hora próprios
`<input type="date|time">` muda por motor (o WebKit mostra a data de hoje num
campo **vazio**, como se houvesse prazo) e segue o idioma do sistema, não o do
app. `src/modules/content/fields.tsx` tem seletores próprios em pt-BR que
aceitam texto ("hoje", "amanhã", "+3", "20/12", "18h30").

### 8. Arquivos
Só o caminho é guardado (nunca cópia). O comando nativo `file_info` informa se o
arquivo ainda existe; "Mostrar na pasta" usa a permissão já existente de revelar
item. Abrir o arquivo diretamente exigiria uma permissão ampla de caminhos e
ficou de fora de propósito.

## Consequências
- Uma única verdade sobre o andamento de cada conteúdo; quadro, calendário,
  heatmap e estatísticas sempre concordam.
- Quem quiser um status sem etapa equivalente (ex.: "Agendado" sem data) recebe
  uma mensagem explicando o que falta, em vez de um estado inconsistente.
