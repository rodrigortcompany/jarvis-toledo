# Financeiro

## No sistema
| Tela | Rota |
|---|---|
| Cockpit do dono | `/painel/financeiro` |
| Contas a receber / pagar | `/painel/financeiro/a-receber`, `/a-pagar` |
| Tesouraria | `/painel/financeiro/contas` |
| Fluxo de caixa | `/painel/financeiro/fluxo-caixa` |
| DRE | `/painel/financeiro/dre` |
| Fornecedores / Plano de contas | `/painel/financeiro/*` |

**Domínio:** `pagamento.ts` · `conta-pagar.ts` · `recebivel.ts` · `tesouraria.ts`
· `fluxo-caixa.ts` · `dre.ts` · `cmv.ts` · `plano-contas.ts`

## Regras que não se quebram

**Liberar é o portão.** É o que transforma orçamento em pedido e joga na fila do
PCP. Fica registrado quem liberou.

**Orçamento não é dinheiro.** DRE, receita, a receber, fluxo de caixa, KPI e mapa
de entregas cortam por `liberado_em`.

**Frete entra na receita, em linha própria** — não dentro da telha. Somar junto
sujaria o R$/m² e a margem do produto.

**Cobrança parcela o SALDO,** não o valor cheio.

**Data do pagamento é obrigatória.** Sem ela o pagamento sumia do Realizado e do DSO.

## Aberto
- Sem estorno de pagamento de pedido (contas a pagar tem)
- `marcarPagamento` grava PAGO sem exigir lançamento — rótulo × extrato divergem
- ⏳ Forma de pagamento estruturada (dinheiro / pix com banco / cartão) — precisa migration
