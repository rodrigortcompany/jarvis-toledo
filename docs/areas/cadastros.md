# Cadastros e Preços

## No sistema
`/painel/cadastros/produtos` · `/maquinas` · `/precos` · `/painel/crm/produtos`
**Domínio:** `precificacao.ts` · `receita.ts` · `peso.ts`

## Matriz de preço
`toledo_precos_matriz` é a fonte da cascata e do preço. Chave:
`tipo | máquina | espessura | cor interna | cor externa`

| Tipo | Linhas | Máquinas | Piso |
|---|---|---|---|
| TELHA SIMPLES | 45 | 5 | ✅ |
| TELHA TERMO | 218 | 4 | ✅ |
| TELHA TERMOFORRO | 72 | 1 | ✅ |
| TELHA SEMI TERMO | 18 | 3 | ✅ |
| **TELHA TERMOPIR** | 84 | 1 | 🔴 **nenhuma** |

> "TERMOACÚSTICA" na fala do dia a dia é **TELHA TERMO** na matriz.

## Faixa por metragem
`ACIMA_100` = base · `ACIMA_50` = base × 1,15 · `ABAIXO_50` = base × 1,30
O piso sobe junto — pedido pequeno não vira brecha no mínimo.

## Cores
| Tipo | Quais |
|---|---|
| NATURAL | Natural 0,40 · 0,50 · 0,65 |
| PP (pré-pintada) | Amadeirado · Branco · Cerâmica · Grafite · Preto |
| ELETROSTÁTICA | 15 cores, adicional por metro |

Toda bobina pré-pintada é 0,43 mm — por isso escolher 0,50 elimina as
pré-pintadas.

## Receita (BOM)
Consumo **por metro linear** de telha, com variantes por isolante. Alimenta peso,
consumo teórico e CMV.

## Aberto
- 🔴 TERMOPIR sem piso
- 🔴 `Natural 0,65` existe como cor (5,2 kg/m) mas **não está em nenhuma linha da
  matriz** nem como material — foi dito que o TR100 é 0,65, e a matriz só tem 0,50
- ⚠️ `toledo_cores.preco_adicional_m2` guarda R$/**metro** — nome mente
- ⚠️ `toledo_tabela_preco.preco_m2` seria lido como R$/metro (sem seed hoje)
