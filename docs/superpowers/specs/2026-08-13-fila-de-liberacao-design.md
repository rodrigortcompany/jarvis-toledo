# A liberação do financeiro mora num lugar só — design

**Data:** 13/08/2026 · **Autor:** Rodrigo + Claude · **Estado:** aprovado, pronto para plano

## O problema

Liberar um orçamento — o ato que o transforma em pedido e manda a fábrica cortar bobina — pode ser feito hoje em **dois lugares**: o botão no detalhe do orçamento e a fila no cockpit do financeiro. Rodrigo, 13/08: *"a liberação do financeiro deve ser dentro do cockpit ou contas a receber"*.

Dois caminhos para a mesma ação irreversível é o padrão que custou quatro correções nesta semana: um deles sempre acaba com uma regra a menos.

E há um segundo problema, achado ao explorar: **a fila do cockpit mostra orçamento que ninguém fechou**.

## O que está errado hoje, com dado real

O cockpit anuncia "5 orçamentos aguardando sua liberação". Dos cinco, **um** foi ganho:

| Orçamento | Valor | Etapa do negócio | É venda? |
|---|---|---|---|
| 10066 · Rodrigo | R$ 17.220 | VENDIDO | sim |
| 10002 · Construtora Horizonte | R$ 61.426 | Em orçamento | não |
| 10003 · Construtora Horizonte | R$ 2.496 | Em orçamento | não |
| 10004 · Agropecuária Boa Vista | R$ 5.943 | Em orçamento | não |
| 10028 · Marmoraria União | **R$ 5.763.000** | Em orçamento | não |

A consulta filtra `liberado_em is null` — e **orçamento, por definição, tem `liberado_em` nulo**. Todo orçamento do funil vira pendência do financeiro.

Isto já foi corrigido uma vez. `src/domain/pendencia-liberacao.test.ts` guarda a regra desde 05/08/2026, com a razão escrita:

> "por que tá pendente de liberação? Sendo que a liberação só deve ocorrer quando tiver na etapa GANHO." (Rodrigo)
>
> ⚠️ O dano não é cosmético: com 2 mil orçamentos por mês seriam 2 mil avisos. Quem olha a pilha para de olhar, e a venda que está DE FATO travada no financeiro some no meio.

A regra existe como **texto num teste**; a consulta do cockpit é montada inline e não passa por ela. Regra que não é código é regra que vale onde alguém lembrou.

## Decisões tomadas

| Questão | Decisão | Por quê |
|---|---|---|
| Onde a liberação vive | **Fila no cockpit.** Contas a receber ganha só uma tarja que leva ao cockpit | Liberar é autorizar, não receber. Contas a receber é carteira, aging e DSO — dinheiro de pedido **já** liberado. O botão num lugar só |
| Botão no detalhe do orçamento | **Sai.** Vira "o que falta" + link | Um endereço para a decisão. O detalhe continua sendo onde se CONFERE |
| Override de produção | **Fica onde está** | Não é a mesma ação: é o PCP empurrando um pedido específico, com motivo escrito. A fila é decisão comercial em lote |
| Quem libera | Kaique, Jefferson ou o financeiro — **todos no mesmo lugar** | Resposta do Rodrigo. Não são duas filas por papel; é uma fila |

## Arquitetura

```
domain/liberacao.ts          ← a regra: quem está de fato aguardando
        │
        ├── cockpit (financeiro/page.tsx)      → a FILA, com o botão
        ├── contas a receber                    → tarja "N aguardando · ver no cockpit"
        └── detalhe do orçamento                → "o que falta" + link, SEM botão
```

**A regra vira função de domínio.** Uma pergunta ("quem aguarda liberação?"), uma resposta, usada pelos três lugares. Hoje a consulta é inline no cockpit e a regra mora num teste.

**Critério:** negócio em etapa **VENDIDO** + documento com `liberado_em` nulo.

## O que a fila mostra

Hoje: orçamento, cliente, total, pago, saldo. Isso responde *quanto*, não *se pode*. Acrescenta:

**O combinado na venda** (`fechamento_forma_pagamento`, `entrada_valor`) ao lado do que entrou. É a conferência que já existe no detalhe do pedido desde 13/08 — agora onde a decisão acontece.

**O que trava, quando trava.** Orçamento com desconto acima da alçada não pode ser liberado — `bloqueiaLiberacao` já barra no servidor, mas a fila mostra o botão verde igual. Passa a aparecer travado, com o motivo.

**Há quanto tempo espera.** O 10001 está parado desde 04/08 e nada na tela diz isso.

**Linguagem do botão:** "Liberar" quando o pagamento está em dia; **"Liberar mesmo assim"** só quando há saldo em aberto ou entrada faltando. Aviso de exceção usado sempre vira ruído e some.

⚠️ **Fora da fila:** quantidade, medidas, cor, perfil. Quem precisa disso está conferindo o produto, não decidindo dinheiro — e está a um clique, no detalhe.

## Erros

Consulta que falha derruba a **fila**, não o cockpit, e diz que falhou em vez de mostrar zero. Zero e "não consegui ler" são coisas diferentes: uma diz "não há o que liberar", a outra não diz nada.

## Testes

- **Unidade:** a regra de domínio — ganho e não liberado entra; em orçamento não entra; liberado não entra; ganho sem documento não entra.
- **Ligação:** o cockpit chama a função de domínio; o detalhe **não** importa mais `liberarPedido` (a guarda quebra se o botão voltar); a tarja de Contas a receber usa a mesma função.
- **Contra o banco real** (`npm run qa`): a fila devolve o 10066 e **não** devolve 10002, 10003, 10004 nem 10028.

## Efeito esperado

O contador do cockpit vai de **5 para 1**. Não é regressão — é o número certo aparecendo pela primeira vez. Os R$ 5,76 milhões da Marmoraria saem da pendência do financeiro porque aquela venda não foi fechada.

## Fora de escopo

- O alerta do PCP ("liberado sem ordem de produção"), criado hoje — resolve outro momento da esteira e continua como está.
- As receitas de Grafite e Amadeirado, que dependem do Kaique.
- Qualquer mudança em quem PODE liberar: `podeLiberarProducao` ficou decidido em 12/08 e não se mexe aqui.
