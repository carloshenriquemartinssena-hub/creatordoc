# ADR 0015 — Carousel Studio, Publisher e Creator Analytics sem API

Status: aceito (19/12/2026). Pedido do responsável pelo produto: "desenvolva a
fase 3 do plano, a fase 4 para desbloquear as principais ferramentas publishers
que estão no seu estúdio e Creator Analytics". Escolha dele entre as opções
apresentadas: **"Pelo que funciona já"** — tudo o que roda localmente agora; o
envio direto pelas APIs fica para quando os apps de desenvolvedor dele forem
aprovados pelas plataformas.

## Contexto
Publicar e ler números direto das contas exige apps aprovados no Google Cloud
(YouTube Data/Analytics), no TikTok for Developers (Content Posting, com
auditoria) e na Meta (Instagram Graph, com revisão do app). Sem essa aprovação,
qualquer botão "Publicar" seria falso — e a regra do produto proíbe
funcionalidade falsa. O que o criador já tem hoje: os arquivos, os textos e os
relatórios em CSV que cada plataforma exporta.

## Decisões
- **Migração 0007 (`distribute`)**: `carousels`, `carousel_slides`,
  `publications`, `publication_targets`, `analytics_imports`, `analytics_rows`,
  com os campos de sincronização e gatilhos de `sync_changes` de sempre.
- **Carousel Studio (local)**: slides de capa, texto, lista, imagem e chamada;
  temas prontos e cores próprias; desenho em `<canvas>` no tamanho final
  (1080×1350, 1080×1080 ou 1080×1920) e exportação em PNG numa pasta nova
  (`export_images`, nunca sobrescreve). Imagens do usuário são lidas pelo núcleo
  (`read_image_data_url`) só no computador.
- **Publisher, primeira etapa: preparar, conferir, concluir no app oficial.**
  Uma publicação tem um texto principal e um destino por rede, cada um com
  formato, título, texto próprio opcional, data e status independentes
  (`draft`, `scheduled`, `requires_user_action`, `published`, `skipped`). A
  conferência usa os mesmos limites do Preflight (`LIMITS`). "Concluir no app"
  copia o texto, abre a página de envio da rede e mostra o arquivo; quem marca
  "publicado" é a pessoa (com o link, se quiser). Nada é enviado em nome dela.
- **Creator Analytics, primeira etapa: importar relatórios CSV.** Leitor
  tolerante (BOM, `,`/`;`/tab, aspas, números e datas em pt e en) e
  reconhecimento das colunas do YouTube Studio, TikTok Studio e Meta, com
  mapeamento editável antes de importar. Linha "Total" ignorada; horas viram
  minutos. Totais não contam duas vezes: relatório diário vence o por
  publicação da mesma rede, e o mesmo post ou dia importado de novo conta uma
  vez. Publicações são ligadas a conteúdos de mesmo título. XLSX não é lido
  ("exporte como CSV").
- **Recursos** `carousel_studio`, `publisher_prepare` e `analytics_import`
  liberados, classe A (locais). `creator_analytics` e os adaptadores de
  publicação pelas APIs continuam não liberados.
- **Cores das redes nos gráficos**: `--color-chart-yt/tt/ig`, tons das marcas
  ajustados para passar nas verificações de cor (daltonismo, contraste,
  luminosidade) nos temas escuro e claro.

## Consequências
- O criador já organiza, confere e acompanha a distribuição sem esperar as
  aprovações; quando os apps forem aprovados, o mesmo `publication_targets`
  recebe o envio automático, e os mesmos gráficos passam a ler da API.
- Números só existem depois de importados: a tela diz de onde vêm e qual
  período cobrem.
