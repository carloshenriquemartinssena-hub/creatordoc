# ADR 0005 — Produtividade: o que medir e como

Status: aceito (expansão, etapa B, 17/12/2026)

## Contexto
O §7 da expansão pede metas, sessões de trabalho, tempo por etapa, gargalos e
observações sobre o fluxo, sempre com base no que o criador fez. A spec proíbe
duas coisas: monitorar o computador e fazer diagnósticos sem dados que os sustentem.
A Fase 2 previa um módulo "Goals & Analytics". Ele mistura dois assuntos: o que o
criador fez (local) e como os conteúdos foram nas plataformas (depende de contas
conectadas).

## Decisões

### 1. Dois módulos
- **Produtividade** (disponível): metas, sessões, tempo por etapa, observações.
- **Creator Analytics** (planejado): dados das plataformas, na etapa C.

O nome antigo "Goals & Analytics" sai da barra lateral.

### 2. Tudo é contado do que já está no banco
| Número | Fonte |
|---|---|
| Ideias registradas | `activities` do tipo `idea_created` |
| Publicações (total e por plataforma) | `activities` do tipo `content_published` + `content_platforms` |
| Roteiros concluídos | `content_history`: saída de `scripting` para uma etapa posterior; conta cada conteúdo uma vez por período |
| Conteúdos produzidos | `content_history`: entrada em `ready` ou `published`; conta cada conteúdo uma vez por período |
| Sessões, horas, horas por tipo | `work_sessions` |
| Dias ativos | união dos dias de `activities` e de `work_sessions` |

Conteúdo excluído (soft delete) sai das contas. Os períodos são dias do calendário
do usuário (`src/lib/period.ts`). A semana começa no dia escolhido em Settings.

### 3. Sessões de trabalho são registradas à mão
Tabela `work_sessions` (migração 0004). Cada sessão guarda:
- tipo: ideação, roteiro, gravação, edição, thumbnail, preparar publicação,
  publicação, reaproveitamento ou outro;
- dia, duração (1 min a 24 h) e horário de início opcional (`time_known`);
- conteúdo vinculado opcional (`ON DELETE SET NULL`);
- uma nota.

Não existe cronômetro em segundo plano nem leitura de janelas ou de arquivos.
As sessões acendem o heatmap da Overview, que ganha o filtro "Sessões", e aparecem
no feed. A exclusão é soft delete, com "Desfazer".

### 4. Metas
A tabela `goals` foi reconstruída na 0004. O SQLite não altera CHECK no lugar; as
linhas são copiadas e os gatilhos de sincronização recriados. O teste Rust
`productivity_rebuild_keeps_goals_and_their_change_log` cobre a reconstrução.

O que muda:
- sete métricas;
- plataforma opcional, só em metas de publicação;
- teto de 100 000.

As regras:
- Não pode haver duas metas ativas iguais.
- "Dias ativos" não passa do tamanho do período.
- O histórico mostra até 8 períodos fechados, **só a partir da criação da meta**:
  uma meta nunca "falha" num período em que não existia.

### 5. Observações sobre o fluxo
`buildInsights` é uma função pura, testada sem banco. Cada regra exige dados mínimos:

| Observação | Quando aparece |
|---|---|
| Ideias aprovadas esperando | ≥ 5 aprovadas e a mais antiga com ≥ 30 dias |
| Etapa mais longa | ≥ 2 etapas com ≥ 3 amostras; mediana ≥ 2 dias e ≥ 1,5× a segunda |
| Conteúdo parado | ≥ 14 dias e ≥ 2× a mediana da etapa; "Pronto para publicar" não conta |
| Queda de frequência | ≥ 56 dias de uso; ≥ 3 publicações nas 4 semanas anteriores; agora ≤ metade |
| Abaixo do planejado | frequência do perfil preenchida e ≥ 28 dias de uso |

As regras de tempo usam a **mediana** dos últimos 90 dias, não a média: um conteúdo
esquecido por meses não distorce o resto. Cada observação traz a evidência em
números e uma linguagem neutra. Nada de "você é improdutivo".

O criador marca cada observação como útil ou a dispensa (`recommendation_feedback`).
Uma observação dispensada some por 30 dias e só volta se continuar verdadeira.

### 6. Atualização
As consultas do módulo usam `staleTime: 0`, porque outros módulos mudam o que elas
contam (mover um cartão muda "tempo em cada etapa"). O resto do app continua com
`staleTime: Infinity` e invalidação após escrita.

## Consequências
- Classe de custo A: nada sai do computador. O recurso está liberado
  (`released: true`).
- Uma métrica nova de meta exige nova migração, porque o CHECK fica no schema.
- As observações de etapa dependem do histórico de etapas (`content_history`),
  que existe desde a etapa 1.2: em bases novas, elas só aparecem depois de
  algumas semanas de uso, por desenho.
