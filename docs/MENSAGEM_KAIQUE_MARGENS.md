# Mensagem para o Kaique — as margens do sem papel

> Números apurados em 01/09/2026 contra o cadastro real, com a matriz de preço
> que está no ar. O script que os produziu foi temporário; para refazer, o
> caminho é `composicaoDaTelha` + `precosNaFaixa`, como em
> `qa/precos-vs-planilha.test.ts`.

## Os números

**TELHA SIMPLES — Natural 0,40** · custo/m líquido R$ 20,41 · bruto R$ 27,13

| Faixa | Com papel | Sem papel | |
|---|---|---|---|
| acima de 100 m | 50% → **R$ 30,62** | 25% → **R$ 33,92** | 🔴 +R$ 3,30 |
| de 50 a 100 m | 60% → R$ 32,66 | 32% → R$ 35,82 | 🔴 +R$ 3,16 |
| até 50 m | 70% → R$ 34,70 | 40% → R$ 37,99 | 🔴 +R$ 3,29 |

**TELHA TERMO — Natural 0,40 nas duas faces + EPS 30mm** · líquido R$ 50,51 · bruto R$ 66,89

| Faixa | Com papel | Sem papel | |
|---|---|---|---|
| acima de 100 m | 50% → **R$ 75,76** | 25% → **R$ 83,61** | 🔴 +R$ 7,85 |
| de 50 a 100 m | 60% → R$ 80,81 | 32% → R$ 88,30 | 🔴 +R$ 7,49 |
| até 50 m | 70% → R$ 85,86 | 40% → R$ 93,65 | 🔴 +R$ 7,79 |

## Por que inverte

Não é bug de conta: é aritmética das margens. A razão bruto/líquido é **1,33**
(ICMS 18% + PIS/COFINS 9,25% na bobina e no EPS), e `1,25 × 1,33 = 1,66` contra
`1,50` do com papel. Enquanto o markup sem papel for maior que os tetos abaixo,
ele passa o com papel em TODA faixa.

**Tetos para não inverter:**

| Faixa | Teto | Hoje |
|---|---|---|
| acima de 100 m | **12,8%** | 25% |
| de 50 a 100 m | **20,4%** | 32% |
| até 50 m | **27,9%** | 40% |

## As duas saídas

1. **Baixar o markup sem papel** para abaixo dos tetos.
2. **Cadastrar o custo da bobina sem nota.** Na planilha "Precificação 2026" a
   Natural 0,40 sem nota saía a **R$ 7,29/kg** contra R$ 8,10 com nota — o
   fornecedor dava desconto sem documento. Hoje as duas tabelas partem do MESMO
   R$ 7,20, então o sem papel carrega o imposto cheio sem o desconto que o
   compensava. A coluna existe (`toledo_cores.custo_bruto_sem_nf`) e está vazia
   nas 23 cores.

A segunda é a que corrige a CAUSA. A primeira trata o efeito.

## O texto

```
Kaique, preciso fechar dois números seus antes de abrirmos o sistema
para as meninas — e é melhor você ver o efeito do que eu explicar.

Do jeito que as margens estão hoje, a telha SEM papel sai MAIS CARA
que a com papel. Nos dois produtos que mais saem:

Telha Simples Natural, acima de 100m:
   com papel  R$ 30,62
   sem papel  R$ 33,92   ← R$ 3,30 mais cara

Telha Termo Natural EPS 30, acima de 100m:
   com papel  R$ 75,76
   sem papel  R$ 83,61   ← R$ 7,85 mais cara

Acontece em todas as faixas, nos dois produtos.

O motivo é a conta: com nota a gente credita ICMS e PIS/COFINS, então
o custo líquido é 33% menor que o bruto. Só que o markup do sem papel
(25%) não é pequeno o bastante para compensar essa diferença contra os
50% do com papel.

Tem dois caminhos, e eu acho que o segundo é o certo:

1) Baixar o markup do sem papel. Para nunca inverter, teria que ficar
   abaixo de 12,8% (acima de 100m), 20,4% (50 a 100m) e 27,9% (até 50m).

2) Cadastrar quanto custa a bobina COMPRADA SEM NOTA. Na sua planilha
   antiga a Natural 0,40 sem nota estava R$ 7,29 o quilo, contra R$ 8,10
   da com nota — o fornecedor dava desconto por não emitir. Hoje o
   sistema usa o mesmo R$ 7,20 nas duas, então o sem papel fica com o
   imposto cheio e sem o desconto que compensava.

Você ainda compra a Natural sem nota nesse patamar? Se sim, eu cadastro
esse valor e a maior parte da inversão some sozinha.

E me confirma se as margens de hoje (50/60/70 com papel e 25/32/40 sem
papel) são as que você quer, ou se quer mexer.
```
