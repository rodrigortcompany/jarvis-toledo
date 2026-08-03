# Modelo de Dados — Fiscal (PROPOSTA)

> ⚠️ **Nenhuma migration foi criada.** Regra do prompt (§26): *"Antes de criar
> migrations, apresente o modelo proposto"*. Este documento é essa apresentação.

## O que já existe (24 migrations, ~40 tabelas `toledo_*`)

Núcleo relevante para o fiscal:

| Tabela | Papel hoje | Falta para o fiscal |
|---|---|---|
| `toledo_clientes` | cadastro comercial, tem `cpf_cnpj` | IE, indicador de contribuinte, endereço com IBGE |
| `toledo_produtos` | telha e suas medidas | **NCM, CEST, origem, tipo de item, unidade tributável** |
| `toledo_materiais` | bobina, isolante, filme, cola | **NCM, tipo de item** |
| `toledo_pedidos` | pedido de venda | vínculo com documento fiscal |
| `toledo_itens_pedido` | item com preço e medidas | vínculo com item fiscal |
| `toledo_movimentacao_estoque` | entrada/saída/consumo | **proprietário do material**, documento fiscal de origem |
| `toledo_fin_titulos_pagar` | contas a pagar | origem em nota de entrada |
| `toledo_auditoria` | log de ação | — (serve, será estendido) |
| `toledo_fin_fornecedores` | **vazia** | tudo |

## Convenções que a proposta segue (as do projeto)

- prefixo `toledo_fiscal_*` para o que é novo do módulo
- `numeric` no banco para todo valor (nunca `float`/`double precision`)
- timestamps `timestamptz`
- migrations numeradas e versionadas em `supabase/migrations/`
- **toda tabela fiscal carrega `estabelecimento_id`** desde o dia 1

## Tabelas propostas

### Fundação

```
toledo_fiscal_empresas
  id, razao_social, nome_fantasia, cnpj (unique), regime_tributario,
  cnae_principal, ativo, criado_em

toledo_fiscal_estabelecimentos
  id, empresa_id, cnpj (unique), inscricao_estadual, inscricao_municipal,
  tipo (MATRIZ|FILIAL), logradouro, numero, bairro, municipio_ibge, uf, cep,
  ambiente_nfe (HOMOLOGACAO|PRODUCAO), ativo, criado_em

toledo_fiscal_series
  id, estabelecimento_id, modelo (55), serie, proximo_numero, ativo
  unique (estabelecimento_id, modelo, serie)

toledo_fiscal_certificados
  id, estabelecimento_id, tipo (A1), nome_arquivo, referencia_segredo,
  validade_ate, ativo, criado_em
  -- ⚠️ o .pfx e a senha NÃO ficam aqui. Ver SECURITY.md
```

### Participantes e produtos

```
toledo_fiscal_participantes
  id, cliente_id (fk nullable), fornecedor_id (fk nullable),
  tipo_pessoa (F|J), cpf_cnpj, inscricao_estadual, indicador_ie
  (1=contribuinte, 2=isento, 9=não contribuinte), regime,
  logradouro, numero, bairro, municipio_ibge, uf, cep, pais,
  consumidor_final, ativo
  -- vínculo, não fusão: o cadastro comercial continua sendo dele

toledo_fiscal_produtos
  id, produto_id (fk nullable), material_id (fk nullable),
  tipo_item (MATERIA_PRIMA|REVENDA|EM_PROCESSO|ACABADO|EMBALAGEM|
             USO_CONSUMO|ATIVO|SUBPRODUTO|RETALHO|SUCATA|SERVICO),
  ncm, cest, origem_mercadoria (0..8), unidade_comercial,
  unidade_tributavel, fator_conversao, gtin, vigencia_inicio, vigencia_fim
  -- versionado por vigência: NCM muda, e a nota antiga tem que continuar
  --   explicável com o NCM da época
```

### Regras

```
toledo_fiscal_naturezas_operacao
  id, codigo, descricao, tipo (ENTRADA|SAIDA), finalidade, ativo

toledo_fiscal_regras
  id, codigo, descricao, prioridade, tipo_operacao, natureza_id,
  estabelecimento_id, grupo_fiscal, ncm_padrao, participante_id,
  uf_origem, uf_destino, regime_participante, consumidor_final,
  vigencia_inicio, vigencia_fim, fundamento_legal, versao,
  status (RASCUNHO|ATIVA|INATIVA), autor_id, aprovador_id, aprovado_em

toledo_fiscal_regra_resultados
  id, regra_id, tributo (ICMS|IPI|PIS|COFINS|ICMS_ST|FCP|DIFAL|IBS|CBS|IS),
  cst, aliquota, reducao_base_pct, cfop, mensagem_fiscal, gera_credito
```

### Documentos

```
toledo_fiscal_documentos
  id, estabelecimento_id, modelo, serie, numero, chave (unique),
  tipo (ENTRADA|SAIDA), natureza_id, participante_id,
  situacao (RASCUNHO|EM_CALCULO|...|AUTORIZADO|CANCELADO|INUTILIZADO),
  data_emissao, data_saida, pedido_id (fk nullable),
  valor_produtos, valor_frete, valor_seguro, valor_desconto,
  valor_outras, valor_total, protocolo, autorizado_em,
  xml_original, xml_autorizado, hash_xml, criado_por, criado_em
  -- ⚠️ sem DELETE: ver SECURITY.md

toledo_fiscal_documento_itens
  id, documento_id, numero_item, produto_fiscal_id, descricao,
  ncm, cest, cfop, origem, unidade_comercial, quantidade_comercial,
  valor_unitario, unidade_tributavel, quantidade_tributavel,
  valor_desconto, valor_frete_rateado, valor_total

toledo_fiscal_tributos
  id, documento_item_id, tributo, cst, base_calculo, reducao_pct,
  aliquota, valor, credito, regra_id, regra_versao,
  memoria_calculo (jsonb), fundamento

toledo_fiscal_eventos
  id, documento_id, tipo (CANCELAMENTO|CCE|MANIFESTACAO|INUTILIZACAO),
  sequencia, protocolo, xml, justificativa, criado_por, criado_em
  -- append-only
```

### Entrada de XML

```
toledo_fiscal_entradas
  id, estabelecimento_id, chave, xml_original, hash_xml,
  participante_id, situacao (IMPORTADO|EM_CONFERENCIA|APROVADO|REJEITADO),
  conf_comercial_por, conf_fisica_por, conf_fiscal_por,
  titulo_pagar_id, criado_em
  -- ⚠️ xml_original NUNCA é alterado (prompt §11)

toledo_fiscal_depara_produtos
  id, participante_id, codigo_fornecedor, descricao_fornecedor,
  unidade_fornecedor, gtin, ncm_recebido,
  produto_fiscal_id, unidade_interna, fator_conversao,
  aprovado_por, aprovado_em, vigencia_inicio, vigencia_fim, status
  -- sugestão automática permitida; aprovação automática NÃO (prompt §12)
```

### Créditos e apuração

```
toledo_fiscal_creditos
  id, estabelecimento_id, documento_id, tributo, valor,
  situacao (SUGERIDO|EM_ANALISE|APROVADO|REJEITADO|APROPRIADO|
            ESTORNADO|BLOQUEADO),
  competencia, analisado_por, motivo

toledo_fiscal_periodos
  id, estabelecimento_id, competencia,
  situacao (ABERTO|EM_CONFERENCIA|FECHADO|REABERTO|RETIFICADO),
  fechado_por, fechado_em, motivo_reabertura
  -- período FECHADO não aceita lançamento sem reabertura formal
```

### Industrialização

```
toledo_fiscal_conta_corrente_material
  id, participante_id, produto_fiscal_id, documento_remessa_id,
  quantidade_remetida, quantidade_retornada, quantidade_consumida,
  quantidade_perda, saldo, produto_resultante_id, prazo, situacao
```

## Alterações em tabela existente

| Tabela | Coluna nova | Por quê |
|---|---|---|
| `toledo_movimentacao_estoque` | `proprietario` (PROPRIO\|TERCEIRO\|EM_TERCEIRO) | material de terceiro não pode somar ao patrimônio |
| `toledo_movimentacao_estoque` | `documento_fiscal_id` | rastreabilidade real, não texto |
| `toledo_pedidos` | `documento_fiscal_id` | ligação pedido ↔ nota |

> Todas **aditivas e com default**, para não quebrar o que roda.

## Proteções de banco (recomendação)

```sql
-- documento autorizado, evento, XML e auditoria: sem apagar, sem editar
REVOKE DELETE, UPDATE ON toledo_fiscal_documentos FROM <role>;
REVOKE DELETE, UPDATE ON toledo_fiscal_eventos    FROM <role>;
REVOKE DELETE         ON toledo_auditoria         FROM <role>;
```

Hoje a autorização é toda em código (RLS ligada, sem policy, acesso por service
role). Para o fiscal isso é frágil demais: a imutabilidade tem que valer **mesmo
que o código erre**.
