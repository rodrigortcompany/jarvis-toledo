# Motor Tributário

## Princípio

O motor é **função pura**: recebe um contexto, devolve tributos + memória de
cálculo. Sem banco, sem tela, sem rede. É o que permite testá-lo contra a
planilha do contador, linha a linha, sem subir o sistema.

```
calcular(contexto, regrasVigentes) → resultado
```

## Entrada (contexto da operação)

| Grupo | Campos |
|---|---|
| Quem | empresa, estabelecimento, participante, regime do participante, indicador de contribuinte, consumidor final |
| Onde | UF de origem, UF de destino, município |
| Quando | **data do fato gerador** (define a regra vigente) |
| O quê | produto, NCM, CEST, origem da mercadoria, tipo de item |
| Quanto | quantidade, valor unitário, desconto, frete, seguro, outras despesas |
| Como | tipo e natureza de operação, finalidade, produção própria × adquirida, material próprio × de terceiro |
| Referências | documentos referenciados, benefícios aplicáveis |

## Saída

Por item: CFOP · CST de ICMS, IPI, PIS, COFINS (e IBS/CBS quando aplicável) ·
base · redução · alíquota · valor · crédito · ICMS-ST · FCP · DIFAL · IPI · PIS ·
COFINS · IBS · CBS · Imposto Seletivo · mensagens fiscais · fundamento legal ·
**regra aplicada + versão** · memória de cálculo · alertas · bloqueios.

## Seleção da regra — e por que ela precisa se explicar

```mermaid
flowchart TD
  A[Contexto da operação] --> B[Filtra regras vigentes na data]
  B --> C[Filtra por condições: estabelecimento, NCM, participante, UF...]
  C --> D{Quantas sobraram?}
  D -->|zero| E[BLOQUEIO: sem regra — não inventa]
  D -->|uma| F[Aplica]
  D -->|várias| G[Maior prioridade; empate = BLOQUEIO]
  F --> H[Registra regra, versão e por que foi escolhida]
  G --> H
```

**Zero regra não vira default.** O motor bloqueia e diz o que faltou. Um default
silencioso aqui é uma nota errada emitida com aparência de certa.

**Empate de prioridade também bloqueia.** Se duas regras servem, alguém precisa
decidir qual — não o desagrupamento arbitrário de um `sort`.

## Política decimal — obrigatória

> Ver [ARCHITECTURE.md §3.1](./ARCHITECTURE.md). O sistema atual usa `number`
> (float64). **O motor não vai usar.**

| Item | Definição |
|---|---|
| Tipo | decimal (biblioteca), nunca `number` no meio da conta |
| Precisão de valor | 2 casas (moeda) |
| Precisão de alíquota | 4 casas |
| Precisão de quantidade | 4 casas |
| Arredondamento | half-up, no fim de cada tributo |
| Rateio de frete/desconto | proporcional ao valor do item |
| Diferença de centavo | sobra vai para o **item de maior valor** |
| Totalização | soma dos itens; o total do documento **é** essa soma |

> A regra de sobra existe porque somar 3 itens arredondados raramente bate com o
> total arredondado. Sem uma política explícita, a diferença aparece como
> rejeição da SEFAZ.

## Memória de cálculo

Cada tributo guarda a conta que fez, em texto legível:

```
ICMS — regra #42 v3 (vigente desde 01/01/2026)
  base ......... 1.000,00
  redução ...... 0,00
  base final ... 1.000,00
  alíquota ..... 18,0000%
  valor ........ 180,00
  fundamento ... <o que a regra declarar>
```

Isso não é log: é o que o contador lê quando pergunta *"de onde saiu esse valor?"*.

## O que o motor NÃO faz

- não escolhe CFOP por dedução
- não completa CST faltante
- não estima alíquota
- não decide se há crédito (ver [FISCAL_DECISIONS_PENDING](./FISCAL_DECISIONS_PENDING.md) PEND-030)
- não segue quando falta dado obrigatório — bloqueia e nomeia o que falta
