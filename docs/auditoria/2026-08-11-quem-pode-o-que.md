# Auditoria — Quem pode o quê na esteira do Toledo OS

**Data:** 2026-08-12 · **Escopo:** `apps/toledo`, leitura de código apenas (sem acesso ao banco, sem escrita).
**Nota:** durante esta auditoria, outro agente corrigiu ao vivo o achado mais grave que eu tinha acabado de encontrar
(ver Achado 2). O código abaixo reflete o estado **após** essa correção — os trechos citados foram relidos na hora.

---

## Veredito em uma linha

O modelo de permissão é bem desenhado nos pontos que foram pensados (carteira, impressos, ranking) mas tem uma
**porta lateral que hoje deixa o PCP liberar produção sozinho, pulando o financeiro e a aprovação de desconto** —
o exato cenário que o próprio código diz que não pode acontecer.

---

## Matriz papel × ação

| Papel | Mover etapa (funil) | Editar preço | Liberar p/ produção | Aprovar desconto | Ver custo/margem | Ver carteira alheia | Mover produção (PCP) | Fechar romaneio |
|---|---|---|---|---|---|---|---|---|
| **admin** | sim | sim | sim | sim | sim | sim | sim | sim |
| **vendedor** | sim (só a própria) | não | não¹ | não¹ | não | não | não | não |
| **pcp** | sim (fora da carteira, é gestão) | sim | **sim, via override** ⚠️ (Achado 1) | não² | sim | sim (gestão) | sim | sim |
| **financeiro** | sim (idem) | sim | sim | sim (com flag) | não³ | sim (gestão) | não | não |
| **producao** | não | não | não | não | não | não (só produção, sem valor) | sim | não |
| **logistica** | não | não | não | não | não | não | não | sim |
| **motorista** | não | não | não | não | não | não (só a própria carga) | não | não (só imprime a própria) |

¹ Só se tiver a flag `libera_producao` (liberar) ou `aprova_desconto` (aprovar desconto) marcada no perfil — hoje
nenhuma vendedora tem, mas nada no código impede que um dia tenha (ver Achado 3).
² A flag `aprova_desconto` também vale para PCP/financeiro, não é exclusiva de ninguém.
³ Financeiro não tem tela de Cadastros (`guardCadastros` exige papel `pcp`), então não vê `cadastros/margens`/`insumos` — só vê DRE/fluxo de caixa (dinheiro, não margem de produto).

---

## Achados, do mais grave ao menos grave

### 🔴 Achado 1 — PCP libera produção sozinho, pulando financeiro E aprovação de desconto (o mais grave, ainda ativo)

**Cenário concreto:** um pedido está com `desconto_aprovacao = 'PENDENTE'` (a vendedora deu desconto acima da
alçada, ainda não aprovado) e `status_pagamento ≠ 'PAGO'` (cliente não pagou). O PCP — que o próprio sistema diz
explicitamente que **não pode liberar** ("PCP NÃO libera: seria o mesmo setor conferindo o próprio gate",
`src/app/painel/financeiro/page.tsx:304-305`) — abre `/painel/pedidos/[id]` e vê o card "Produção" com o botão
vermelho **"Liberar para produção sem pagamento"**.

Esse botão é renderizado sempre que `podeProduzir` (admin/pcp/financeiro) é verdadeiro e o pedido não está pago —
`src/app/painel/pedidos/[id]/detalhe.tsx:691-707`. Ao clicar, ele chama `enviarParaProducao`
(`src/app/painel/pedidos/actions.ts:469-495`), guardado só por `exigirPapel('pcp', 'financeiro')` — **sem**
`podeLiberarProducao`, sem checar `libera_producao`, sem checar `desconto_aprovacao`.

`enviarParaProducao` chama `gerarOrdensProducao` (`src/app/painel/pedidos/shared.ts:756-844`), que:

1. Roda o gate `podeEntrarFilaPCP` (`src/domain/status.ts:29-52`) — se `status_pagamento ≠ PAGO` ou `liberado_em`
   nulo, devolve `permite_override: true`.
2. Se `override=1` e um `motivo` (texto livre) vieram no form, o código **passa direto** — sem `return` —
   para a criação das ordens de produção.
3. Em `shared.ts:823-829`, como `liberado_em` está nulo, o código **seta `liberado_em` e `liberado_por` sozinho**,
   atribuindo a liberação ao usuário que clicou (o PCP).

Em nenhum ponto desse caminho aparece `bloqueiaLiberacao(pedido.desconto_aprovacao)` — o check que
`liberarPedido` faz explicitamente antes de liberar (`src/app/painel/pedidos/actions.ts:659-665`). Ou seja: o
desconto pode estar **PENDENTE de aprovação** e o pedido vai para a fábrica assim mesmo, com o registro dizendo
que foi "liberado" por alguém do PCP.

**Por que isto é grave:** anula, na prática, todo o desenho de separação de poderes que existe hoje —
`podeLiberarProducao` (admin/financeiro/`libera_producao`), a trava de desconto pendente, e o texto explícito
"PCP NÃO libera". Um PCP mal-intencionado (ou só apressado, com uma peça faltando e o cliente cobrando) tem um
botão, visível na tela normal de trabalho dele, que faz exatamente o que o sistema foi desenhado para impedir.
Isto não exige nenhuma manipulação de URL nem de DevTools — é um botão renderizado, com form comum.

**Isto é achado?** Sim, e é o principal da auditoria. Não é uma falha do trabalho de hoje (a rota
`enviarParaProducao`/`gerarOrdensProducao` é anterior, do PLANO 3.2/3.4) — mas o endurecimento de hoje em
`liberarPedido` (Achado 2) ficou incompleto porque não fechou esta porta lateral que produz o mesmo efeito.

**Recomendação:** `gerarOrdensProducao`, ao usar o override para pular pagamento/liberação, deveria exigir
`podeLiberarProducao(perfil)` (não só papel `pcp`/`financeiro`) e checar `bloqueiaLiberacao(pedido.desconto_aprovacao)`
antes de setar `liberado_em` sozinho.

---

### 🟠 Achado 2 — a flag `aprova_desconto` dando poder de liberar produção: JÁ FOI CORRIGIDO ao vivo, durante esta auditoria

Este era o achado que eu estava investigando quando a mudança apareceu. Registro para o histórico:

- **Estado ANTES** (o que eu li primeiro): `liberarPedido` aceitava `eu.papel === 'financeiro' || podeAprovarFechamento(eu)`,
  e `podeAprovarFechamento` era só um alias de `podeAprovarDesconto` (admin OU `aprova_desconto`). Isso significava
  que marcar alguém com `aprova_desconto` (pensado para aprovar desconto acima da alçada) dava, de carona, o poder
  de liberar QUALQUER pedido para produção — inclusive um vendedor com a flag liberando o próprio pedido.
- **Estado DEPOIS** (o que está no código agora): migration `supabase/migrations/053_permissao_de_liberar_producao.sql`
  criou uma coluna própria `toledo_profiles.libera_producao`, separada de `aprova_desconto`. `fechamento-venda.ts:77-82`
  agora expõe `podeLiberarProducao(quem)` = `papel === 'admin' || papel === 'financeiro' || Boolean(libera_producao)`,
  e `pedidos/actions.ts:643` usa essa função. O comentário da própria migration nomeia o problema exatamente como eu
  ia reportar: *"Juntar as duas numa flag significava que marcar alguém para aprovar desconto lhe daria, de carona
  e sem ninguém decidir isso, o poder de mandar a fábrica produzir antes de o pagamento cair."*

A migration também afirma: *"Hoje ninguém tem a flag marcada, então o estrago era zero"* — eu não posso confirmar
isso pelo código (não tenho acesso ao banco), mas é a alegação de quem escreveu a correção.

**Isto ainda é achado?** Não mais, como bug — foi corrigido. Fica registrado porque (a) documenta que o problema
era real, e (b) o Achado 1 mostra que a separação das duas flags não fechou o buraco todo: o mesmo efeito
("liberar sem ser financeiro, sem checar desconto") ainda é alcançável por outro caminho.

---

### 🟡 Achado 3 — `libera_producao` não exclui `vendedor`, e não há checagem de dono

`podeLiberarProducao` (`src/domain/fechamento-venda.ts:77-82`) aceita **qualquer papel** com a flag marcada —
inclusive `vendedor`. O teste `src/domain/fechamento-venda.test.ts` tem um `it('vendedora não libera a própria
venda para produção', …)` que só cobre `{ papel: 'vendedor' }` e `{ papel: 'vendedor', libera_producao: false }` —
**não existe teste para `{ papel: 'vendedor', libera_producao: true }`**, e rodando a função manualmente esse caso
devolve `true`. O nome do teste promete uma garantia que o código não têm.

Além disso, nem `liberarPedido` nem `decidirDescontoPedido` checam se quem está liberando/aprovando é dono do
pedido (`podeVerDocumento`/`ehDono`) — o que é correto por desenho (liberar e aprovar desconto são,
propositalmente, ações de gestão que atravessam carteiras), **mas** significa que se um dia alguém marcar
`libera_producao=true` numa vendedora (por exemplo, para ela liberar quando o Kaique estiver fora), essa pessoa
passaria a poder **liberar o próprio pedido** — o cenário #1 que a auditoria pediu para verificar — sem nenhuma
trava de código o impedindo. Hoje isso não acontece porque (segundo a migration) ninguém tem a flag; é uma decisão
de política, não uma garantia de código.

**Isto é achado?** Sim, secundário — recomendo excluir `papel === 'vendedor'` explicitamente em
`podeLiberarProducao`, do mesmo jeito que o comentário do financeiro exclui PCP por escrito (mas o PCP também não
está excluído no código — só na UI, ver Achado 1).

---

### 🟡 Achado 4 — as duas flags de permissão só existem via SQL direto, sem UI nenhuma

Procurei em todo `src/app/painel/equipe/` (a tela "Equipe & Permissões", único lugar administrativo de gente) por
`aprova_desconto` e `libera_producao` — zero referências. `equipe/actions.ts` só edita nome, e-mail, senha, papel,
ativo/inativo e telas (via `equipe/[id]/page.tsx` + `equipe/cargos/`). **Não existe checkbox, formulário ou ação
para marcar essas duas flags.**

Isso significa: hoje, a única forma de dar a alguém o poder de aprovar desconto ou liberar produção é entrar
direto no Supabase (SQL Editor ou `UPDATE toledo_profiles SET aprova_desconto = true ...`). Não é um bug de
segurança (é fail-closed — sem UI, ninguém consegue se auto-conceder nada por acidente), mas é uma lacuna
operacional: o Kaique não tem como, pelo próprio painel, conferir ou mudar quem tem essas flags.

**Como verificar quem tem cada flag hoje** (não consigo consultar o banco; rode isto no Supabase SQL Editor ou
`supabase db` do projeto):

```sql
select user_id, nome, papel, aprova_desconto, libera_producao
from toledo_profiles
where aprova_desconto is true or libera_producao is true;
```

Se vier vazio, ninguém tem nenhuma das duas hoje (bate com a alegação da migration 053).

---

### 🟢 Achado 5 (informativo, não é bug) — RLS ligado sem policies: a aplicação é o único perímetro

`src/lib/supabase/server.ts:40-42` documenta: *"Todas as tabelas toledo_* têm RLS ligado sem policies:
anon/authenticated não leem nada."* Todo acesso passa pelo client de **service role**
(`supabaseService()`), que ignora RLS. Isso quer dizer que **não existe uma segunda camada de defesa no banco** —
cada guard (`exigirPapel`, `exigirTelaDaRota`, `podeVerDocumento`, `ehDono`) É o perímetro inteiro. Uma rota ou
server action que esqueça de chamar o guard certo fica 100% aberta, sem uma política de RLS para segurar a queda.
Isto é uma decisão de arquitetura válida para um sistema de 7 pessoas (simplicidade > defesa em profundidade), mas
vale registrar como calibração: o Achado 1 fez tanto estrago justamente porque não há rede de segurança embaixo.

---

### 🟢 Achado 6 (baixa severidade, defesa em profundidade) — `criarPedidoManual` não confere dono do `negocio_id`

`src/app/painel/pedidos/actions.ts:97-190`: quando uma vendedora cria um orçamento a partir de um negócio
(`payload.negocio_id`), o código busca o negócio só por `id` (linha 112-116) e, mais abaixo, atualiza esse negócio
(`etapa: 'VENDIDO'`, `ganho_em`, `pedido_id`) **sem checar `neg.vendedor_id === perfil.user_id`** — ao contrário de
`moverEtapa` no CRM, que tem `ehDono()` explícito (`src/app/painel/crm/actions.ts:54-56, 187`).

Na prática isto é pouco explorável hoje: `toledo_negocios.id` é `uuid default gen_random_uuid()`
(`supabase/migrations/005_crm.sql:10`), não um número sequencial — não dá para "trocar o número na URL" e
adivinhar. E toda tela que lista negócios (`/painel/crm`, `/painel/crm/tarefas`, `/painel/crm/[id]`) já filtra por
`vendedor_id = escopo` antes de mostrar qualquer id para a vendedora — não encontrei nenhuma tela que vaze o UUID
de um negócio de outra vendedora. Mas se um UUID vazar por outro canal (link colado no WhatsApp, por exemplo), a
vendedora que o recebe poderia anexar um orçamento próprio a esse negócio e virar VENDIDO em nome de outra pessoa.
Vale corrigir por robustez, não por urgência.

---

## Respostas diretas às perguntas do pedido

**1. Uma vendedora consegue liberar o próprio pedido para produção?**
Não, hoje não — nem via UI nem via server action, porque `podeLiberarProducao` exige papel `admin`/`financeiro`
ou a flag `libera_producao` (que nenhuma vendedora tem, ver Achado 4). Mas ver Achado 3: nada no código impede
isso se um dia a flag for marcada numa vendedora — é proteção por ausência de configuração, não por regra.

**Uma vendedora consegue aprovar o próprio desconto?**
Tecnicamente sim, **por desenho** — e é intencional: `decidirAprovacao(estouros, podeAprovar)`
(`src/domain/aprovacao-desconto.ts:56-69`) já aprova automaticamente, no momento de SALVAR o orçamento, se quem
está salvando tem `aprova_desconto=true`. O comentário do código é explícito: *"Quem PODE aprovar não gera
pendência: o desconto dele já nasce aprovado."* Isso só afeta quem JÁ tem a flag — hoje, ninguém que seja
vendedora (ver Achado 4 para confirmar).

**Quem tem `aprova_desconto` marcado hoje?**
Não posso consultar o banco. Rode a query do Achado 4. Pela leitura de código (comentário da migration 053), a
expectativa é "ninguém" — mas isso é uma alegação de quem escreveu a migration, não algo que eu verifiquei.

**A flag `aprova_desconto` dava poder de liberar produção — isso é achado?**
Era, e já foi corrigido por outro agente durante esta auditoria (Achado 2). O que sobrou de achado é o Achado 1
(outro caminho chega no mesmo lugar) e o Achado 3 (a nova flag, `libera_producao`, tem o mesmo tipo de brecha
estrutural — só que hoje inofensiva por falta de configuração).

**2. Carteira — uma vendedora vê negócio/orçamento/pedido/romaneio de outra?**
Não, em nenhum dos pontos que testei: lista (`pedidos/lista.tsx:127-128` filtra `.eq('vendedor_id', escopo)` no
banco), detalhe (`pedidos/[id]/detalhe.tsx:130` e `crm/[id]/page.tsx:123`, ambos `notFound()` se
`vendedor_id !== escopo`), e os quatro impressos (`/orcamento/[id]`, `/pdf-producao/[id]`, `/pedido-valores/[id]`,
`/romaneio-entrega/[id]` — todos usam `podeVerDocumento`/`escopoVendedor`, ver Achado abaixo sobre impressos).
Escrita: `ehDono()` em `crm/actions.ts` cobre `moverEtapa`, `adicionarAtividade`, `editarTarefa`, `reagendarTarefa`.
A única exceção que achei é o Achado 6 (baixa severidade).

**O filtro de tela vence o perfil em algum ponto?**
Não encontrei nenhum. O padrão em `dashboards/comercial/page.tsx:92-107` é exemplar: `escopoCarteira(perfil)`
decide o filtro no SERVIDOR e **ignora** o `?vendedoras=` da URL quando quem pede é vendedora — o parâmetro só é
lido quando `vePessoas` (admin/pcp) já é verdadeiro.

**3. Escalada por papel — `producao`/`logistica`/`motorista` alcançam algo do comercial?**
Não. Conferi `pdf-producao/[id]/page.tsx` (zero campo de dinheiro selecionado nas queries, por design — comentário
explícito na linha 8), `romaneio-entrega/[id]/page.tsx` (idem, linha 6), `/painel/pcp` (só conta/m², sem valor),
`/painel/logistica/romaneios` (só contagem de cargas). Motorista só vê a própria carga
(`romaneio-entrega/[id]/page.tsx:131`, compara `motorista_id` com a sessão).

**Algum papel move etapa, edita preço ou libera sem ser dono nem gestão?**
Sim — **PCP**, via Achado 1. Fora isso, não: mover etapa exige `vendedor`/`pcp`/`financeiro` (mais o dono, se
vendedor); editar preço exige `pcp`/`financeiro`.

**Telas de custo/margem fechadas para quem não é gestão?**
Por padrão sim: `guardCadastros()` (`cadastros/shared.ts:10-16`) exige tela `/painel/cadastros`, cujo piso de
papel é `pcp` (admin sempre passa). Isso cobre `cadastros/insumos`, `cadastros/margens`, `cadastros/precos`.
Ressalva: como o sistema tem concessão de tela por pessoa/cargo (`exigirTelaDaRota`), um admin **pode** conceder
essa tela a alguém fora de gestão — é o comportamento pretendido do sistema de permissão granular, não uma falha.

**4. Impressos e rotas públicas.**
Nenhuma das quatro rotas fora de `/painel` é pública. Todas chamam `exigirPapel(...)` logo no topo e redirecionam
para `/sem-acesso` via `AcessoNegado`; todas as que têm dado sensível (orçamento com preço, pedido-valores)
também checam `podeVerDocumento`/`escopoVendedor` e usam `notFound()` em vez de "sem acesso" para não confirmar
que o documento existe. O `middleware.ts` reforça isso: `HEADER_ROTA`/`HEADER_METODO` são **sobrescritos** pelo
middleware a partir do path/método reais da requisição (`middleware.ts:34-36`), então não dá para forjar esses
headers do lado do cliente para driblar `exigirTelaDaRota`.

---

## O que não deu para verificar só lendo código

- **Quem tem `aprova_desconto`/`libera_producao` marcado hoje** — precisa da query SQL do Achado 4 rodada contra
  o banco real.
- **Se o Achado 1 já foi explorado na prática** — só a tabela `toledo_auditoria` (ação `pedido.liberar` com
  `liberado_por` de um usuário papel `pcp`) ou `toledo_eventos_status` (`override_validacao = true` em
  `pedido_liberacao`) responderiam isso.
- **Cargos customizados existentes** — não vi as linhas de `toledo_cargos` nem `toledo_profiles.telas`; não sei se
  algum cargo já concedeu `/painel/cadastros` ou `/painel/financeiro` a alguém fora do papel padrão. A lógica que
  permite isso está correta (é o recurso "Cargos & Acessos" funcionando como projetado), mas o resultado prático
  depende de configuração que só existe no banco.
- **Comportamento sob concorrência real** (dois liberadores clicando junto, etc.) — o código usa claim atômico
  (`.is('liberado_em', null)` no update) que parece correto por leitura, mas não rodei nada contra o banco para
  confirmar.
