# CreatorDoc — Design system

Referências do spec: Linear (densidade, teclado), Notion (edição sem formulário),
GitHub (heatmap, honestidade dos dados), Raycast (paleta de comandos), Arc
(chrome discreto). O objetivo não é copiar nenhum deles, e sim ser uma ferramenta
de trabalho que se reconhece de longe.

## Conceito: "luz de gravação"

O mundo do criador tem um objeto universal: a **luz de tally** — a lâmpada âmbar
ou vermelha que acende quando a câmera está gravando. No CreatorDoc ela é o
único acento de cor. Ela aparece quando algo está **ativo, selecionado ou
aconteceu**:

- o heatmap de contribuições é uma mesa de luz: cada dia "expõe" mais conforme o
  criador trabalha (rampa de exposição âmbar, não o verde do GitHub);
- o item ativo da sidebar recebe um ponto de luz, não um bloco colorido;
- ações primárias usam âmbar; o resto da interface é grafite neutro.

- o progresso de um conteúdo usa a mesma rampa: o glifo de etapa "expõe" em
  âmbar de Backlog (círculo tracejado) até Publicado (círculo cheio com ✓);
- no calendário, a linha de "agora" é a própria luz de tally;
- prioridade urgente é o único ícone de prioridade que acende.

Ousadia concentrada em um lugar (o heatmap). Todo o resto é quieto e disciplinado.

## Cor

| Token            | Hex       | Uso                                             |
|------------------|-----------|-------------------------------------------------|
| `canvas`         | `#18191D` | fundo da área de trabalho                        |
| `chrome`         | `#121316` | sidebar e barras — moldura mais escura           |
| `raised`         | `#202126` | inspector, popovers, diálogos                    |
| `line`           | `#2A2B31` | divisores e bordas padrão                        |
| `ink`            | `#E9EAEC` | texto principal                                  |
| `ink-muted`      | `#9C9EA6` | texto secundário                                 |
| `ink-faint`      | `#686A73` | metadados, placeholders                          |
| `tally`          | `#F5B83D` | o acento: seleção, foco, primário, heatmap       |
| `danger`         | `#EB5A4F` | exclusão, erros                                  |

Rampa de exposição do heatmap: `#22232A` (vazio) → `#4A3816` → `#80601A` →
`#BE8A24` → `#F5B83D`.

Cores de status são dessaturadas e aparecem só como ícone (estilo Linear), nunca
como fundo de linha. Plataformas (YouTube, TikTok, Instagram) aparecem apenas
como pequenos pontos ou glifos.

### Gráficos do painel (Overview, 19/12/2026)
Pedido do responsável pelo produto: "bater o olho e entender". O painel usa três
cores com significado fixo, sempre as mesmas, com rótulo ao lado (nunca só cor):

| Token | Escuro | Claro | Significa |
|---|---|---|---|
| `chart-ideas` | `#C88A14` | `#B87808` | ideias (e etapas Backlog/Aprovadas) |
| `chart-production` | `#6489E3` | `#3F6BD1` | produção (Roteiro → Revisão) |
| `chart-published` | `#43A074` | `#2E8A5F` | pronto e publicado |

Conferidas com o validador de paleta (faixa de luminosidade, separação para
daltonismo ≥ 8, contraste ≥ 3:1 nos dois temas). Plataformas usam as cores das
marcas só nas barras "Por plataforma", sempre com o nome. Barras finas com ponta
arredondada, grade tracejada discreta, legenda acima, dica ao passar o mouse e
um rótulo acessível por coluna.

**Evitado de propósito:** fundo preto puro, gradientes decorativos, vidro,
sombras genéricas em cards, terracota/creme, verde ácido.

## Tipografia

- **Instrument Sans** (variável, com eixo de largura), empacotada localmente
  (o app funciona offline). Uma família só: a personalidade vem do eixo `wdth`
  — números grandes e títulos de página usam largura condensada (`wdth 82`),
  corpo usa largura normal.
- Algarismos tabulares em toda métrica e data.
- Escala (px): 11 · 12 · 13 (base da UI, densidade de app desktop) · 15 · 20 · 28.
- Rótulos em *sentence case*. Sem CAIXA ALTA espaçada, sem monoespaçada para
  dados. Monoespaçada só em atalhos de teclado.

## Layout

```
┌────────┬─────────────────────────────────────────────────────┐
│ chrome │ Título da página                      ações  Ctrl K │
│        ├─────────────────────────────────────────────────────┤
│ módulos│                                                     │
│ (status│   conteúdo do módulo — lista + inspector, quadro,   │
│  glifo)│   calendário… nunca grade de cards genéricos        │
│        │                                                     │
└────────┴─────────────────────────────────────────────────────┘
```

- Sidebar de 232px. Cada módulo exibe seu **estado real** com um glifo:
  disponível (nada), em desenvolvimento (círculo pela metade), planejado
  (círculo tracejado). Módulos indisponíveis abrem uma página honesta com o
  plano, nunca uma tela falsa.
- Conteúdo alinhado à esquerda. Listas densas com linhas de 36px. Edição inline
  no inspector com salvamento automático (sem botão "Salvar" para campos de texto).
- Raio por hierarquia: 4px (chips, células), 8px (controles), 14px (painéis
  flutuantes, diálogos), 20–22px (cartões da tela Hoje). Desde a 0.11.
- Bordas de 1px em `line` estruturam; sombras só em elementos flutuantes.

## Movimento

- Respostas a ações (abrir diálogo, salvar, mover) com 120–160ms, `ease-out`.
- Nas telas de ferramenta, nenhuma animação de entrada em seções.
  `prefers-reduced-motion` respeitado sempre.

## Tela Hoje (0.11, aprovada pelo responsável pelo produto em 23/12/2026)

A página inicial é a exceção à regra de "nada de cards": é feita para dar
vontade de abrir o app todo dia.

- Cartões grandes em `raised`, raio 22px, um só cartão de destaque em `tally`
  (a ideia do dia), títulos com Instrument Sans condensada 20–40px.
- Animações curtas (`today-*` em `globals.css`): os cartões entram em sequência,
  o anel do Preflight se enche, os dias da meta "saltam", a sequência brilha
  em marcos (7, 14, 30… dias). Todas param com `prefers-reduced-motion`, e o
  estilo final de cada elemento é o de repouso.
- Verde `ok` só para progresso concluído (dia com publicação, pontos
  resolvidos, semana fechada). O laranja da chama (#ff7a45) só no ícone da
  sequência.
- Barras e números só com dados reais: a faixa de horas marca as janelas do
  estudo ou as suas; nada de valores decorativos.
- No celular, barra de atalhos embaixo (Hoje, Ideias, +, Agenda, Preflight);
  o "+" abre a Criação rápida.

## Escrita

- pt-BR, voz ativa, verbos simples. O botão diz o que acontece: "Criar ideia",
  e o aviso confirma com a mesma palavra: "Ideia criada".
- Estados vazios convidam à ação. Erros dizem o que houve e como resolver.
- Nunca mostrar números que não vieram dos dados reais do usuário.

## Teclado

- `Ctrl K` paleta de comandos · `N` nova ideia · `C` novo conteúdo · `/` buscar ·
  `↑ ↓` navegar listas · `Alt + setas` mover cartões · `M S D L` visões do
  calendário · `T` hoje · `Esc` fechar ou cancelar arraste.

## Controles
- Datas e horas usam seletores próprios (pt-BR, aceitam texto), nunca os
  nativos do sistema — ver ADR 0003 §7.
- Popovers são `fixed` e viram para cima quando falta espaço; campos que devem
  receber foco ao abrir usam `data-autofocus` (diálogos e popovers).
- Arrastar e soltar sempre tem alternativa por teclado ou pelo painel.

## Tema claro (0.4.0)
- Settings → Geral → Aparência: **Escuro** (padrão), **Claro** ou **Sistema**
  (acompanha o Windows). A escolha fica em `appearance.theme` e uma cópia em
  `localStorage` pinta a cor certa antes do banco abrir.
- Os mesmos papéis de cor, com valores claros em `:root[data-theme="light"]`
  (`src/styles/globals.css`). O âmbar continua o único acento; texto em âmbar usa
  um tom mais escuro para ser legível no fundo branco.
- Nada de cor fixa em componente: use os tokens (`bg-lane`, `bg-dim`,
  `bg-tally-tint`, `border-line-hover`...). Um teste confere que toda cor do tema
  escuro tem valor no claro.
