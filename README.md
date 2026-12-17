# CreatorDoc

**Your Personal Content Operating System.** Um aplicativo desktop para criadores
organizarem ideias, acompanharem sua consistência e planejarem conteúdo, com
seus dados sempre no seu computador.

Estado atual e próximos passos: [docs/ROADMAP.md](docs/ROADMAP.md).

## O que já funciona
- **Overview**: heatmap de contribuições dos últimos 365 dias, sequências,
  estatísticas e atividade recente, tudo calculado a partir dos seus dados.
- **IdeaVault**: ideias com status, categorias, tags, séries, favoritas,
  referências e anotações; busca instantânea (ignora acentos); transformar
  uma ideia em conteúdo.
- **Production Board**: as 8 etapas de produção, arrastar e soltar,
  prioridade, prazos, plataformas, subtarefas e histórico de cada cartão.
- **Content Calendar**: mês, semana, dia e lista; arraste entre datas e
  horários; conteúdos sem data num trilho lateral; filtro por plataforma.
- **Backup e restauração**: backups automáticos e manuais, verificação de
  integridade, restauração reversível e recuperação de arquivo danificado.
- **Exportação**: JSON completo e CSV.

## Instalar (testadores, Windows 10/11)
1. Baixe o instalador `CreatorDoc_x.y.z_x64-setup.exe` gerado pelo CI.
2. Execute. A instalação é por usuário e não pede privilégios de administrador.
   Se o WebView2 não estiver presente, o instalador o baixa.
3. Até haver assinatura de código, o Windows pode mostrar o aviso do SmartScreen:
   clique em "Mais informações" → "Executar assim mesmo".

Seus dados ficam em `%APPDATA%\app.creatordoc.desktop\` (`creatordoc.sqlite3` e a
pasta `backups`). Desinstalar o app não apaga essa pasta.

## Usar
| Ação | Atalho |
|---|---|
| Paleta de comandos (buscar ideias e conteúdos, ir para módulos, ações) | `Ctrl K` |
| Nova ideia | `N` |
| Novo conteúdo | `C` |
| Buscar no IdeaVault / filtrar o quadro | `/` |
| Navegar na lista de ideias | `↑` `↓` |
| Mover cartão no quadro (coluna / posição) | `Alt ←` `Alt →` / `Alt ↑` `Alt ↓` |
| Calendário: mês, semana, dia, lista | `M` `S` `D` `L` |
| Calendário: hoje / período anterior e seguinte | `T` / `←` `→` |
| Criar no diálogo | `Ctrl Enter` |
| Fechar painel ou diálogo; cancelar um arraste | `Esc` |

Nos campos de data dá para digitar: `hoje`, `amanhã`, `+3`, `20/12`, `20/12/2027`.
Nos de horário: `9`, `930`, `18h30`. Horário vazio = dia inteiro.

No heatmap, clique em um dia para ver o que você fez; use as setas para navegar
entre os dias. "Registrar atividade" conta trabalho feito fora do app.

## Desenvolvimento
Requisitos: Node 22+, pnpm, Rust estável. No Windows: Microsoft C++ Build Tools e
WebView2. No Linux: `libwebkit2gtk-4.1-dev libsoup-3.0-dev librsvg2-dev`.

```bash
pnpm install
pnpm dev                     # interface no navegador, dados em IndexedDB
pnpm app:dev                 # app desktop com hot reload
pnpm test && pnpm typecheck  # testes de domínio
cd src-tauri && cargo test   # testes do núcleo Rust
pnpm app:build               # instalador
```

Arquitetura: [docs/adr/0001-architecture.md](docs/adr/0001-architecture.md) ·
Modelo de dados: [docs/adr/0002-data-model.md](docs/adr/0002-data-model.md) ·
Design: [docs/DESIGN.md](docs/DESIGN.md) · Especificação: [docs/SPEC.md](docs/SPEC.md)
