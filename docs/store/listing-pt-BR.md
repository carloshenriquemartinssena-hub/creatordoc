# Textos da listagem na Microsoft Store (Português do Brasil)

Copie cada bloco para o campo de mesmo nome no Partner Center. Só descreve o que
o app já faz; módulos planejados não entram na lista de recursos.

## Nome
IMUNIXX

## Descrição curta
Organize ideias, produção e calendário dos seus conteúdos. Seus dados ficam no seu computador.

## Descrição
O IMUNIXX é o lugar para organizar todo o seu trabalho de criador de conteúdo: das ideias soltas até o que já foi publicado.

Ele funciona sem internet e sem conta. Tudo o que você escreve fica no seu computador, com backups automáticos e exportação completa dos seus dados quando você quiser.

O que você encontra:
• IdeaVault: guarde ideias, organize por tema e amadureça cada uma até virar conteúdo.
• Production Board: acompanhe cada conteúdo do roteiro à publicação, etapa por etapa.
• Content Calendar: planeje o que sai e quando, em cada plataforma.
• Creator Preflight: revise cada conteúdo antes de publicar, com os limites de cada plataforma, a abertura do roteiro e as capas, sempre mostrando a evidência.
• Content Strategy: planeje séries e veja as lacunas do seu catálogo.
• Experiments: teste uma mudança por vez e registre o que aprendeu.
• Overview: veja sua consistência em um heatmap, sua sequência de dias e a atividade recente.
• Produtividade: metas, sessões de trabalho e quanto tempo cada etapa costuma levar, medidos só pelo que você registrou.
• Perfil do criador: seu nicho, público e preferências em um só lugar.
• IA opcional: conecte OpenRouter, Ollama ou a sua própria chave da OpenAI, Anthropic ou Google para receber sugestões de abertura, títulos e simulações de público. Você vê o que é enviado antes de enviar.

Teste grátis por 15 dias. Depois, acesso vitalício com pagamento único, com todas as atualizações e módulos futuros inclusos. Sugestões são bem-vindas pela página do projeto.

## Recursos do produto (um por linha, até 20)
Organize ideias por tema e etapa
Quadro de produção do roteiro à publicação
Calendário de conteúdo por plataforma
Revisão antes de publicar com limites de cada plataforma
Análise de capas no próprio computador
Séries planejadas e lacunas do catálogo
Experimentos com uma variável por vez
IA opcional com o seu próprio provedor
Heatmap de consistência e sequência de dias
Metas e sessões de trabalho
Tempo médio de cada etapa da produção
Funciona offline e sem conta
Dados guardados no seu computador
Backups automáticos e restauração
Exportação completa em JSON e CSV

## Palavras-chave (até 7)
criador de conteúdo
planejamento de conteúdo
calendário editorial
roteiro
youtube
produtividade
organizador de ideias

## Capturas de tela
Envie os arquivos de `docs/store/screenshots/` nesta ordem, com as legendas:
1. `1-overview.png` — Sua consistência em um olhar
2. `2-ideavault.png` — Ideias organizadas até virarem conteúdo
3. `3-production.png` — Cada conteúdo, do roteiro à publicação
4. `4-calendar.png` — O que sai e quando, em cada plataforma
5. `5-productivity.png` — Metas e tempo de cada etapa
6. `6-preflight.png` — Revise cada conteúdo antes de publicar

## Justificativa de funcionalidade restrita (runFullTrust)
IMUNIXX is a desktop (Win32) application built with Tauri and packaged as MSIX. runFullTrust is required for every packaged desktop application. The app stores the user's data in a local SQLite database inside its package LocalState folder, creates local backups, and opens files the user explicitly links to their content items. It does not install drivers or services, does not update itself (updates come only from the Store) and does not collect data.

## Notas para certificação
No account or sign-in is needed. On first launch, a short usage notice explains what the analyses are; click "Entendi e concordo". AI connections (Settings → Conexões de IA) are optional and require the user's own provider (OpenRouter sign-in, a local Ollama install, or the user's own API key); every other feature works without them. On first launch, the Overview screen suggests filling in an optional creator profile; the app is fully usable offline. Modules marked "Planejado" (planned) are shown as upcoming and are not yet functional by design.
