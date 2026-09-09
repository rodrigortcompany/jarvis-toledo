# Mensagem para o Kaique — o sem papel saindo mais caro (09/09/2026)

> Números apurados contra o cadastro real do sistema, com os insumos como ele
> deixou. Reproduzem exatamente o que apareceu na tela do Rodrigo.
>
> ⚠️ O sistema já foi protegido: ele **não deixa mais** o sem papel sair acima do
> com papel (commit `7fd8362`). Mas hoje o grampo faz os dois ficarem IGUAIS —
> mais barato de verdade só sai corrigindo a origem, que é o que esta mensagem
> pergunta.

## O texto (para mandar no WhatsApp)

```
Kaique, achei por que a telha sem papel está saindo mais cara que a
com papel. É uma coisa só, e é rápido de resolver.

A bobina Natural 0,40 está cadastrada com ICMS de 18%. Todas as
outras cores estão com 4% — Branco, Natural 0,50 e Natural 0,65.

Isso muda tudo, porque o ICMS vira crédito na compra com nota:
quanto maior a alíquota, mais barato fica o custo com papel, e o
sem papel acaba passando por cima.

Hoje, Telha Termo Natural com EPS 30, até 50m:
   com papel  R$ 85,86
   sem papel  R$ 93,65   ← 7,79 mais cara

Se a Natural 0,40 estiver com 4% igual às outras, arruma sozinho,
sem mexer em margem nenhuma:
   com papel  R$ 97,21
   sem papel  R$ 93,65   ← 3,7% mais barata, como tem que ser

E na Telha Simples acima de 100m ficaria R$ 35,62 com papel contra
R$ 33,92 sem papel.

Então a pergunta é uma só: a Natural 0,40 é importada ou nacional?

Se for importada como as outras, os 18% são erro de digitação e eu
troco pra 4% que resolve tudo.

Se for nacional mesmo e 18% estiver certo, aí o que precisa mudar
é a margem do sem papel — teria que cair de 25% pra uns 7% acima de
100m, de 32% pra 14% na faixa do meio, e de 40% pra 22% até 50m.
São cortes grandes, por isso quero confirmar antes.

Uma segunda coisa, que some junto com essa: quanto custa o quilo da
Natural 0,40 comprada SEM NOTA hoje? Na sua planilha antiga ela
aparecia a R$ 7,29, contra R$ 8,10 da com nota — o fornecedor dava
desconto por não emitir. Hoje o sistema usa o mesmo R$ 7,20 nas
duas, então o sem papel carrega o imposto cheio e não tem o desconto
que compensava. Se você ainda compra nesse patamar, me passa o valor
que eu cadastro.
```

## Para consulta, se ele pedir detalhe

**Por que o ICMS inverte o preço.** O crédito só existe com documento. Com 18%
de ICMS, o custo líquido cai muito mais que o bruto:

| | ICMS 18% (hoje) | ICMS 4% |
|---|---|---|
| custo/m líquido (Termo) | R$ 50,51 | R$ 57,18 |
| custo/m bruto | R$ 66,89 | R$ 66,89 |
| **razão bruto/líquido** | **1,3244** | **1,1698** |

A conta que decide é `markup_sem × razão` contra `markup_com`:
`1,25 × 1,3244 = 1,66 > 1,50` inverte · `1,25 × 1,1698 = 1,46 < 1,50` não inverte.

**Os markups que resolveriam mantendo os 18%** (para o sem papel ficar 5% abaixo):

| Faixa | precisaria ser | hoje |
|---|---|---|
| acima de 100 m | ~7,2% | 25% |
| 50 a 100 m | ~14,5% | 32% |
| até 50 m | ~21,7% | 40% |

**Onde mexer, quando ele responder:**

| resposta | onde |
|---|---|
| Natural 0,40 é importada (4%) | `toledo_cores.icms_pct` da Natural 0,40 |
| é nacional (18% certo) | tela Cadastros → Margens, os três do sem papel |
| preço da bobina sem nota | `toledo_cores.custo_bruto_sem_nf` (+ `codigo_bobina_sem_nf`) |
