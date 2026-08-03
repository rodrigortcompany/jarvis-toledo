# Arquitetura — Módulo Fiscal

## 1. O que já existe (e que o fiscal precisa respeitar)

O Toledo OS não é um projeto novo. A arquitetura abaixo foi lida do repositório,
não proposta:

| Camada | Como é hoje |
|---|---|
| Framework | Next.js 15 (App Router), React Server Components, server actions |
| Linguagem | TypeScript estrito — sem `any` |
| Estilo | Tailwind v4 |
| Banco | Supabase (Postgres), tabelas `toledo_*`, 24 migrations versionadas |
| Acesso a dado | `src/lib/data.ts` → `db()` com **service role** |
| Autorização | 100% em código de aplicação (ver §3) |
| Regra de negócio | `src/domain/*.ts` — **puro, sem I/O**, 37 módulos |
| Testes | vitest, 628 testes sobre o domínio puro |
| Auditoria | `toledo_auditoria` + `toledo_eventos_status` |
| Deploy | Vercel |

### O padrão que o projeto já usa, e que o fiscal vai seguir

```
src/domain/<assunto>.ts     regra pura, testável, sem Next e sem Supabase
src/app/painel/<área>/      página (RSC) + actions.ts (server actions)
  shared.ts                 orquestração: guards, leitura, preparo
supabase/migrations/        schema versionado, numerado
```

A separação **"regra pura no domínio, I/O na borda"** já é a lei do projeto e é
exatamente o que o módulo fiscal precisa: o motor tributário tem que rodar sem
tela e sem banco para poder ser testado com a planilha do contador na mão.

## 2. Onde o fiscal encosta no que já existe

```mermaid
flowchart LR
  subgraph Existe["Já existe"]
    CRM[CRM / Orçamento]
    PED[Pedido]
    PCP[PCP / Produção]
    EST[Estoque]
    LOG[Logística]
    FIN[Financeiro]
  end
  subgraph Novo["Módulo Fiscal"]
    CAD[Cadastros fiscais]
    MOT[Motor tributário]
    ENT[Entrada de XML]
    NFE[Emissão NF-e]
    IND[Industrialização]
    APU[Apuração / SPED]
  end
  PED --> MOT
  MOT --> NFE
  NFE --> EST
  NFE --> FIN
  ENT --> EST
  ENT --> FIN
  ENT --> CAD
  PCP --> IND
  IND --> EST
  EST --> APU
  FIN --> APU
  CAD --> MOT
```

### Pontos de integração, um a um

| Ponto | O que acontece hoje | O que o fiscal acrescenta |
|---|---|---|
| Pedido → NF-e | `toledo_pedidos` fecha no financeiro e vai pro PCP | pré-nota nasce do pedido liberado; a NF-e referencia o pedido |
| Produção → estoque | `aplicarConsumoTeorico` baixa material por metro | passa a distinguir **proprietário** do material (próprio × terceiro) |
| Entrada de XML → estoque | não existe (entrada é manual) | XML vira movimentação com custo, lote e crédito |
| Entrada de XML → financeiro | `toledo_fin_titulos_pagar` é digitado | título nasce da nota conferida |
| Expedição → NF-e | romaneio já existe | NF-e autorizada passa a ser pré-requisito da carga |

## 3. ⚠️ Achados de arquitetura que o fiscal obriga a enfrentar

### 3.1 Dinheiro em `number` (float64) — o mais grave

O projeto inteiro trata valor monetário como `number` do JavaScript, que é IEEE
754 de dupla precisão. Hoje isso é mitigado por disciplina: `round2()` em
`src/domain/area.ts` faz half-up com tolerância fixa de `1e-9`, e a fórmula de
venda existe num lugar só (`valorItemVenda`).

**Para o fiscal isso não basta.** O prompt mestre é explícito: *"Nunca utilize
float ou double em valores monetários e tributários"*. E a razão é prática, não
teórica: base de cálculo, redução, alíquota e rateio de frete/desconto por item
encadeiam multiplicações e divisões. O erro que hoje some no arredondamento de
uma linha vira, na NF-e, **divergência entre a soma dos itens e o total do
documento** — que é rejeição na SEFAZ, não bug cosmético.

| | |
|---|---|
| **Limitação** | Valores tributários calculados em binário de ponto flutuante |
| **Impacto** | Rejeição de NF-e por diferença de centavo; SPED inconsistente |
| **Risco** | Alto — aparece só em produção, com nota real, na frente do cliente |
| **Alternativas** | (a) `decimal.js` / `big.js` no motor; (b) inteiros em centésimos de centavo; (c) cálculo no Postgres em `numeric` |
| **Recomendação** | **(a)** — biblioteca decimal isolada dentro do motor tributário, com política explícita de precisão, escala, arredondamento e distribuição de diferença |
| **Por quê** | Mantém o domínio puro e testável, não espalha mudança pelo sistema todo, e a fronteira fica no único lugar onde a exatidão é obrigatória |

> A conversão para `number` só acontece na saída, para exibir. Nunca no meio da conta.

### 3.2 RLS ligada, sem policy, tudo via service role

Todas as tabelas `toledo_*` têm RLS habilitada e **nenhuma policy**. O acesso é
feito com a service role, e a autorização vive inteiramente no código
(`exigirPapel`, `exigirTelaDaRota`, cargos por tela).

Isso é coerente e funciona para o sistema atual. Para o fiscal, tem um limite:
o prompt exige que **documento autorizado, XML, evento e auditoria não possam ser
apagados por operação comum**. Hoje, um `delete` no código chega no banco sem
resistência nenhuma.

| | |
|---|---|
| **Limitação** | Imutabilidade fiscal depende só de disciplina de código |
| **Impacto** | Um bug ou uma ação errada apaga documento fiscal autorizado |
| **Risco** | Alto — é o tipo de perda que não se recupera e que o fisco cobra |
| **Recomendação** | Proteção **no banco**: `REVOKE DELETE`/`UPDATE` nas tabelas de documento autorizado, XML e evento; alteração só por função `SECURITY DEFINER` com motivo registrado |
| **Por quê** | A regra passa a valer mesmo que o código erre |

### 3.3 Não existe conceito de empresa nem de estabelecimento

O sistema é mono-empresa por omissão: não há tabela de empresa, CNPJ, IE ou
estabelecimento. Nenhuma tabela tem `empresa_id`.

Para o fiscal isso é fundação, não detalhe: série de NF-e, numeração,
certificado, apuração e SPED são **por estabelecimento**.

> Recomendação: criar `toledo_fiscal_empresas` e `toledo_fiscal_estabelecimentos`
> na Fase 1 e carimbar `estabelecimento_id` em **tudo que for fiscal desde o
> primeiro dia**. Retrofit de coluna de particionamento depois é caro e arriscado.

### 3.4 Produto e participante não têm dado fiscal

Estado real hoje, lido do banco:

- `toledo_produtos`: `nome, tipo, largura_util_m, comprimento_max_m, peso_extra_fixo_kg_m2, atributos, regras_destaque, ativo` — **sem NCM, sem CEST, sem origem, sem unidade tributável, sem tipo de item**
- `toledo_clientes`: tem `cpf_cnpj` — **sem IE, sem indicador de contribuinte, sem endereço com código IBGE**
- `toledo_materiais`: **sem NCM**
- `toledo_fin_fornecedores`: tabela **vazia**

Nada disso pode ser preenchido por dedução do sistema. Ver
[FISCAL_DECISIONS_PENDING.md](./FISCAL_DECISIONS_PENDING.md).

## 4. Fronteiras que o módulo não pode cruzar

O prompt lista acoplamentos proibidos. Traduzidos para este projeto:

| Proibido | Como o projeto evita |
|---|---|
| tela ↔ cálculo tributário | motor em `src/domain/fiscal/*`, sem import de Next |
| estoque ↔ SEFAZ | integração atrás de interface `ProvedorNFe`; estoque só reage a evento |
| financeiro ↔ XML | XML é construído a partir do documento fiscal, não do título |
| regra fiscal ↔ controller | regra é **dado** (tabela versionada), não `if` em action |
| emissão ↔ fornecedor externo | `ProvedorNFe` com implementação trocável; nenhuma URL fixa no domínio |

## 5. Componentes propostos (nomes no padrão do projeto)

```
src/domain/fiscal/
  motor.ts            seleção de regra + cálculo (puro)
  decimal.ts          política de precisão/arredondamento
  cfop.ts             tabelas oficiais como DADO, não como código
  documento.ts        máquina de estados do documento fiscal
  xml-nfe.ts          montagem do layout (puro, string in/out)
  validacao.ts        regras de consistência antes de assinar
  industrializacao.ts propriedade de material e conta-corrente

src/app/painel/fiscal/
  shared.ts           guards, leitura, orquestração
  actions.ts          server actions
  ...telas

src/lib/fiscal/
  provedor-nfe.ts     interface + adaptadores (homologação/produção)
  certificado.ts      leitura do A1, nunca do repositório
```
