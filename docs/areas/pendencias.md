# Pendências gerais — o que está esperando alguém

> Cada item foi **verificado no banco ou no código**, não é lembrança.
> Última varredura: 03/08/2026.

## 🔴 Esperando Rodrigo ou Kaique

| # | O quê | Por que importa |
|---|---|---|
| 1 | **Alçada de desconto por vendedora** | `toledo_vendedores` está vazia: ninguém tem teto. Vira exposição real no dia em que as vendedoras tiverem login |
| 2 | **TELHA TERMOPIR sem piso** | 84 linhas, todas sem mínimo. Somado à alçada vazia, é o produto mais exposto |
| 3 | **TR100 — 0,50 ou 0,65?** | `Natural 0,65` existe como cor mas em nenhuma linha da matriz. Foi dito "TR100 é 0,65"; a matriz diz 0,50. Isso é preço |
| 4 | **Planilha Principal** | Descrições e unidades de matéria-prima. Unidade errada quebra contagem e compra de bobina |
| 5 | **Dados fiscais da empresa** | CNPJ, IE, UF, endereço, estabelecimentos, regime, certificado. Bloqueia o módulo fiscal inteiro |
| 6 | **NCM de cada produto** | Melhor caminho: extrair dos XMLs que a Toledo já emitiu/recebeu e o contador validar |
| 7 | Pedido **10007** nunca liberado | segue PARCIAL, sem liberação |

## 🔌 Bloqueado por conexão
Precisa do conector Supabase reautorizado (`/mcp`) para aplicar migration:
- Aprovação de desconto abaixo do mínimo por Kaique/Jefferson
- Remonte (superior/inferior, medida em cm, aviso ao PCP)
- Forma de pagamento (dinheiro / pix com banco / cartão)

## ⚠️ Dívida técnica conhecida

| O quê | Impacto |
|---|---|
| Sem estorno de pagamento de pedido | erro de digitação só se corrige no banco |
| Entrega tudo-ou-nada e sem volta | cliente que não recebeu é avisado que recebeu |
| Três fontes de saldo de estoque | Estoque diz um número, Produção interna diz outro |
| Pedido manual sem piso de preço | a trava só pega o que vem de orçamento |
| Colunas com nome mentiroso | `preco_adicional_m2` guarda R$/metro |
| Contas de teste em produção | `@toledo.test`, um por papel |
| Dinheiro em `number` (float64) | suficiente hoje, **insuficiente para o fiscal** |

## ✅ Fechado recentemente
Pingadeira no metro cobrado · eletrostática só em chapa natural · preço sugerido e
trava do mínimo · frete na receita em linha própria · folha do pedido com valor ·
log auditável por área · data de pagamento obrigatória · carga com meio pedido ·
vendedora fecha a própria venda
