# Produção e PCP

## O que a área faz
Recebe o pedido liberado, programa, produz e finaliza — baixando material.

## No sistema
| Tela | Rota |
|---|---|
| Kanban PCP | `/painel/pcp` |
| Produção interna | `/painel/producao-interna` |
| Painel produção | `/painel/dashboards/producao` |
| Folha de produção | `/pdf-producao/[id]` |
| Folha com valor | `/pedido-valores/[id]` |

**Domínio:** `kanban.ts` · `status.ts` · `receita.ts` · `peso.ts` ·
`producao-interna.ts` · `folha-producao.ts` · `entrega.ts` · `bobina.ts`

## Fluxo
`PENDENTE → EM_PRODUCAO → FINALIZADO`, com CANCELADO fora da linha.
FINALIZADO é terminal — não existe "desfinalizar".

## Regras que não se quebram

**Só entra na fila quem foi liberado pelo financeiro.** O PCP pode forçar com
override e motivo — e quando força, **assina**: o registro passa a ser pedido e
`liberado_por` recebe quem autorizou.

**A folha de produção não tem preço.** Nunca. Se o pedido ainda não foi liberado,
ela sai carimbada "ORÇAMENTO — NÃO LIBERADO PARA PRODUÇÃO".

**A folha COM valor só aparece em FINALIZADO** e só para quem pode ver preço —
`produção` não vê.

**Programar exige data prevista e caminhão** (ou retirada pelo cliente).

**Transição de OP tem guard atômico:** o update casa com o status lido. Dois
cliques não duplicam evento, consumo nem carga.

**Consumo por METRO LINEAR**, não por área — a chapa entra plana com largura fixa.

## Aberto
- Três fontes divergentes de saldo de estoque (ver [estoque.md](./estoque.md))
- Lote não existe — bloqueia rastreabilidade fiscal completa
