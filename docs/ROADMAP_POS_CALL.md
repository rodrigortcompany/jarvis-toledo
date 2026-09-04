# Roadmap — o que a call de 18/08 abriu

> **Spec:** [`calls/2026-08-18-kaique-roadmap.md`](./calls/2026-08-18-kaique-roadmap.md)
> **Por que este arquivo existe:** a call cobre **quatro subsistemas independentes**.
> Um plano só seria grande demais para alguém revisar, e a skill `writing-plans`
> manda quebrar. Aqui fica a ordem e a razão dela; cada fatia ganha o próprio
> plano em `docs/superpowers/plans/`.

---

## A ordem, e por que ela é essa

### 🔴 Fatia 1 — **Congelar o custo na venda** (fundação do DRE)

**Plano:** [`superpowers/plans/2026-08-21-custo-congelado-e-origem-fiscal.md`](./superpowers/plans/2026-08-21-custo-congelado-e-origem-fiscal.md)

Esta vem primeiro por um motivo que não é preferência: **é prazo de captura de
dado.**

Hoje o item guarda **só o preço** — `toledo_itens_pedido.preco_m2`,
`toledo_negocio_produtos.preco_metro`. **Nenhuma coluna de custo.** O custo é
recalculado do cadastro toda vez que alguém pergunta.

Isso significa que o DRE de julho sairia com o custo de bobina de hoje. É
exatamente o que o Kaique proibiu:

> "Ele tem que considerar sempre o custo de acordo com a data que foi fechada.
> Se alterar, o sistema tem que **manter o que foi para trás** daquela data.
> Senão **distorce todo o período para trás**." — `28:51`

**Toda venda fechada sem o custo congelado é uma venda que nunca vai poder ser
relatada corretamente.** Não dá para reconstruir depois: o cadastro já mudou.
Cada dia de espera é dado perdido, não trabalho adiado.

Junto vem a **origem fiscal da compra** (com nota × sem nota), porque é a outra
metade do mesmo dado e sai da mesma migration.

**Não depende do Kaique.** Pode começar hoje.

---

### 🟡 Fatia 2 — **Regra fiscal por estado**

O que ele ditou, e que já dá para implementar:

| Destino | Comprador | ICMS |
|---|---|---|
| São Paulo | consumidor final **ou** contribuinte | 18% |
| Minas Gerais | contribuinte de ICMS (CNPJ) | 12% |

Mais PIS/COFINS 9,25%, **em cascata** — tira um, depois o outro; nunca a soma.

**Trava parcial:** ele quer que a regra saia do **NCM**, e o NCM de cada produto
não existe no cadastro (`PEND-010` em `fiscal/FISCAL_DECISIONS_PENDING.md`).

**Caminho:** implementar a regra **por UF e tipo de destinatário** agora, com os
números que ele deu, e deixar o NCM como chave adicional quando existir. Assim o
DRE tem imposto de verdade sem esperar o contador.

**Depende da Fatia 1** — a venda precisa saber para qual UF foi.

---

### 🟡 Fatia 3 — **DRE gerencial**

```
venda bruta
  − impostos (ICMS por destino, depois PIS/COFINS)
  = venda líquida
  − custo congelado da venda
  = resultado bruto
```

**Com nota e sem nota em linhas separadas** — *"não dá para ser tudo misturadão"*.

**Depende das Fatias 1 e 2.** Sem custo congelado o número é fantasia; sem regra
fiscal não há venda líquida.

Depois, por camadas (ele foi explícito que é para começar pelo bruto): pessoas/RH
com 1/12 de férias e 13º, energia, manutenção, marketing.

---

### 🟢 Fatia 4 — **Corte e dobra** (módulo novo, independente)

Pode ser construído **em paralelo** com as fatias 1–3. Ele mesmo pediu assim:

> "Desenvolver meio que separado para depois anexar. Fazer todos os testes
> separado. E aí, se atrapalhar, não atrapalha o que está rodando." — `19:43`

E é mais simples num ponto importante: **é tudo com nota, não tem duas tabelas.**

**🔴 TRAVADO — falta input do Kaique:**
1. Preço por quilo da **guilhotina**
2. Preço por quilo do **laser**
3. Como a **dobra** entra — por dobra? por peça? por metro linear?

Sem esses três números não dá para formar preço, e chutar aqui é inventar
(Constitution Art. IV).

O que **não** está travado e dá para adiantar: a estrutura do produto (chapa →
produto), o vínculo do item do fornecedor com o nosso na entrada de nota, e o
campo de **percentual de perda** editável.

---

### 🟢 Fatia 5 — **Assinatura de contrato**

Independente de tudo. Ele autorizou criar conta de teste com o CNPJ da Toledo.

- Enviar **no orçamento**, sem esperar virar pedido
- Tag na tela: `assinado` / `pendente de assinatura`
- Candidatas: Autentique, ZapSign, DocuSign

**Não depende do Kaique** além da conta.

---

### ⚪ Fatia 6 — **Markup de revenda** (3ª tabela)

Pequena e isolada — entra junto com qualquer outra fatia.

**⚠️ Confirmar:** revenda tem as três faixas de metragem, ou é multiplicador
único?

---

### ✅ Fatia 7 — **Cartão** (feita em 31/08/2026)

Regra clara: 40% de entrada em PIX + saldo em link, nota 100% do valor, preço
sempre o com nota.

**A taxa chegou.** O Rodrigo trouxe a proposta **Pagar.me D2** (`TOLEDO METAIS -
D2.pdf`), emitida para o CNPJ 31.648.689/0001-99, com o **Custo Efetivo Total**
por parcelamento — MDR mais antecipação automática, que é o número certo para
formar preço:

| | CET | | CET |
|---|---|---|---|
| à vista | 4,44% | 7x | 10,57% |
| 2x | 5,87% | 8x | 11,46% |
| **3x** | **6,76%** | 9x | 12,35% |
| 4x | 7,66% | 10x | 13,25% |
| **5x** | **8,56%** | 11x | 14,14% |
| 6x | 9,45% | 12x | 15,03% |

### ✅ O JURO É DO COMPRADOR, E VAI ATÉ 5x — Kaique, WhatsApp, 31/08/2026

> "Isso acrescenta no preço."
> "Até 5 máximo."

Confirma o que ele já tinha ditado na call (`35:16`) e encerra a versão sem
repasse que existiu por algumas horas no dia 31/08.

Numa venda de R$ 10.000 em 5x, com 40% de entrada:

| | |
|---|---|
| Entrada em PIX | R$ 4.000,00 |
| Saldo do produto | R$ 6.000,00 |
| **Juro do parcelamento** (8,56%) | **+ R$ 513,60** — por conta do comprador |
| No link, em 5x | R$ 6.513,60 — 5× de R$ 1.302,72 |
| **Total do cliente** | **R$ 10.513,60** |

**⚠️ O juro cobrado e a retenção da operadora NÃO são o mesmo número.** A
Pagar.me cobra sobre o valor **passado no cartão**, que já inclui o juro:

| | |
|---|---|
| Juro repassado ao cliente | R$ 513,60 (6.000 × 8,56%) |
| **Retenção da operadora** | **R$ 557,56** (6.513,60 × 8,56%) |
| Cai na conta, D+2 | R$ 5.956,04 |
| **Líquido da venda** | **R$ 9.956,04** — R$ 43,96 abaixo dos R$ 10.000 |

Esse resíduo de R$ 43,96 é real e some no fechamento do mês se ninguém mostrar.
Não "consertei" a conta do Kaique — a regra é dele e ele confere por ela — mas os
três valores ficam na tela e no banco, em colunas separadas.

**O que foi entregue:**

- `src/domain/taxa-cartao.ts` — a tabela e a conta, sem I/O
- migration **064** — `cartao_parcelas`, `cartao_taxa_pct` e mais duas colunas em
  `toledo_negocios`, com a taxa **congelada na venda**
- migrations **065** e **066** — os nomes das colunas acompanharam as duas
  reviravoltas da regra no mesmo dia. O estado final: `cartao_acrescimo` (juro do
  cliente), `cartao_saldo_no_link` (saldo + juro) e `cartao_retencao` (o que a
  operadora leva). Zero vendas afetadas em qualquer uma delas
- **teto de 5 parcelas no banco**, não só na tela: a constraint saiu de 1..12
  para 1..5, porque tela e action podem ser contornadas por import ou script, e
  um link em 10x com o dobro do juro só aparece quando o cliente reclama
- o modal de Ganho (nas DUAS telas: kanban e painel do negócio) mostra as duas
  metades separadas: **o que o cliente paga** e **o que a Toledo recebe**
- a tela do pedido explica ao financeiro por que o depósito não bate com nenhum
  dos outros números — senão ele segura a liberação achando que há divergência

**⚠️ Três pontos abertos:**

1. **A proposta venceu em 20/08/2026**, e o PDF condiciona as taxas a
   R$ 45.000/mês no cartão (mês 2: 70%; mês 3 em diante: 85%), com
   repreciificação abaixo disso. Confirmar com o Kaique se seguem valendo.
2. **A taxa não entra no DRE ainda.** Ela agora é um custo real e conhecido de
   cada venda no cartão (`cartao_custo_taxa`), mas o DRE lê despesa de
   `toledo_fin_titulos_pagar` e não conhece essa coluna. Entra junto com a
   Fatia 3, como despesa financeira.
3. ~~**A margem do cartão é menor e nada avisa na hora do desconto.**~~
   ✅ **Fechado em 31/08.** Ver abaixo.

---

### ✅ Fatia 7b — **A taxa contra a margem** (31/08/2026)

**⚠️ O REPASSE ENCOLHEU ESTE PROBLEMA**, e vale registrar de quanto: enquanto a
taxa era custo da Toledo, 12x numa venda de R$ 9.000 tirava R$ 811,62. Com o juro
repassado e o teto de 5x, sobra só o **resíduo** — R$ 28,92 na mesma venda. O
alerta continua valendo porque esse número é pequeno o bastante para ninguém
notar, e continua sendo real: numa margem de R$ 20 ele vira prejuízo.

**O buraco:** o desconto é decidido no ORÇAMENTO e a forma de pagamento só no
GANHO. As duas travas existentes aprovam cada uma no seu momento — o preço passou
no piso, o parcelamento está na tabela — e a taxa entra **depois das duas**.
Ninguém somava os dois números.

O caso real, com os números do sistema:

| | |
|---|---|
| Tabela | R$ 10.000 |
| Vendido com 10% de desconto | R$ 9.000 — **passou no piso** |
| Custo congelado dos itens | R$ 8.980 |
| À vista | entrega R$ 8.989,35 · sobra R$ 9,35 ✅ |
| **Em 5x** | entrega **R$ 8.960,43** · **prejuízo de R$ 19,57** 🔴 |

(com custo de R$ 8.980 — a borda em que o resíduo decide)

**O que foi feito** (`src/domain/margem-do-cartao.ts`):

- **Na tela**, no painel do negócio: ao escolher o parcelamento, aparece a margem
  depois da taxa — e um aviso vermelho quando a venda fica abaixo do custo
- **No servidor**, em `moverEtapa`: a mesma checagem, gravada na atividade do
  negócio. Fica ali porque o Ganho tem **duas portas**, e o modal do kanban não
  carrega os produtos — deixar só na tela faria o alerta sumir justamente pelo
  caminho mais rápido
- **Sem custo congelado** (venda anterior à migration 063) o veredito é
  `INDETERMINADO`, nunca `OK`: a tela diz que não dá para conferir

**⚠️ REGISTRA, NÃO TRAVA.** Mesma escolha de `conferirEntrada`: vender no
vermelho para não perder o cliente é decisão comercial legítima; o que não pode é
ser tomada sem saber. Virar bloqueio de liberação é uma linha em
`decidirAprovacao`, se o Rodrigo quiser.

**⚠️ Não há limiar de margem "saudável"** — ninguém definiu esse número, e
chutá-lo seria inventar política de preço (Art. IV). O módulo afirma um único
fato duro: o líquido ficou abaixo do custo. O resto são números na mesa.

---

### ⏳ Fatia 8 — **Operação em Minas** (futuro)

Ele foi explícito na ordem: *"primeiro vamos por aqui, rodar esse negócio. Depois
a gente adequa."*

**Falta saber qual é o benefício fiscal de MG** — ele disse "depois eu te explico"
e não explicou na call.

---

## Resumo da fila

| | Fatia | Depende de | Trava |
|---|---|---|---|
| 1 | Custo congelado + origem fiscal | — | nenhuma ✅ |
| 2 | Regra fiscal por estado | 1 | NCM (contornável) |
| 3 | DRE gerencial | 1, 2 | — |
| 4 | Corte e dobra | — (paralelo) | 🔴 preços laser/guilhotina/dobra |
| 5 | Assinatura de contrato | — | conta de teste |
| 6 | Markup de revenda | — | ⚠️ faixas? |
| 7 | Cartão | — | ✅ feita 31/08 · juro do comprador, até 5x |
| 8 | Minas | 2, 3 | 🔴 benefício fiscal |

## As 5 perguntas que destravam o resto

1. Preço por quilo da **guilhotina** e do **laser**, e como a **dobra** entra
2. ~~**Taxa de cartão** por parcelamento~~ — ✅ resolvido. As taxas vieram da
   proposta Pagar.me D2 e o Kaique confirmou por WhatsApp: **o juro acrescenta no
   preço** (é do comprador) e o parcelamento vai **até 5x**. Resta confirmar com
   ele se as taxas ainda valem — a proposta venceu 20/08
3. Qual o **benefício fiscal de Minas**
4. **Revenda**: três faixas ou multiplicador único?
5. O nome da API que o Rafa usa — soou "Focos" (Focus NFe?)
