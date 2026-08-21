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

### 🔴 Fatia 7 — **Cartão** (travada)

Regra clara: 40% de entrada em PIX + saldo em link, nota 100% do valor, preço
sempre o com nota.

**Falta o número:** a taxa por parcelamento. Sem ela não dá para calcular.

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
| 7 | Cartão | — | 🔴 taxa por parcelamento |
| 8 | Minas | 2, 3 | 🔴 benefício fiscal |

## As 5 perguntas que destravam o resto

1. Preço por quilo da **guilhotina** e do **laser**, e como a **dobra** entra
2. **Taxa de cartão** por parcelamento
3. Qual o **benefício fiscal de Minas**
4. **Revenda**: três faixas ou multiplicador único?
5. O nome da API que o Rafa usa — soou "Focos" (Focus NFe?)
