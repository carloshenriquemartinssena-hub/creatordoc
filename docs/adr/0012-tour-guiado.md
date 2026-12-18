# ADR 0012 — Tour guiado opcional

Status: aceito (18/12/2026). Pedido pelo responsável pelo produto no prompt
"IMUNIXX — The Viral Web + atualizações pendentes + Git + onboarding".

## Contexto
Quem abre o IMUNIXX pela primeira vez vê muitos módulos. O pedido: um passo a
passo interativo que destaque elementos reais da tela, que possa ser pulado ou
fechado a qualquer momento, que não seja obrigatório, que possa ser refeito em
Settings ou numa área de ajuda e que nunca bloqueie o uso normal.

## Decisões
- **Convite, não imposição.** Depois que a pessoa aceita o aviso de uso, aparece
  um cartão pequeno no canto ("Primeira vez por aqui?") com "Fazer o tour" e
  "Agora não". Ele não rouba o foco nem cobre a tela, e aparece uma vez só.
- **Elementos reais.** Cada passo aponta para um elemento marcado com
  `data-tour` (itens da barra lateral, busca, botão The Viral Web). Um anel âmbar
  acompanha o elemento mesmo se o layout mudar. Um teste garante que todo passo
  aponta para um elemento que existe no código.
- **Nunca bloqueia.** Não há camada escura nem modal: tudo continua clicável.
  A pessoa pode sair do roteiro e o cartão espera. Se o elemento não estiver na
  tela, o cartão fica no canto sem anel.
- **Sair a qualquer hora.** Botão X, "Pular tour" e Esc (quando nenhuma janela
  do app está aberta).
- **Refazer.** Settings → Ajuda (com "Continuar de onde parei" e a lista de
  atalhos) e "Fazer o tour guiado" na paleta `Ctrl K`.
- **Memória.** `onboarding.tour` em `user_settings` guarda como terminou
  (concluído, fechado em tal passo, recusado) e quando. Nada sai do computador.
- **Sete passos** curtos: Overview, busca e atalhos, IdeaVault, Calendar,
  Production Board, Preflight + The Viral Web, Settings.

## Consequências
- Quem atualizar de uma versão anterior também vê o convite uma vez.
- Ao mudar um módulo de lugar, o teste de `data-tour` avisa se o tour ficou
  apontando para algo que não existe.
