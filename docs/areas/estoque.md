# Estoque

## No sistema
`/painel/estoque` · `/painel/dashboards/estoque` · `/painel/producao-interna`
**Domínio:** `cmv.ts` · `bobina.ts` · `producao-interna.ts`

## Como funciona
Movimentações em `toledo_movimentacao_estoque` (ENTRADA, CONSUMO, AJUSTE), com
custo médio recalculado na entrada. O consumo é automático quando a OP finaliza.

## Regras
- Dupla baixa da mesma OP é bloqueada em código **e** por índice único no banco
- Ajuste exige motivo
- O botão de lançamento trava enquanto processa (o saldo é ler-somar-gravar)

## Aberto
- 🔴 **Três fontes de saldo divergentes:** `materiais.estoque_atual` (Estoque e
  Capacidade) × soma das movimentações (Produção interna). É a segunda que decide
  compra de bobina.
- 🔴 **Descrições e unidades** precisam vir da planilha Principal — unidade errada
  quebra contagem e compra
- ⛔ **Sem NCM** em nenhum material (bloqueia o fiscal)
- ⛔ **Sem proprietário** na movimentação — material de terceiro somaria ao patrimônio
- Sem lote
- Baixa de consumo pode ficar meio-aplicada sem retry possível
