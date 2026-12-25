# Auditoria de custo — IMUNIXX 0.16.0

> Gerado por `pnpm audit:cost` a partir de `src/app/features.ts`, `package.json` e
> `src-tauri/Cargo.toml`. Não edite à mão: um teste falha se este arquivo
> ficar diferente do código. Regras em `docs/SPEC-EXPANSION.md` §15.

## Resumo

- Recursos registrados: 36 (28 liberados, 8 desativados).
- **Pode gerar cobrança ao desenvolvedor?** Não. Nenhum recurso liberado depende de infraestrutura do desenvolvedor.
- **Pode gerar cobrança ao usuário?** Só por escolha dele, em: Desflopa (autópsia do vídeo que flopou e Vacina), Sugestões com IA e simulação de personas, Assistente (conversa com a IA dentro do app), IA de provedor externo.
- Despesa recorrente obrigatória do desenvolvedor: nenhuma.

## Recursos

| Recurso | Etapa | Classe | Estado | Serviços externos |
|---|---|---|---|---|
| Perfil do criador | A | A (Totalmente local) | liberado | — |
| Apoie o IMUNIXX (doação por Pix) | A | A (Totalmente local) | liberado | — |
| Loja de recursos extras (vitrine, compras em breve) | A | A (Totalmente local) | liberado | — |
| Comunidade: destaques do mês (em breve) e foto de perfil | A | A (Totalmente local) + C (Serviço externo com acesso gratuito) | liberado | GitHub (arquivo público do feed); Discord (webhook da comunidade) |
| Tela Hoje (ideia do dia, sequência, meta da semana, melhor horário) | A | A (Totalmente local) | liberado | — |
| Melhores horários no calendário | A | A (Totalmente local) | liberado | — |
| Produtividade e metas | B | A (Totalmente local) | liberado | — |
| Creator Preflight (revisão antes de publicar) | P | A (Totalmente local) | liberado | — |
| Desflopa (autópsia do vídeo que flopou e Vacina) | P | A (Totalmente local) + B (Serviço externo pago pelo usuário) | liberado | Opcional: IA escolhida pelo usuário para ler o roteiro (OpenRouter, Ollama, OpenAI, Anthropic ou Google Gemini), ou o app de IA dele, levado pelo próprio usuário |
| The Viral Web (como as pessoas consomem conteúdo) | P | A (Totalmente local) | liberado | — |
| Asset Manager (biblioteca de arquivos) | W | A (Totalmente local) | liberado | — |
| Templates de conteúdo | W | A (Totalmente local) | liberado | — |
| Carousel Studio (slides e exportação PNG) | D | A (Totalmente local) | liberado | — |
| Publisher: preparar, validar e concluir no app oficial | D | A (Totalmente local) | liberado | — |
| Criação rápida: vídeo pronto, passo a passo, até o Publisher | D | A (Totalmente local) | liberado | — |
| Ideias sem fim: sugestões de conteúdo pelo nicho, no aparelho | D | A (Totalmente local) | liberado | — |
| Creator Analytics por relatórios importados | D | A (Totalmente local) | liberado | — |
| Notificações locais | W | A (Totalmente local) | liberado | — |
| Séries e lacunas do catálogo | P | A (Totalmente local) | liberado | — |
| Experimentos de conteúdo | P | A (Totalmente local) | liberado | — |
| Sugestões com IA e simulação de personas | P | A (Totalmente local) + B (Serviço externo pago pelo usuário) | liberado | IA escolhida pelo usuário: OpenRouter, Ollama, OpenAI, Anthropic ou Google Gemini |
| Assistente (conversa com a IA dentro do app) | P | A (Totalmente local) + B (Serviço externo pago pelo usuário) | liberado | IA escolhida pelo usuário: OpenRouter, Ollama, OpenAI, Anthropic ou Google Gemini |
| Atualizações do aplicativo | v1 | C (Serviço externo com acesso gratuito) | liberado | GitHub Releases (repositório público de instaladores, gratuito) |
| Licença vitalícia e teste grátis de 15 dias | v1 | A (Totalmente local) + C (Serviço externo com acesso gratuito) | liberado | Chave de licença conferida no próprio computador (assinatura digital, sem internet); Microsoft Store, só nas cópias instaladas pela Store: o Windows informa a licença (gratuito) |
| Sincronização entre celular e computador | Sync | C (Serviço externo com acesso gratuito) | liberado | Google OAuth (login com a conta Google do próprio usuário, permissão drive.appdata); Google Drive API: pasta oculta do IMUNIXX no Drive do usuário (gratuito; ocupa o espaço da conta dele); Arquivos (opcional, ligado pelo usuário): vídeos e imagens até 500 MB na mesma pasta oculta, no espaço da conta Google dele |
| Enviar sugestão | v1 | C (Serviço externo com acesso gratuito) | liberado | GitHub Discussions, aberto no navegador (gratuito; publicar exige conta no GitHub) |
| IA local | IA | A (Totalmente local) | liberado | Ollama, instalado pelo usuário neste computador |
| IA de provedor externo | IA | B (Serviço externo pago pelo usuário) | liberado | OpenRouter (login no navegador); OpenAI, Anthropic ou Google Gemini (chave do próprio usuário) |
| Reaproveitador de conteúdo (texto) | F1 | A (Totalmente local) + B (Serviço externo pago pelo usuário) | desativado | IA configurada pelo usuário (local ou externa) |
| Transcrição local para cortes | F2 | A (Totalmente local) | desativado | Download do modelo de transcrição, só com consentimento |
| Conectar YouTube | C | C (Serviço externo com acesso gratuito) | desativado | Google OAuth; YouTube Data API; YouTube Analytics API |
| Conectar Instagram | C | C (Serviço externo com acesso gratuito) + D (Infraestrutura do desenvolvedor) | desativado | Instagram API com login do Instagram; Serviço de troca de token no Cloudflare Workers (plano gratuito), conta do responsável pelo produto |
| Enviar para o TikTok | C | C (Serviço externo com acesso gratuito) | desativado | No computador: a página de envio do TikTok no navegador do usuário (legenda copiada, vídeo mostrado na pasta; sem login no IMUNIXX); Contas de teste (app em sandbox no TikTok for Developers): TikTok Login Kit para desktop (login com a conta TikTok do próprio usuário; permissão user.info.basic); TikTok Content Posting API: vídeo como rascunho na caixa de entrada do usuário (permissão video.upload; gratuito); No celular: o app do TikTok do próprio aparelho, pelo compartilhamento do Android (sem login) |
| Creator Analytics | C | C (Serviço externo com acesso gratuito) | desativado | APIs oficiais das plataformas conectadas |
| Sugestões de hashtags | E | A (Totalmente local) + B (Serviço externo pago pelo usuário) | desativado | IA configurada pelo usuário (local ou externa) |
| Trend Radar (YouTube) | D | C (Serviço externo com acesso gratuito) | desativado | YouTube Data API com a chave gratuita do próprio usuário |

## Serviços do desenvolvedor (classe D)

- **Conectar Instagram** (desativado): Instagram API com login do Instagram; Serviço de troca de token no Cloudflare Workers (plano gratuito), conta do responsável pelo produto.
  Custo: Nenhum no plano gratuito do Cloudflare Workers; ao atingir o limite diário o serviço recusa requisições em vez de cobrar.
  Autorização: Autorizado pelo responsável pelo produto em 17/12/2026: login de um ou dois cliques, hospedado no plano gratuito do Cloudflare Workers.

## Hospedagem e armazenamento

- Dados do usuário: SQLite local no computador dele; backups locais. Nenhum armazenamento central.
- Hospedagem do desenvolvedor: apenas o serviço de troca de token acima, que não guarda dados nem conteúdo.

## Autenticação

- Conectar YouTube (desativado): Google OAuth; YouTube Data API; YouTube Analytics API
- Conectar Instagram (desativado): Instagram API com login do Instagram; Serviço de troca de token no Cloudflare Workers (plano gratuito), conta do responsável pelo produto
- Enviar para o TikTok (desativado): No computador: a página de envio do TikTok no navegador do usuário (legenda copiada, vídeo mostrado na pasta; sem login no IMUNIXX); Contas de teste (app em sandbox no TikTok for Developers): TikTok Login Kit para desktop (login com a conta TikTok do próprio usuário; permissão user.info.basic); TikTok Content Posting API: vídeo como rascunho na caixa de entrada do usuário (permissão video.upload; gratuito); No celular: o app do TikTok do próprio aparelho, pelo compartilhamento do Android (sem login)
- Creator Analytics (desativado): APIs oficiais das plataformas conectadas
- Credenciais e tokens ficam no cofre do sistema operacional, nunca no SQLite nem no frontend.

## Preço de APIs e cobranças ao usuário

- Desflopa (autópsia do vídeo que flopou e Vacina) (liberado): Só se o usuário pedir a leitura com IA e escolher um modelo pago no provedor que conectou
- Sugestões com IA e simulação de personas (liberado): Só se o usuário escolher um modelo pago no provedor que conectou
- Assistente (conversa com a IA dentro do app) (liberado): Só se o usuário escolher um modelo pago no provedor que conectou
- IA de provedor externo (liberado): O provedor escolhido pode cobrar do usuário pelo uso, conforme o plano dele
- Reaproveitador de conteúdo (texto) (desativado): Só se o usuário escolher um provedor de IA externo pago
- Sugestões de hashtags (desativado): Só se o usuário escolher um provedor de IA externo pago
- Comunidade: destaques do mês (em breve) e foto de perfil (liberado): acesso gratuito; sujeito a cotas do provedor
- Atualizações do aplicativo (liberado): acesso gratuito; sujeito a cotas do provedor
- Licença vitalícia e teste grátis de 15 dias (liberado): acesso gratuito; sujeito a cotas do provedor
- Sincronização entre celular e computador (liberado): acesso gratuito; sujeito a cotas do provedor
- Enviar sugestão (liberado): acesso gratuito; sujeito a cotas do provedor
- Conectar YouTube (desativado): acesso gratuito; sujeito a cotas do provedor
- Enviar para o TikTok (desativado): acesso gratuito; sujeito a cotas do provedor
- Creator Analytics (desativado): acesso gratuito; sujeito a cotas do provedor
- Trend Radar (YouTube) (desativado): acesso gratuito; sujeito a cotas do provedor

## Recursos desativados neste release

- Reaproveitador de conteúdo (texto) — liberação exige: Etapa F1 concluída e testada
- Transcrição local para cortes — liberação exige: Etapa F2 concluída e testada
- Conectar YouTube — liberação exige: Verificação do app no Google (domínio próprio, política de privacidade, vídeo de demonstração)
- Conectar Instagram — liberação exige: Revisão do app pela Meta; Serviço de troca de token publicado
- Enviar para o TikTok — liberação exige: Decisão do responsável pelo produto de reativar o envio direto (DIRECT_SEND em src/app/flags.ts)
- Creator Analytics — liberação exige: Etapa C concluída e testada; Ao menos uma plataforma liberada
- Sugestões de hashtags — liberação exige: Etapa E concluída e testada
- Trend Radar (YouTube) — liberação exige: Etapa D concluída e testada

## Dependências de terceiros

Bibliotecas de código aberto, sem licença paga. Nenhuma faz chamadas de rede por conta própria.

**Interface (npm):** @fontsource-variable/instrument-sans, @tanstack/react-query, @tauri-apps/api, @tauri-apps/plugin-dialog, @tauri-apps/plugin-notification, @tauri-apps/plugin-opener, @tauri-apps/plugin-process, @tauri-apps/plugin-updater, @tesseract.js-data/eng, @tesseract.js-data/por, cmdk, date-fns, lucide-react, react, react-dom, sql.js, tesseract.js, tesseract.js-core

**Núcleo (Rust):** base64, chrono, flate2, getrandom, keyring, log, qrcode, reqwest, ring, rusqlite, rustls, serde, serde_json, sha2, tauri, tauri-plugin-dialog, tauri-plugin-log, tauri-plugin-notification, tauri-plugin-opener, tauri-plugin-process, tauri-plugin-updater, thiserror, tokio, unicode-normalization, webpki-root-certs, windows
