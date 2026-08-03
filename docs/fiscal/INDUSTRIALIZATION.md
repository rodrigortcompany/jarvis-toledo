# Industrialização e Material de Terceiros

## Por que isto é crítico na Toledo

A Toledo fabrica **conforme a medida do cliente**. Dependendo de quem fornece a
chapa, a mesma operação física é fiscalmente diferente:

| Cenário | Material | Fiscalmente é |
|---|---|---|
| Cliente pede telha, Toledo usa a própria bobina | próprio | venda de produção própria |
| Cliente **manda a chapa** e a Toledo perfila | do cliente | industrialização por encomenda |
| Toledo manda material para terceiro cortar | próprio, em terceiro | remessa + retorno |

> **A pergunta "de quem é o material?" muda CFOP, incidência e patrimônio.**
> Ver PEND-020 — qual desses a Toledo faz hoje precisa ser confirmado.

## Propriedade — campo obrigatório da movimentação

```mermaid
stateDiagram-v2
  [*] --> Proprio: compra
  [*] --> DeTerceiro: recebe do cliente
  Proprio --> EmTerceiro: remessa p/ industrializar
  EmTerceiro --> Proprio: retorno
  Proprio --> EmProcesso: consumo na OP
  DeTerceiro --> EmProcesso: consumo na OP
  EmProcesso --> Acabado: produção
  EmProcesso --> Retalho: sobra aproveitável
  EmProcesso --> Sucata: perda
  Acabado --> [*]: venda / devolução ao dono
```

**Material de terceiro não entra no patrimônio.** Hoje
`toledo_movimentacao_estoque` não tem esse campo — toda movimentação é tratada
como própria. É a alteração de tabela existente mais importante do módulo.

## Conta-corrente por participante

Para cada cliente que manda material:

| Campo | Para quê |
|---|---|
| nota de remessa | de onde veio |
| item, quantidade remetida | o que entrou |
| quantidade retornada | o que já voltou |
| quantidade consumida | o que virou produto |
| perda | o que virou sucata |
| **saldo** | o que ainda está aqui |
| produto resultante | o que foi feito |
| prazo | o fisco tem prazo para retorno |
| notas vinculadas | rastreabilidade |

O saldo é a resposta para *"quanto de material do cliente X ainda está na
fábrica?"* — pergunta que hoje o sistema não sabe responder.

## Rastreabilidade (prompt §19)

Da NF-e de compra até a NF-e de venda, e de volta:

```mermaid
flowchart LR
  NFC[NF-e compra] --> MP[Matéria-prima + lote]
  MP --> OP[Ordem de produção]
  OP --> MAQ[Máquina + operador]
  MAQ --> CONS[Consumo]
  CONS --> PROD[Produto]
  PROD --> PED[Pedido]
  PED --> CLI[Cliente]
  CLI --> NFV[NF-e venda]
  NFV -.caminho inverso.-> NFC
```

**Baseada em relacionamento, não em observação.** O sistema já tem boa parte:
OP → máquina → consumo por metro → item do pedido. Falta amarrar as duas pontas
(NF-e de entrada e de saída) e o **lote**, que hoje não existe.
