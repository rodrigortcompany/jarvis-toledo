# Logística

## No sistema
`/painel/logistica/romaneios` · `/painel/logistica/veiculos` ·
`/romaneio-entrega/[id]`
**Domínio:** `carga.ts` · `romaneio.ts` · `entrega.ts`

## Fluxo
`MONTANDO → CARREGANDO → EM_ROTA → ENTREGUE`

## Regras
**Pronto para carga = TODAS as OPs ativas finalizadas** (`pedidoProntoParaCarga`).
OP cancelada não conta. A regra é única — antes a tela pedia uma OP e o automático
pedia todas, e meio pedido subia no caminhão com o peso do pedido inteiro.

**Romaneio não mostra preço.** Mostra o número do pedido e a data prometida.

**Avanço tem guard atômico** — dois cliques mandavam dois WhatsApp ao cliente.

**Carga automática:** pedido inteiro finalizado entra sozinho numa carga MONTANDO
agrupada por cidade.

## Aberto
- Entrega é tudo-ou-nada e **sem volta**: se 3 de 4 paradas foram entregues, marcar
  entrega marca as 4 e avisa os 4 clientes
- `removerPedidoRomaneio` não checa status — dá para remover pedido de carga entregue
