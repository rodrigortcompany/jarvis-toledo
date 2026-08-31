# Preço com nota × sem nota — onde paramos

> **Estado em 25/08/2026.** O cálculo está fechado e no ar (v10.7). O que falta
> são **dois números que só o Kaique tem**, e enquanto eles não vierem 98 produtos
> saem mais caros sem nota do que com nota.

---

## A regra, decidida e implementada

```
com nota → custo LÍQUIDO  (a empresa credita ICMS e PIS/COFINS na entrada)
sem nota → custo BRUTO    (compra sem nota não gera crédito nenhum)
```

Decisão do Rodrigo em 25/08, depois do áudio do Kaique
([transcrição](calls/2026-08-25-kaique-audio-custo-com-e-sem-nota.txt)). A conta
dele, refeita contra o nosso `custoDoInsumo`, bate letra por letra:

| bobina a R$ 6,50/kg | Kaique | nosso código |
|---|---|---|
| sem nota | 6,50 + IPI 3,25% + frete 0,30 = **R$ 7,01** | `(b + b·ipi + frete)` ✅ |
| com nota | 6,50 −4% ICMS −9,25% PIS/COFINS + IPI = **R$ 5,87** | `b(1−icms)(1−pis) + b·ipi` ✅ |

**Prova de que está certo:** `qa/identico-a-calculadora.test.ts` tinha UMA
divergência deliberada codificada — exatamente esta. Removida, as **24.672
comparações** contra o HTML do Kaique passam sem exceção. O sistema é idêntico à
calculadora dele, sem asterisco.

> ⚠️ Eu já tinha mudado isso para o líquido nas duas tabelas, em 17/08 e 18/08,
> para tapar o sintoma da inversão. Estava errado: o sintoma é real, a causa é a
> MARGEM. Apagar a base destruía a diferença de imposto, que existe.

---

## O que ainda falta — as duas perguntas

### 1. Quanto custa a bobina Natural 0,40 comprada SEM NOTA?

A planilha "Precificação 2026" tinha um **terceiro número** que o cadastro de
hoje não tem. Derivei dos 4 itens de Telha Simples, espalhamento zero:

| bobina | com nota | **sem nota** | |
|---|---|---|---|
| Branco, Preto, Cerâmica, Amadeirado, Grafite | 7,50 · 7,99 · 9,95 · 8,52 | mesmo preço | 0% |
| **Natural 0,40** | R$ 8,10/kg | **R$ 7,2906/kg** | **−10,0%** |

Faz sentido: sem documento, o fornecedor dá desconto. Era isso que segurava a
conta em pé na planilha.

**A coluna já existe** (`toledo_cores.custo_bruto_sem_nf`, migration 057) e
`custoDoInsumo` já sabe usá-la. Está **vazia** nas três Naturais.

Sozinho, esse número derruba a inversão de **684 para 92** preços (de 3.120).

> ⚠️ O 7,29 é de agosto e derivado por mim, não veio dele. Preço de aço muda.
> É pergunta de confirmação, não fato.

> ⚠️ A Natural 0,50 apareceu 8,6% **mais cara** sem nota, com 1 item só, e o
> `custo_com_nf` dela nem bate com o nosso cadastro. Dado velho ou errado —
> **não usar**.

### 2. A margem: subir o com papel ou baixar o sem papel?

A distância entre os dois multiplicadores **é o imposto de saída** que o Kaique
descreveu no áudio ("na hora que eu vou vender, tenho que colocar em cima quase
26% de imposto").

| | com nota | sem nota | folga |
|---|---|---|---|
| planilha antiga (Telha Termo, 219 itens) | 1,80 | 1,40 | **1,3571** |
| planilha antiga (Simples / Semi Termo) | 1,95–2,00 | 1,40–1,50 | 1,40–1,46 |
| **sistema hoje** | **1,50** | **1,25** | **1,20** |

Falta exatamente o imposto. Por isso a planilha nunca invertia em 353 itens e o
sistema inverte em 98 dos 371 da matriz.

Os dois caminhos, medidos no catálogo inteiro:

| | resultado |
|---|---|
| baixar o **sem papel** para 27,8% / 20,3% / 12,8% | zero invertidos |
| subir o **com papel** até a folga passar de 1,33 | zero invertidos |
| cadastrar a bobina **e** ajustar para 20 / 29 / 37 | zero invertidos, corte menor |

**Decisão do Rodrigo: quem mexe é o Kaique, na tela de Margens.** Não alterei
nenhum dos seis números.

---

## A tela de Margens agora responde

`/painel/cadastros/margens` mostra, com dado real:

```
98 produtos saem mais caros SEM nota do que COM nota  (de 371 na matriz)
  TELHA SIMPLES TM25/1020 Natural 0,40    com R$ 34,44    sem R$ 38,16
  TELHA TERMOFORRO TM40/980 30mm          com R$ 91,77    sem R$ 101,35
  …e mais 93

para nenhum inverter, o sem papel precisa ficar abaixo de:
  até 50 m  27,8%   ·   50 a 100 m  20,3%   ·   acima de 100 m  12,8%
```

Antes ela simulava com **uma** telha de exemplo — Natural 0,50, justamente uma
das que não invertem. E o dado já era calculado: `Comparativo.invertidos` existia
com o comentário "quem decide a margem precisa ver quantos são", e ninguém
renderizava. Ver [[feedback_dominio_que_ninguem_chama]] §5.

---

## A mensagem pronta para o Kaique

```
Kaique, ouvi seu áudio, ficou claro. Já ajustei o sistema: sem nota
passa a puxar o valor bruto e com nota o líquido, do jeito que você
explicou. Refiz sua conta da bobina de 6,50 aqui e bateu certinho,
7,01 sem nota e 5,87 com nota.

Travei em duas coisas pra fechar o preço:

1) A bobina Natural 0,40 comprada sem nota, quanto tá o quilo hoje?
Na sua planilha ela aparecia a 7,29, contra 8,10 da com nota. Ainda
compra nesse patamar?

2) Você falou dos quase 26% de imposto que entram na venda com nota.
Hoje o sistema não soma isso, ele só aplica a margem: 50% com nota e
25% sem nota. Na sua planilha a distância entre as duas era bem maior,
80% contra 40%. É por isso que aqui algumas telhas estão saindo mais
caras sem nota do que com nota, que é o contrário do que deveria.

Como você prefere resolver, subir a margem do com nota ou baixar a do
sem nota? Me passa os três percentuais de cada faixa (até 50m, 50 a
100m, acima de 100m) que eu já deixo rodando.
```

---

## Onde mexer, quando as respostas chegarem

| resposta | onde |
|---|---|
| preço da bobina sem nota | `toledo_cores.custo_bruto_sem_nf` (+ `codigo_bobina_sem_nf`) |
| margens | tela `/painel/cadastros/margens` — o Kaique mesmo |

Depois de qualquer um dos dois, rodar `npm run qa` — a tela de Margens deve
passar a mostrar zero invertidos, e `qa/identico-a-calculadora` continua sendo a
rede contra mexer na conta sem querer.
