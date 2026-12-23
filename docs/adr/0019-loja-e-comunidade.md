# ADR 0019 — Loja de recursos extras e Comunidade

Data: 23/12/2026 · Decisão do responsável pelo produto (Carlos).

## Contexto
A licença vitalícia (17/12/2026) inclui todas as atualizações e os módulos do app.
O responsável quer uma fonte extra de receita para financiar novas funções e,
ao mesmo tempo, manter o app visualmente limpo, sem ferramentas "pegando poeira".

## Decisão
1. **Loja** (`src/services/store.ts`, `src/modules/store/`): recursos extras
   **opcionais**, vendidos à parte, de R$ 2,99 a R$ 14,90, cada um com preço
   diferente. A licença vitalícia continua valendo para tudo o que o app já faz
   e para as atualizações; recursos novos escolhidos pelo responsável podem
   entrar de graça no app. Nada que já foi entregue vira item pago.
2. **Por enquanto é vitrine.** Os 60 recursos aparecem com imagem (desenhada no
   aparelho), título, descrição, "ideal para" e preço, todos marcados "Em
   breve". A pessoa pode marcar os que quer (`store.wishlist`, só local). Um
   recurso só vira comprável quando existir de verdade (regra "nada falso").
3. **Compras não se perdem.** Quando a venda abrir, cada compra será uma chave
   assinada pela mesma chave privada da licença (conferida só no Rust, como a
   `IMX1`), guardada junto da licença e sincronizada; atualizar o app nunca
   remove um recurso comprado. A forma de pagamento ainda será escolhida (custo
   zero para o desenvolvedor).
4. **Ferramentas no menu**: em Configurações → Geral a pessoa esconde as
   ferramentas que não usa (`nav.hidden`). Nada é desligado; a ferramenta
   continua na busca.
5. **Comunidade** (`src/modules/community/`, `src/services/community.ts`): sem
   servidor. Cada versão mensal traz os criadores em destaque do mês anterior
   (`HIGHLIGHT_EDITIONS`), só com o consentimento escrito de cada um. Até a
   primeira edição a tela diz "em breve" e mostra uma prévia com o perfil da
   própria pessoa, nunca pessoas inventadas.
6. **Perfil com foto, nome e @** (migração 0010): a foto é cortada em quadrado
   de 256 px no aparelho e guardada como JPEG no perfil.

## Consequências
- `CLAUDE.md` e os termos de venda precisam dizer que existem extras opcionais.
- Abrir as compras exige: os recursos prontos, o meio de pagamento e a chave de
  desbloqueio no Rust, com testes de que atualizar mantém o acesso.
