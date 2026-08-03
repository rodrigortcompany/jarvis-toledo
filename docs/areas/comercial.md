# Comercial

## O que a área faz
Do primeiro contato ao pedido liberado: funil, orçamento com medidas e preço,
cadência de follow-up, e a ponte para o PCP.

## No sistema
| Tela | Rota | Quem usa |
|---|---|---|
| Funil de vendas | `/painel/crm` | vendedora, PCP, financeiro |
| Negócio (detalhe + orçamento) | `/painel/crm/[id]` | vendedora |
| Orçamentos | `/painel/orcamentos` | vendedora, PCP, financeiro |
| Pedidos | `/painel/pedidos` | vendedora, PCP, financeiro |
| Novo orçamento | `/painel/pedidos/novo` | vendedora, PCP, financeiro |
| Produtos / Tarefas / Cadências | `/painel/crm/*`, `/painel/comercial` | comercial |
| Painel comercial | `/painel/dashboards/comercial` | gestão |
| Proposta ao cliente | `/orcamento/[id]` | vendedora |

**Domínio:** `crm.ts` · `precificacao.ts` · `area.ts` · `alcada.ts` ·
`cadencia.ts` · `funil-avanco.ts` · `eletrostatica.ts` · `faces-produto.ts` ·
`busca-cliente.ts` · `rascunho-orcamento.ts`

## Funil — 7 etapas
`Novo lead → Prospectando → Conversando/Briefing → Em orçamento → Negociação →
Fechamento → Ganho`, com `Perdido` fora do board.

São as mesmas do relatório de avanço que a RT usa. O histórico fica em
`toledo_eventos_status` — sem ele, quem perdeu não diria em que etapa morreu.

## Numeração do documento
`ORC 10007/2026` enquanto é orçamento · `PEDIDO 10007/2026` depois da liberação.

**O número não muda — muda o prefixo.** E o **ano é o de criação**, não o da
liberação: um orçamento de dezembro liberado em janeiro continua /2026, senão o
cliente com a proposta na mão não acha mais o documento.

## Regras que não se quebram

**Preço por metro linear.** `valorItemVenda(metros, preço, desconto)` é a única
fórmula de dinheiro do item. A largura não entra.

**Pingadeira soma ao metro cobrado.** 5,00 m + 3 cm = 5,03 m. Não altera o campo
comprimento — a folha imprime os dois separados, porque a máquina corta 5,00 e
dobra 3.

**Cascata do orçamento:** tipo → máquina → espessura (se termo) → cor interna →
cor externa. Dirigida pela matriz de preço.

**Eletrostática só em chapa NATURAL.** Bobina pré-pintada já vem com tinta curada
em forno; pintar por cima é venda que a fábrica não entrega. Vale **por face**.

**Preço mínimo.** Sugerido e piso vêm da matriz na faixa de metragem. Abaixo do
piso não salva — no orçamento e no pedido, tela e servidor.

**A vendedora fecha a própria venda,** mas o que ela cria nasce ORÇAMENTO. Vira
pedido só quando o financeiro libera. O card mostra a tag: amarelo
"Orçamento · aguardando liberação" → verde "Pedido".

## Aberto
- 🔴 **Alçada de desconto por vendedora** — `toledo_vendedores` está vazia: ninguém tem teto
- 🔴 **TELHA TERMOPIR** — 84 linhas sem preço mínimo, vendível por qualquer valor
- 🔴 **TR100** — a matriz só tem Natural 0,50; foi dito "TR100 é 0,65"
- ⏳ Aprovação de desconto abaixo do mínimo por Kaique/Jefferson (precisa migration)
- ⏳ Remonte (superior/inferior, medida em cm, aviso ao PCP) — precisa migration
