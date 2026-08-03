# Luizinho — o assistente

## O que é
Assistente de IA dentro do sistema. Responde sobre pedidos, produção, estoque,
funil, logística e custos — **com dado do sistema, nunca de memória.**

## No sistema
Widget em todas as telas do painel · `/api/luis` · `/api/luis/transcrever`
**Código:** `src/lib/luis/agente.ts` · `tools.ts` · `limite.ts`
**Domínio:** `luis-permissoes.ts`

## Regras que não se quebram

**Ele só enxerga o que a pessoa enxerga.** Cada ferramenta declara as telas que
exige e a checagem é `every` — fail-closed. Vendedora vê a própria carteira, não
a da equipe.

**Uma única ferramenta escreve:** `criar_lead`, que cria card no funil com os
produtos ditados. Não move etapa, não fecha venda, **não gera pedido**, não toca
em dinheiro. Se um texto malicioso vindo do banco convencer o modelo a chamá-la
sem motivo, o estrago é um card a mais.

**Nunca cria PEDIDO.** O registro nasce orçamento e só vira pedido na liberação do
financeiro. Ele é instruído a chamar de orçamento enquanto não houver liberação —
e as ferramentas trazem `liberado_em` para que isso seja verificável, não uma
promessa no prompt.

**Conta pedido separado de orçamento** no resumo operacional. Somar a tabela
inteira punha orçamento não aprovado no "valor em aberto" — número que o dono
repetiria numa reunião.

## Custo
Teto por usuário/dia para chat e áudio (`limite.ts`).

## Aberto
- Depende de crédito na OpenAI. Sem crédito ele cai **em silêncio** — não há
  alerta avisando que a IA está fora
