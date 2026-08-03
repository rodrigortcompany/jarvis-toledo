# Plano de Migração de Dados — Fiscal

## O problema

O sistema tem ~40 tabelas em produção com dado real: clientes, produtos,
materiais, pedidos, movimentação de estoque, financeiro. **Nenhum deles tem dado
fiscal.** O módulo não parte do zero — parte de um sistema rodando.

## Princípios

1. **Aditivo.** Coluna nova com default; nada que quebre o que roda.
2. **Sem apagar.** O cadastro comercial continua sendo a fonte do comercial.
3. **Vínculo, não fusão.** `toledo_fiscal_participantes` aponta para
   `toledo_clientes`; não substitui.
4. **Nada preenchido por dedução.** NCM vazio é NCM vazio — não um palpite.

## Etapas

### 1. Empresa e estabelecimento
Não existe hoje. É cadastro novo, manual, com dado do contador (PEND-001).

### 2. Participantes
`toledo_clientes` já tem `cpf_cnpj`. Falta IE, indicador de contribuinte e
endereço com código IBGE.

> **Fonte melhor que digitar:** os XMLs das notas que a Toledo já emitiu e
> recebeu trazem o cadastro completo do participante, validado pela SEFAZ.
> Importar dali é mais rápido e mais confiável que redigitar.

### 3. Produtos e materiais
O caso mais trabalhoso: **NCM de cada item**.

| Fonte | Confiabilidade |
|---|---|
| XML de compra (para matéria-prima) | alta — é o NCM que o fornecedor usou |
| Notas de venda do ERP antigo | alta — é o que a Toledo já pratica |
| Dedução pelo nome do produto | ⛔ **proibido** |

Depois de importado, **o contador valida item a item**. Sem isso, não emite.

### 4. Movimentação de estoque
Coluna `proprietario` com default `PROPRIO` para o histórico. É verdade para o
passado: até hoje o sistema só operou com material próprio.

### 5. Pedidos históricos
**Não geram NF-e retroativa.** Ficam como estão. A emissão começa em pedidos
novos, depois da Fase 3.

## Ordem de corte

```mermaid
flowchart LR
  A[Cadastro fiscal completo] --> B[Entrada de XML rodando]
  B --> C[Emissão em homologação]
  C --> D[Contador valida DANFE]
  D --> E[Primeira nota em produção]
  E --> F[ERP antigo desligado]
```

> **O ERP antigo só é desligado depois de a primeira nota em produção estar
> conferida.** Período de operação em paralelo é custo previsto, não falha.

## Rollback

Migrations reversíveis sempre que possível. Documento fiscal autorizado **não
tem rollback** — por isso a Fase 3 só começa com tudo o mais estável.
