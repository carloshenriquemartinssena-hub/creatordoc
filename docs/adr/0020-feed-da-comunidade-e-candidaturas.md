# ADR 0020 — Feed da Comunidade, vitrine mensal e candidaturas pelo Discord

Data: 23/12/2026 · Pedido do responsável pelo produto (Carlos).

## Contexto
Os dados de cada criador ficam no aparelho dele; não há servidor. Mesmo assim o
responsável precisa (1) publicar os destaques do mês e a vitrine da Loja para
todos os apps sem lançar versão nova e (2) receber um resumo do desempenho de
quem quer concorrer, para montar o Top 1, 2 e 3.

## Decisão
1. **Feed público** `feed/imunixx.json` no repositório `creatordoc-releases`
   (branch `main`). O app baixa pelo Rust (`community_feed`, endereço fixo do
   raw.githubusercontent.com) ao abrir e a cada 3 horas, guarda a última cópia em
   `community.feed` e valida tudo (`parseFeed`). Classe C (gratuito). Dá para
   desligar em Configurações → Geral.
2. **Painel de administração** `admin.html` no site (gh-pages). Entra com uma
   chave fine-grained do GitHub (Contents: Read and write só nesse repositório)
   que fica apenas na memória da aba. "Publicar para todos" grava o feed pela
   API do GitHub. O painel lê as candidaturas coladas do Discord, monta o
   ranking por pontos e preenche o Top 3.
3. **Vitrine do mês**: 5 recursos sorteados entre os que o responsável marcou
   (ou todos), com semente no mês, então todo mundo vê os mesmos 5. O mesmo
   algoritmo existe em `src/services/community.ts` e no painel (teste com
   snapshot).
4. **Candidatura**: do dia 1º ao 10, o criador vê os números do mês anterior,
   a regra de pontos e o que vai ser enviado; com um toque o Rust posta no canal
   do Discord pelo webhook guardado no secret `IMUNIXX_DISCORD_WEBHOOK` (embutido
   no build, como o Pix). A mensagem tem um bloco ```imunixx com os dados em JSON
   para o painel e para automações. Sem o secret, o botão aparece desligado.
5. Só aparece em destaque quem se candidatou (a candidatura é o consentimento).

## Consequências
- O webhook embutido pode ser extraído do app; se alguém abusar, basta criar
  outro no Discord, trocar o secret e lançar versão.
- A pontuação é transparente no app; o responsável pode ajustar os destaques à mão.
