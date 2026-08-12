# Auditoria da amarração da esteira — Toledo OS

**Data:** 2026-08-11/12 · **Modo:** leitura de código, sem alteração de banco ou de arquivo de aplicação · **Ferramentas:** `graphify query/explain` (apps/toledo, 2.7k nós) + leitura direta dos arquivos apontados pelo grafo.

## Veredito em uma linha

**Não está amarrada ponta a ponta**: a régua principal (lead → orçamento → ganho → liberação → PCP → carga automática → romaneio → entregue) é sólida e bem guardada, mas existem **dois caminhos paralelos que pulam regra** — um que marca a venda como GANHA sem forma de pagamento/entrada, e outro que deixa o pedido de retirada sem nenhum jeito oficial de ser encerrado (a esteira de logística simplesmente não tem um trilho para quem não vai de caminhão).

---

## Tabela por passagem

| Passagem | Grava | Lê | Barra | Caminhos paralelos | Veredito |
|---|---|---|---|---|---|
| **Lead → orçamento** | `sincronizarOrcamentoDoNegocio` (`src/app/painel/crm/sincronizar-orcamento.ts:86-195`), disparada por `adicionarProdutoNegocio`/`editarProdutoNegocio`/`removerProdutoNegocio`/`definirTabelaPrecoNegocio` | `crm/[id]/page.tsx` (bloco do orçamento embutido), `orcamento/[id]/page.tsx`, `pedidos/lista.tsx` (origem CRM) | Best-effort — produto do funil sempre salva; se o espelho falhar, só fica um log + auditoria (`sincronizar-orcamento.ts:322-347`, caso documentado do negócio `c6a70e0e` com R$5.129,20 sem número) | **Sim** — `criarPedidoManual` também pode criar o primeiro documento do negócio, e sem lock nenhum (achado 3) | ⚠️ Parcial — a passagem em si funciona, mas o `INSERT` + `UPDATE pedido_id` não é atômico (achado 3) |
| **Orçamento → ganho (VENDIDO)** | `moverEtapa` (`crm/actions.ts:176-279`), chama `validarFechamento` | `crm/[id]/page.tsx:229,332-378`, `crm/board.tsx` | `podeMoverEtapa` (`domain/crm.ts:106-114`) + exige `neg.pedido_id` truthy + `validarFechamento` (forma de pagamento obrigatória, entrada ≤ total) | **Sim, e é o achado grave** — `criarPedidoManual` (`pedidos/actions.ts:213-216`) marca `etapa:'VENDIDO'` direto, sem chamar `validarFechamento` nem `podeMoverEtapa` | ❌ **Não amarrado** — achado 1 |
| **Ganho → pedido liberado** | `liberarPedido` (`pedidos/actions.ts:625-732`) | `crm/[id]/page.tsx` (selo/situação de liberação), `pedidos/lista.tsx`, `pcp/page.tsx` | Exige `papel==='financeiro'` OU `podeAprovarFechamento` (admin/flag `aprova_desconto`) — **vendedora pura não passa**; `bloqueiaLiberacao` trava se desconto está PENDENTE; claim atômico `is('liberado_em', null)` | Quitação automática (`registrarPagamento`/`marcarPagamento`) também libera e chama `gerarOrdensProducao`, mas seta `liberado_por` corretamente (`shared.ts:823-829`) — é o mesmo gate, comportamento intencional e documentado | ✅ Amarrado — verifiquei que vendedora não liberta nem aprova o próprio desconto sem a flag/papel |
| **Pedido liberado → fila do PCP** | `gerarOrdensProducao` (`pedidos/shared.ts:756-953`), único ponto de escrita, chamado por 4 origens (`liberarPedido`, `marcarPagamento`, `registrarPagamento`, `enviarParaProducao`) | `pcp/page.tsx`, `pcp/board.tsx` | `podeEntrarFilaPCP` (receita cadastrada, PAGO, liberado) + claim atômico `is('producao_gerada_em', null)` + rollback em erro | Não — as 4 origens convergem na mesma função, sem regra duplicada | ✅ Amarrado — corroborado por `qa/cadencia-retira.test.ts` itens 4-5 |
| **OP finalizada → carga** | `moverUmaOP` (`pcp/actions.ts:57-145`) dispara `alocarPedidoEmCarga` (`logistica/auto.ts:36-97`) ao chegar em FINALIZADO | `pcp/board.tsx`; `logistica/romaneios/nova` via `listarPedidosProntos` | `pedidoProntoParaCarga` (regra única, `domain/carga.ts:57-60`, comprovadamente unificada entre os dois lugares) — MAS `ehRetirada` só é checado no caminho **automático** | **Sim, e é o achado mais grave** — o caminho MANUAL (`listarPedidosProntos` → `montar-romaneio.tsx` → `criarRomaneio`/`adicionarPedidoRomaneio`) nunca lê `cliente_retira`/`retirada_cliente` | ❌ **Não amarrado** — achado 1 |
| **Carga → romaneio → entregue** | `moverStatusRomaneio` (`romaneio-actions.ts:107-154`), guard atômico `eq('status', rom.status)` | `romaneios/[id]/page.tsx` | `podeAvancarRomaneio` (`domain/romaneio.ts:35-41`) — só um passo por vez, ENTREGUE é terminal, nem CANCELADO desfaz entrega | Não — único gravador de status de romaneio | ✅ Amarrado — confirmado por leitura e por `qa/cadencia-retira.test.ts` item 6 (transições) |
| **Desvio da retirada** | Sai da esteira em `auto.ts:67` (`if (ehRetirada(ped)) return`) | — | — | O pedido nunca é adicionado a nenhum romaneio pelo caminho automático; **não existe caminho de encerramento dedicado** | ❌ **Não amarrado** — achado 1 (mesma raiz da linha "OP finalizada → carga") |

---

## Achados (do mais grave ao menos)

### 1 — Pedido de retirada não tem como ser encerrado, e o caminho manual de logística ainda deixa "fingir um frete" possível

**Arquivos:**
- `src/app/painel/logistica/dados.ts:18-64` (`listarPedidosProntos`) — não seleciona nem filtra `cliente_retira`/`retirada_cliente`
- `src/app/painel/logistica/tipos.ts:70` (`PedidoProntoOpcao`) — sem campo de retirada
- `src/app/painel/logistica/romaneios/montar-romaneio.tsx:190-229` — o card do pedido na tela de montar romaneio não mostra nenhuma marca de retirada
- `src/app/painel/logistica/romaneio-actions.ts:77-89` (`adicionarPedidoRomaneio`) — não chama `ehRetirada`
- `src/app/painel/logistica/auto.ts:36-97` — único lugar do código que checa `ehRetirada`, e só no caminho **automático**

**Cenário concreto:** Pedido nasce com `cliente_retira=true`. PCP finaliza a(s) OP(s). `alocarPedidoEmCarga` corretamente NÃO monta carga automática (correção de 11/08/2026, bem documentada em `auto.ts:41-67`). Mas o pedido segue aparecendo em `/painel/logistica/romaneios/nova` na lista "Pedidos prontos para carga" — igual a qualquer pedido de entrega, sem nenhum aviso visual. Duas consequências possíveis:
- **Ninguém percebe**: o pedido fica pronto-para-carga indefinidamente. Não existe `retirado_em`, não existe ação "confirmar retirada" em lugar nenhum do código (busquei `retirado_em`, `marcarRetirada`, `confirmarRetirada`, `RETIRADO` — zero ocorrências). O pedido nunca aparece como "entregue" em relatório nenhum.
- **Alguém "resolve" manualmente**: a logística marca o pedido de retirada num romaneio de caminhão de verdade (o sistema aceita — `adicionarPedidoRomaneio` não bloqueia) e avança até ENTREGUE, disparando a notificação de entrega ao cliente e o D+7 — para um pedido que, se `retirada_cliente` estiver certo, ninguém vai entregar de caminhão.

Este é exatamente o padrão que o comentário em `logistica/auto.ts:41-48` descreve como o bug ANTIGO ("a menos que alguém fingisse um frete que não existe") — a correção de 11/08 fechou a porta automática, mas deixou a porta manual aberta com a mesma trapaça ainda disponível, e sem nem mostrar o alerta para quem vai cometê-la.

**Corroboração independente:** `qa/cadencia-retira.test.ts:230-243` (item 5, escrito na mesma data da auditoria) chega à mesma conclusão pelo lado do domínio puro: *"o romaneio [AUTO:SEM CIDADE] deste pedido fica MONTANDO para sempre (...) OU alguém finge um frete que não existe só para tirar o pedido da fila"*. O teste prova que não existe atalho na régua do romaneio; esta auditoria mostra **onde** e **como** esse "fingir" ainda é executável na tela — o teste não cobre `listarPedidosProntos`/`montar-romaneio.tsx`/`adicionarPedidoRomaneio`.

**O que falta**, objetivamente: (a) `PedidoProntoOpcao` e `listarPedidosProntos` deveriam excluir (ou marcar visivelmente) pedidos com `ehRetirada(pedido)===true`; (b) precisa existir uma ação dedicada de "cliente retirou" que grave um evento de status e feche o pedido sem passar pela régua de romaneio.

---

### 2 — Existe caminho que marca VENDIDO sem forma de pagamento nem entrada

**Arquivos:**
- `src/app/painel/pedidos/actions.ts:213-216` — dentro de `criarPedidoManual`, quando `payload.negocio_id` está presente:
  ```ts
  await db().from('toledo_negocios')
    .update({ pedido_id: ins.id, etapa: 'VENDIDO', ganho_em: new Date().toISOString(), perdido_em: null, ... })
    .eq('id', payload.negocio_id)
  ```
  Sem tocar `fechamento_forma_pagamento` nem `entrada_valor`, e sem chamar `validarFechamento` ou `podeMoverEtapa`.
- `src/app/painel/pedidos/actions.ts:206-212` — o único guard existente bloqueia a chamada apenas quando o negócio **já tem** `pedido_id` (evita um segundo documento); não protege o caso em que o negócio ainda não tem orçamento.
- `src/app/painel/crm/[id]/page.tsx:363-376` — link ao vivo para `/painel/orcamentos/novo?negocio=${neg.id}` (aparece quando `vendido && !temPedido`; a rota em si é acessível diretamente por URL, sem depender do link aparecer).
- `src/app/painel/pedidos/shared.ts:62-68` (`guardCriarOrcamento`) — permite papel `vendedor`, não só pcp/financeiro.
- Confirmei por grep que **o formulário manual não tem nenhum campo de forma de pagamento ou entrada** (`grep forma_pagamento|entrada_valor` em `tipos.ts` e `novo/form-pedido.tsx` não retorna nada) — a informação não tem como ser capturada mesmo que alguém quisesse.

**Comparar com o caminho "oficial":** `moverEtapa` (`crm/actions.ts:218-249`) exige `neg.pedido_id` truthy e chama `validarFechamento` (`domain/fechamento-venda.ts:43-61`), que barra forma de pagamento vazia e entrada maior que o total. Esse é o caminho descrito no comentário do próprio arquivo como a regra vigente desde 11/08/2026.

**Cenário concreto:** Um vendedor (ou pcp/financeiro) acessa `/painel/orcamentos/novo?negocio=<id de um negócio sem produto anexado ainda>`, preenche o formulário manual de pedido e confirma. `criarPedidoManual` cria o pedido **e** marca o negócio como GANHO na mesma chamada — sem forma de pagamento, sem entrada, sem passar pelas etapas do funil (`podeMoverEtapa` nunca é chamado). O card no CRM aparece "Ganho", mas o bloco que mostra "forma de pagamento · entrada de R$ X" (`crm/[id]/page.tsx:347-354`) simplesmente não renderiza nada — sem erro, sem aviso. Quando o financeiro for liberar (`liberarPedido`), ele não tem como saber como o cliente combinou de pagar, porque essa informação nunca existiu.

Note bem: `liberarPedido` continua corretamente vetando vendedora pura (achado verificado, ver tabela) — o problema não é liberação sem controle, é o **registro do fechamento** sendo pulável por um caminho antigo que a mudança de 11/08 não fechou.

---

### 3 — Condição de corrida em `sincronizarOrcamentoDoNegocio` pode duplicar o orçamento e órfão um pedido

**Arquivo:** `src/app/painel/crm/sincronizar-orcamento.ts:172-195`

```ts
let pedidoId = neg.pedido_id as string | null
if (pedidoId) { ... } else {
  const { data: novo } = await db().from('toledo_pedidos').insert({...}).select('id').maybeSingle()
  pedidoId = novo.id
  await db().from('toledo_negocios').update({ pedido_id: pedidoId }).eq('id', negocioId)
}
```

Não há claim atômico (`is('pedido_id', null)`) — padrão que o MESMO arquivo/código-base usa em outros lugares sensíveis (`liberado_em` em `pedidos/actions.ts:667-672`, `producao_gerada_em` em `shared.ts:809-815`).

**Cenário concreto:** a vendedora anexa dois produtos quase ao mesmo tempo (duplo clique, ou duas abas abertas no mesmo negócio) — duas chamadas de `adicionarProdutoNegocio`/`editarProdutoNegocio` disparam `sincronizarOrcamentoDoNegocio` em paralelo. As duas leem `neg.pedido_id = null` antes de qualquer escrita. As duas criam um `toledo_pedidos` novo. As duas fazem `update` no `negocio.pedido_id`; a segunda sobrescreve a primeira. Resultado: **dois pedidos no banco para o mesmo negócio**, e `toledo_negocios.pedido_id` só aponta para um — o outro fica órfão, sem negócio associado, invisível no funil, mas presente em `/painel/pedidos` como origem CRM.

Responde diretamente a "podem `toledo_negocios.pedido_id` e `toledo_pedidos` ficar apontando para documentos diferentes?" — sim, neste cenário específico, embora exija uma corrida de escrita quase simultânea para se manifestar (janela estreita, mas real — o próprio catch-block deste arquivo, linhas 322-347, documenta um caso irmão de inconsistência de dados que já aconteceu de fato, o negócio `c6a70e0e`).

---

### 4 — `criarPedidoManual` não verifica dono do negócio (carteira)

**Arquivo:** `src/app/painel/pedidos/actions.ts:97-285` — nenhuma chamada a algo equivalente a `ehDono` (que `crm/actions.ts:54-56` define e usa em `moverEtapa`, `adicionarAtividade`, tarefas etc.)

**Cenário concreto:** um vendedor B que descobre o `negocio_id` de um lead da vendedora A (ex.: pela URL) pode acessar `/painel/orcamentos/novo?negocio=<id-do-lead-de-A>` e confirmar a venda. O pedido nasce com `vendedor_id: perfil.user_id` — ou seja, atribuído a B —, e o negócio de A é marcado GANHO sem o conhecimento dela. Severidade menor que os achados 1-3 porque exige conhecer o UUID (não é hiperlinkado a partir da carteira de outra pessoa em telas normais), mas o código não impede.

---

## O que verifiquei e está sólido (não é achado, é confirmação)

- **Vendedora não libera o próprio pedido nem aprova o próprio desconto por conta própria**: `liberarPedido` exige `papel==='financeiro'` OU `podeAprovarFechamento` (`domain/aprovacao-desconto.ts:48-49`: `papel==='admin'` OU flag `aprova_desconto` no perfil). Papel puro `vendedor` sem essa flag não passa em nenhum dos dois. (Não pude verificar se, em produção, algum perfil de vendedora tem a flag `aprova_desconto=true` marcada por engano — isso é dado, não código.)
- **Estoque não é baixado duas vezes**: `FINALIZADO` é terminal em `TRANSICOES_OP` (`domain/status.ts:8-12`, sem saída), o guard `.eq('status', op.status)` em `moverUmaOP` (`pcp/actions.ts:99-104`) impede corrida de duplo-clique, e `aplicarConsumoTeorico` ainda tem um segundo cinto: idempotência por `ref='OP:<id>'` (`estoque/actions.ts:123-135`). Confirmado também por `qa/cadencia-retira.test.ts:307-322`.
- **Número de orçamento/pedido não é reaproveitado**: sequência dedicada com `unique` (`toledo_pedido_numero_seq`, `supabase/migrations/001_nucleo.sql:142-146`); na importação com número do ERP, colisão de unicidade cai automaticamente para a sequência (`shared.ts:648-653`).
- **Não existe caminho que marca VENDIDO sem orçamento**: tanto `moverEtapa` quanto `criarPedidoManual` exigem que o pedido exista (o achado 2 é sobre a FORMA DE PAGAMENTO ser pulável, não sobre pular o documento).
- **OP não nasce sem pedido liberado por engano silencioso**: quando o PCP força override sobre o gate de liberação, `gerarOrdensProducao` seta `liberado_em`/`liberado_por` explicitamente (`shared.ts:823-829`) — o comentário no código mostra que isso já foi bug e foi corrigido.
- **Romaneio não pula etapa nem desfaz entrega**: `podeAvancarRomaneio` só permite um passo por vez, ENTREGUE é terminal até para CANCELADO.
- **Gate de receita/pagamento no PCP não tem furo por override**: `podeEntrarFilaPCP` bloqueia sem receita, sem exceção nenhuma (nem override) — só o pagamento admite override, e sempre com motivo registrado.

---

## O que não consegui verificar só lendo código

1. **Dados reais de produção**: se algum perfil de vendedora tem `aprova_desconto=true` hoje (achado sobre auto-aprovação só vira risco real com esse dado). Precisaria de `select papel, aprova_desconto from toledo_profiles`.
2. **Pedidos de retirada hoje presos** (achado 1): quantos pedidos com `cliente_retira` ou `retirada_cliente` = true têm todas as OPs FINALIZADO e não estão em nenhum romaneio — um `SELECT` cruzando `toledo_pedidos`, `toledo_ordens_producao` e `toledo_romaneio_pedidos` responderia isso em minutos.
3. **Pedidos órfãos** (achado 3): buscar em `toledo_pedidos` registros com `origem='CRM'` cujo `id` não aparece em nenhum `toledo_negocios.pedido_id` — provaria (ou descartaria) se a corrida já se manifestou.
4. **Uso real do link do achado 2**: não tenho como saber, só lendo código, com que frequência `/painel/orcamentos/novo?negocio=` é usado no fluxo real de vendas vs. o `ModalGanho` do board — logs de acesso ou `toledo_auditoria` (`acao='pedido.criar'` com `negocio_id` presente e `fechamento_forma_pagamento` nulo no negócio) mostrariam isso.
5. **Políticas RLS no Supabase**: todo o código lido usa `db()` com service-role (documentado no próprio código como bypass deliberado, com os guards de aplicação como única proteção) — não inspecionei as policies do banco diretamente; se alguma rota bate direto no PostgREST sem passar pelas actions, os guards de aplicação não protegem.
6. **`qa/esteira-completa.test.ts`**: outro agente está escrevendo esse arquivo em paralelo a esta auditoria; não tenho visibilidade se ele já cobre (ou vai cobrir) os achados 1-4 daqui — não coordenei com ele, apenas evitei mexer no arquivo.

---

## Referência rápida — grafo consultado

`graphify explain` usado antes da leitura bruta para: `sincronizarOrcamentoDoNegocio`, `moverEtapa` (ambíguo — dois nós, `crm/actions.ts` e `etapas-funil.ts`), `validarFechamento`, `liberarPedido`, `podeAprovarFechamento`, `podeEntrarFilaPCP`, `pedidoProntoParaCarga`, `alocarPedidoEmCarga`, `ehRetirada`. `graphify query` para a visão geral da esteira completa (841 nós, truncado a 69 pelo orçamento de tokens padrão — usei os `explain` pontuais para o resto).
