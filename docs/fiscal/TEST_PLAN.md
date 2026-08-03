# Plano de Testes — Fiscal

## Base que já existe

628 testes em 42 arquivos, todos sobre `src/domain/*` puro. O fiscal entra nessa
mesma disciplina: **a regra tributária é testada sem banco, sem tela e sem rede.**

## Camadas

| Camada | O que cobre |
|---|---|
| Unitário | motor tributário, decimal, seleção de regra, CFOP, propriedade de material |
| Integração | entrada de XML → estoque → financeiro |
| Contrato | `ProvedorNFe` (mock ≡ real na forma) |
| Banco | constraints, unicidade, imutabilidade |
| Schema XML | XSD oficial |
| Assinatura | XMLDSig válida |
| Idempotência | reenvio não duplica |
| Concorrência | dois usuários emitindo ao mesmo tempo na mesma série |
| Permissões | cada tela com cada papel |
| Regressão | nota autorizada continua explicável com a regra da época |

> **Nunca contra a SEFAZ real** (prompt §24).

## Casos mínimos (prompt §24)

**Compras:** interna · interestadual · matéria-prima · uso e consumo · ativo
**Vendas:** produção própria · revenda · interna · interestadual · consumidor final
**Movimentação:** remessa · retorno · industrialização
**Correção:** devolução parcial · devolução total · nota complementar · cancelamento
**Falha:** rejeição · contingência · XML duplicado · estoque insuficiente ·
período fechado · crédito bloqueado
**Especiais:** material de terceiros · sucata · transição IBS/CBS

## Casos específicos da Toledo

| Caso | Por que importa aqui |
|---|---|
| Telha por metro linear | unidade comercial ≠ tributável (PEND-050) |
| Pingadeira somando ao metro | 5,00 + 3 cm = 5,03 na nota? (PEND-051) |
| Eletrostática por face | adicional por metro entra na base |
| Sanduíche com duas bobinas | duas matérias-primas, um produto |
| Retalho e sucata | subproduto com NCM próprio |
| Cliente manda a chapa | industrialização, material de terceiro |

## Teste que não pode faltar

**Soma dos itens = total do documento, em decimal.** É o teste que pega o
problema descrito em [ARCHITECTURE.md §3.1](./ARCHITECTURE.md) — e é exatamente
o tipo de divergência que a SEFAZ rejeita.
