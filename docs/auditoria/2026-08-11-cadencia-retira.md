# Auditoria — Cadência do pedido, com foco em CLIENTE RETIRA

**Data:** 2026-08-11
**Escopo:** `apps/toledo` — o que `qa/passo-a-passo.test.ts` (caminho de entrega por
caminhão) NÃO cobre: retirada na fábrica, gates entre etapas, volta atrás.
**Método:** leitura de código + consulta ao banco de produção (real, via
`SUPABASE_SERVICE_ROLE_KEY`) + `qa/cadencia-retira.test.ts` (10 testes, dados
prefixados `[QA-RETIRA]`, apagados no `afterAll` — confirmado limpo após a
rodada, pedidos 10001–10004 intactos).
**Comando:** `npx vitest run --config vitest.e2e.config.ts qa/cadencia-retira.test.ts`
→ **10/10 passou.**

---

## Veredito

**A cadência NÃO fecha ponta a ponta para quem retira na fábrica.** O caminho
"cliente retira" gravado na venda é ignorado pela logística: o pedido cai na
mesma esteira de um pedido que sai de caminhão e fica preso lá, sem saída
natural. O caminho de **entrega por caminhão** (já coberto pelo
`passo-a-passo.test.ts`) fecha corretamente. O gate de receita (3 dos 4
produtos ativos) segue sem override, como já registrado antes — confirmado
de novo hoje, com dado real do banco.

---

## Achados, do mais grave ao menos

### 1. 🔴 CRÍTICO — pedido "cliente retira" entra sozinho num romaneio de entrega, e não tem como sair dele de forma natural

**Onde:** `src/app/painel/logistica/auto.ts` (`alocarPedidoEmCarga`,
`cidadeDoPedido`, `pedidoTotalmenteFinalizado`) e
`src/app/painel/logistica/dados.ts` (`listarPedidosProntos`).

**Cenário concreto (reproduzido no teste, passos 3 e 4):**
1. Pedido criado com `cliente_retira = true`. Por regra do próprio código
   (`src/app/painel/pedidos/actions.ts:157,325` —
   `if (!payload.cliente_retira && enderecoTemDados(...))`), **nenhum endereço
   é gravado**. `endereco_entrega_id` fica `null`.
2. Mesmo simulando que o PCP fez tudo certo e marcou `retirada_cliente = true`
   antes de finalizar (o campo que `validarProgramacaoPCP` de fato lê), a OP
   finaliza normalmente.
3. Ao entrar em `FINALIZADO`, `moverUmaOP` (`pcp/actions.ts:142`) dispara
   `alocarPedidoEmCarga(pedido_id)`. Essa função:
   - lê a cidade do pedido via `endereco_entrega_id(cidade)` → `null` →
     `chaveCidade(null)` = `"SEM CIDADE"` (confirmado no teste, passo ④);
   - **nunca consulta `cliente_retira` nem `retirada_cliente`** — nem a
     query, nem a lógica;
   - cria (ou reaproveita) um romaneio `[AUTO:SEM CIDADE]`, status
     `MONTANDO`, e insere o pedido nele.
4. O pedido agora está **preso numa carga ativa** — a mesma trava que existe
   para não duplicar carga (`jaEmCargaAtiva`/`pedidosBloqueados`) passa a
   protegê-lo de sair, exatamente como faria com um pedido de entrega de
   verdade. Confirmado no teste (passo ④: `pedido bloqueado numa carga
   ativa: SIM`).
5. Não existe atalho "retirada" na régua do romaneio
   (`src/domain/romaneio.ts`): `MONTANDO → CARREGANDO → EM_ROTA → ENTREGUE`,
   sem pular etapa (confirmado: `podeAvancarRomaneio('MONTANDO','ENTREGUE')`
   = `false`). Para fechar esse pedido, alguém da logística precisa **fingir
   um frete que não existe** — atribuir motorista e veículo, marcar
   "carregando", "em rota" — para um cliente que vai buscar sozinho na
   fábrica. Na prática, ninguém vai fazer isso: o romaneio `[AUTO:SEM CIDADE]`
   fica **MONTANDO para sempre**, um fantasma na fila de logística.

**Por que isso é o achado mais importante da reunião:** o "se não for cliente
retira" da frase do Rodrigo assume que existe uma bifurcação — e ela não
existe no código. O sistema tem os dois campos certos (`cliente_retira` na
venda, `retirada_cliente` no PCP), a UI mostra "CLIENTE RETIRA NA FÁBRICA" em
três telas (`pedido-valores`, `lista`, `detalhe`), mas **nenhum dos dois
campos é consultado no ponto em que o pedido entra na fila de carga**. É
exatamente o padrão de bug que este projeto já teve duas vezes em 08/08
("campo que o código lê e a query não traz") — aqui é pior: o campo nem
chega a ser lido, em lugar nenhum da cadeia carga → romaneio.

**Agravante secundário:** como a chave de agrupamento é só a cidade, **um
pedido de retirada sem cidade cai no MESMO balde `[AUTO:SEM CIDADE]`** que um
pedido de entrega de verdade cujo endereço não tem cidade cadastrada (dado
incompleto, cliente novo). Os dois se misturam no mesmo romaneio fantasma.

---

### 2. 🔴 GRAVE (confirmado hoje, achado pré-existente) — gate de receita sem override trava 3 dos 4 produtos ativos

**Onde:** `src/domain/status.ts:34-36` (`podeEntrarFilaPCP`) +
`src/app/painel/pedidos/shared.ts:793-805` (`gerarOrdensProducao`).

**Dado real, consultado no banco hoje (não suposição):**

| Produto ativo | Tipo | Receita cadastrada? |
|---|---|---|
| Telha Simples | TRAPEZIO_25 | **NÃO** |
| Telha Termo | TRAPEZIO_25 | **NÃO** |
| Telha Semi Termo | SANDUICHE | **NÃO** |
| Telha Termoforro | FORRO | sim |

**Cenário concreto (teste, passo ⑥):** pedido criado com
`status_pagamento = 'PAGO'` e `liberado_em` setado (as duas condições que,
juntas, deveriam liberar a produção) e um item de "Telha Simples". O gate
devolve `ok: false`, motivo `"Produto sem receita cadastrada para a
variante"`, e **`permite_override: false`** — hardcoded em
`podeEntrarFilaPCP` (`src/domain/status.ts:35`), não depende de quem está
chamando.

Isso importa porque `liberarPedido` (`pedidos/actions.ts:680-683`) chama
`gerarOrdensProducao` com `override: true` justamente para representar "o
financeiro autorizou manualmente" — mas o código do gate barra ANTES de
checar `opts.override` quando `permite_override` é `false`
(`shared.ts:802-805`: `if (!gate.permite_override) return {...}`). **Nem o
financeiro forçando a liberação consegue furar esse gate especificamente.**
Confirmado no teste.

**Impacto prático:** para 3 dos 4 produtos que a Toledo vende hoje, um
pedido pago e liberado **não gera OP nenhuma**. O aviso
("⚠️ Produção não iniciou — falta receita/cadastro") só aparece como toast
transitório para quem estiver na tela na hora exata do pagamento/liberação
(`marcarPagamento`, `registrarPagamento`, `liberarPedido` — não há webhook
de pagamento neste app, é sempre ação manual de tela). **Não existe uma
lista/alerta permanente de "pedidos travados sem OP"** para o PCP checar
depois — se a pessoa que liberou não avisar verbalmente, o pedido simplesmente
não aparece no board do PCP e ninguém sabe que ele existe até o cliente
ligar perguntando da entrega.

---

### 3. Observação — os dois campos de retirada nascem dessincronizados (achado 1 explica o dano; isto é a causa estrutural)

**Onde:** migration `001_nucleo.sql:149` (`cliente_retira`) vs.
`022_datas_entrega_e_liberacao.sql:23` (`retirada_cliente`).

Confirmado no teste (passo ①): criar um pedido com `cliente_retira = true`
não grava nada em `retirada_cliente` — o campo fica `false` (default da
coluna). São dois momentos de decisão diferentes por desenho (venda vs.
programação do PCP, conforme o comentário da migration 022), o que é
razoável em si — o problema é que **nenhuma tela pré-preenche
`retirada_cliente` a partir de `cliente_retira`**. Se o PCP não perceber o
badge "Cliente retira" na tela e esquecer de marcar o checkbox de novo
(`pcp/board.tsx:823`), `validarProgramacaoPCP` vai barrar a OP pedindo um
caminhão que não devia existir (confirmado no teste, passo ②) — o que pelo
menos é um bloqueio visível, ao contrário do achado #1.

---

## Tabela de gates — o que barra × o que passa

| Passagem | O que BARRA | Override existe? | Confirmado hoje |
|---|---|---|---|
| Orçamento → Pedido (VENDIDO) | `podeMoverEtapa` exige confirmação; pedido nasce sem `liberado_em` | — | não retestado (coberto por `passo-a-passo.test.ts`) |
| Pedido → fila do PCP (receita) | `podeEntrarFilaPCP`: receita ausente | **NÃO**, nunca | ✅ sim — 3/4 produtos ativos sem receita |
| Pedido → fila do PCP (pagamento) | `status_pagamento ≠ PAGO` | sim, com override registrado | ✅ sim |
| Pedido → fila do PCP (liberação financeira) | `liberado_em == null` | sim, com override registrado | ✅ sim |
| OP PENDENTE → EM_PRODUÇÃO | `validarProgramacaoPCP`: falta data OU (falta caminhão E não é retirada) | não é gate de alçada, é campo obrigatório | ✅ sim |
| OP → pronto para carga | `pedidoProntoParaCarga`: todas as OPs ativas `FINALIZADO` | — | ✅ sim (função correta — não é o problema) |
| **OP finalizada → carga automática** | **nada relacionado a retirada** — só cidade e "já está em carga ativa?" | não se aplica | 🔴 **é o achado #1** |
| Romaneio: avança status | `podeAvancarRomaneio`: só um passo por vez, sem pular | não | ✅ sim |
| Romaneio → ENTREGUE (retirada) | **não existe caminho dedicado** — mesma régua de 4 passos que a entrega de caminhão | não se aplica | 🔴 **é o achado #1** |

---

## Volta atrás — o que as transições permitem desfazer

| Transição reversa | Permitida? | Risco de dado inconsistente |
|---|---|---|
| OP `EM_PRODUCAO → PENDENTE` | **Sim** (erro operacional, de propósito) | Nenhum — baixa de estoque só acontece na entrada em `FINALIZADO`, e nada foi baixado ainda nesse ponto |
| OP `FINALIZADO → qualquer coisa` | **Não**, `TRANSICOES_OP.FINALIZADO = []` | N/A — e é justamente por isso que não há risco de baixar estoque duas vezes pela mesma OP: uma vez em `FINALIZADO`, não tem como voltar e finalizar de novo |
| Romaneio: qualquer passo para trás (`CARREGANDO → MONTANDO` etc.) | **Não**, `podeAvancarRomaneio` só permite `i → i+1` ou `CANCELADO` | N/A |
| Romaneio `ENTREGUE → CANCELADO` | **Não** — `ENTREGUE` é terminal de verdade | N/A |
| Corrida (duplo clique / duas abas) na mesma transição de OP | Bloqueada por guard atômico (`.eq('status', op.status)` em `moverUmaOP`) | Nenhum — segunda chamada casa 0 linhas e aborta |

Conclusão desta seção: as réguas de OP e romaneio são bem desenhadas contra
inconsistência de dado em reversão — o problema real do projeto não está
aqui, está nos dois achados acima (retira e receita).

---

## O que não deu para verificar, e por quê

- **Os cliques em si** (formulário do PCP marcando "retirada pelo cliente",
  botão "enviar para produção" com override) ficam atrás de sessão/login —
  mesma limitação já documentada no `passo-a-passo.test.ts`. Este teste
  espelha exatamente as mesmas leituras/escritas que as server actions fazem,
  mas não testa a tela.
- **Gate orçamento → pedido** (`podeMoverEtapa`, geração do número de
  orçamento) não foi re-testado — já está coberto e passando em
  `passo-a-passo.test.ts`; repetir aqui seria redundante.
- **`enviarParaProducao` com override manual do financeiro/PCP** não foi
  exercitado via server action real (por causa da sessão), mas a lógica do
  gate (`podeEntrarFilaPCP` com `permite_override: false` hardcoded para
  receita) foi verificada diretamente — o resultado é o mesmo
  independentemente de quem chama.
- **Se existe algum fluxo manual paralelo** (fora do código, ex.: alguém do
  financeiro avisando o PCP por WhatsApp sobre pedido travado) que mitigue o
  achado #2 na prática — isso é processo humano, não dá para verificar em
  código/banco.

---

## Arquivos citados

- `src/app/painel/logistica/auto.ts` — `alocarPedidoEmCarga`, `cidadeDoPedido` (não filtra retirada)
- `src/app/painel/logistica/dados.ts` — `listarPedidosProntos` (idem)
- `src/app/painel/pedidos/actions.ts:157,325` — `cliente_retira` decide se grava endereço
- `src/app/painel/pedidos/shared.ts:756-805` — `gerarOrdensProducao`, gate de receita sem override
- `src/domain/status.ts:29-52` — `podeEntrarFilaPCP`
- `src/domain/entrega.ts:87-104` — `ProgramacaoPCP`, `validarProgramacaoPCP`
- `src/domain/carga.ts:41-60` — `pedidoProntoParaCarga`, `chaveCidade`
- `src/domain/romaneio.ts:27-47` — régua de status do romaneio
- `src/app/painel/pcp/board.tsx:823` — checkbox `retirada_cliente` não pré-populado a partir de `cliente_retira`
- `supabase/migrations/001_nucleo.sql:149` e `022_datas_entrega_e_liberacao.sql:23` — origem dos dois campos
- `qa/cadencia-retira.test.ts` — os 10 testes que comprovam tudo acima
