# Convide e ganhe — programa de indicação (ideia aprovada, para depois)

> Aprovada pelo responsável pelo produto em 22/12/2026, **para lançar mais tarde**:
> quando o app estiver maduro para distribuição e o público estiver gostando.
> Não construir antes de ele pedir. Desenho visual (três quadros):
> https://claude.ai/artifact/6weKyuhFhwAsek4uEsENPL

## A ideia
Criadores convidam criadores. Quem convida ganha extras no app, ou comissão em
dinheiro se quiser. Quem é convidado compra com desconto. Custo zero para o
desenvolvedor: nada sai do bolso antes de uma venda.

## Como funciona
1. A pessoa pega o código dela (ex.: `IMX-ANA7K`, derivado da própria licença) e um
   link pronto em **Configurações → Convide e ganhe**.
2. O convidado compra pelo link na Hotmart, Kiwify ou Ticto, já com o cupom de
   convidado e o código junto (parâmetro de rastreio do link).
3. Passados os **7 dias de garantia**, a compra conta para quem convidou.

## Duas trilhas
- **Convites (todo cliente):** recompensas dentro do app, por degraus.
- **Afiliados (quem quer renda):** comissão por venda, rastreada e paga pela própria
  plataforma de vendas. Nenhum pagamento à mão.

## Degraus (público pequeno e médio)
| Compras confirmadas | Recompensa |
|---|---|
| 1 | Selo Embaixador e pacote de modelos exclusivos (roteiros, carrosséis) |
| 3 | Temas de cor e ícones exclusivos do app |
| 5 | Acesso antecipado: novas ferramentas semanas antes ("canal Embaixador") |
| 10 | Conselho de criadores: suporte prioritário, voto no próximo módulo, nome nos créditos |

## Criadores grandes: degraus que continuam
Pedido do responsável pelo produto: para criadores grandes as metas sobem conforme
eles vão atingindo, e **quanto mais alto, mais raro e mais respeitado** o título fica
perante os outros criadores. Proposta a detalhar quando chegar a hora: degraus
seguintes (por exemplo 25, 50, 100, 250 compras) com títulos raros e visíveis
(selo no perfil, destaque nos créditos e no site), números definidos com ele.

## Regras que não mudam
- **Recompensa é extra, nunca função principal.** A licença vitalícia promete todos
  os módulos a quem comprou; por isso "ferramenta exclusiva" vira acesso antecipado
  (quem convida usa primeiro, todo mundo recebe depois).
- **Só conta compra confirmada** (depois da garantia, sem reembolso). Download não conta.
- **Dinheiro só pela plataforma de vendas.** Custo zero para o desenvolvedor.
- Do aparelho só sai o código, e só quando a pessoa toca em **Atualizar contagem**.

## Por trás (sem servidor)
App monta o link → plataforma vende (código no parâmetro de rastreio) → a planilha do
Google que já entrega as licenças (`docs/LICENCAS.md`) conta, espera a garantia e
desconta reembolsos → ao bater um degrau, manda por e-mail uma **chave de
recompensa** assinada com a chave privada do vendedor → o app confere a assinatura
sem internet e libera o degrau.

## A decidir / conferir antes de construir
- Desconto do convidado: [SEU %]. Comissão dos afiliados: [SUA %].
- Se Kiwify e Ticto repassam o código do link no aviso de venda (a Hotmart tem `src`)
  e se aceitam cupom no próprio link.
- Números dos degraus para criadores grandes.
