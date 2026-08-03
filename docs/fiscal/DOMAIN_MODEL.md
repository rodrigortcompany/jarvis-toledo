# Modelo de Domínio — Fiscal

## Conceitos e por que cada um existe

```mermaid
erDiagram
  EMPRESA ||--o{ ESTABELECIMENTO : tem
  ESTABELECIMENTO ||--o{ DOCUMENTO_FISCAL : emite
  ESTABELECIMENTO ||--o{ SERIE : possui
  ESTABELECIMENTO ||--o{ CERTIFICADO : usa
  PARTICIPANTE ||--o{ DOCUMENTO_FISCAL : figura
  DOCUMENTO_FISCAL ||--|{ ITEM_FISCAL : contem
  ITEM_FISCAL }o--|| PRODUTO_FISCAL : classifica
  ITEM_FISCAL ||--o{ TRIBUTO_APURADO : gera
  REGRA_TRIBUTARIA ||--o{ TRIBUTO_APURADO : origina
  NATUREZA_OPERACAO ||--o{ DOCUMENTO_FISCAL : tipifica
  DOCUMENTO_FISCAL ||--o{ EVENTO_FISCAL : registra
  DOCUMENTO_FISCAL ||--o{ MOV_ESTOQUE_FISCAL : movimenta
  PARTICIPANTE ||--o{ CONTA_CORRENTE_MATERIAL : mantem
```

### Empresa e Estabelecimento
**Por que separado:** série de NF-e, numeração, certificado, apuração e SPED são
**por estabelecimento**, não por empresa. Mesmo com um só hoje, modelar junto
custa uma migration dolorosa no dia em que abrir uma filial.

### Participante
Cliente, fornecedor e transportadora são **papéis** do mesmo participante — a
mesma empresa pode ser as três coisas. Hoje o sistema tem `toledo_clientes` e
`toledo_fin_fornecedores` separados, sem IE nem indicador de contribuinte.

> **Decisão de projeto:** não vou fundir as tabelas existentes. Crio
> `toledo_fiscal_participantes` com o dado fiscal e um vínculo para o cadastro
> comercial. Fundir cadastro em uso é o tipo de refactor que quebra o que já
> funciona — e o projeto já tem a regra "feature nova não refatora o que roda".

### Produto fiscal
O produto **comercial** (o que a vendedora escolhe) e o produto **fiscal** (o que
vai na nota) não são a mesma coisa.

Regra do prompt (§10) que muda o modelo: **a transformação cria produto novo.**

```mermaid
flowchart LR
  BOB["Bobina comprada<br/>matéria-prima"] -->|perfilação| TEL["Telha<br/>produto acabado"]
  BOB -->|corte| PEC["Peça cortada<br/>industrializado"]
  PEC -->|dobra| PECD["Peça dobrada<br/>industrializado"]
  BOB -.->|sobra| RET["Retalho<br/>reaproveitável"]
  RET -.->|sem uso| SUC["Sucata"]
```

Cada caixa é um produto com **NCM próprio**. O NCM da bobina não vira o NCM da
telha automaticamente — quem faz essa ponte é a estrutura/ordem de produção.

**Tipos de item que o cadastro precisa distinguir:** matéria-prima, revenda,
produto em processo, produto acabado, embalagem, uso e consumo, ativo
imobilizado, subproduto, retalho, sucata, serviço.

### Natureza de operação
É a pergunta *"o que esta nota está fazendo?"* — venda, remessa, retorno,
devolução, transferência, bonificação, complementar. Determina a família de CFOP.

### Regra tributária
**A regra é DADO, não código.** Nenhum `if` de CFOP dentro de action.

Cada regra carrega: identificação, descrição, prioridade, tipo de operação,
condições (estabelecimento, produto, grupo fiscal, NCM, participante, UF origem,
UF destino, regime), resultados, **vigência inicial e final**, fundamento legal,
versão, status, autor, aprovador e histórico.

> A vigência por data não é luxo: é o que permite a **coexistência com IBS/CBS**
> sem reescrever o motor (PEND-040).

### Documento fiscal
Máquina de estados explícita:

```mermaid
stateDiagram-v2
  [*] --> Rascunho
  Rascunho --> EmCalculo
  EmCalculo --> ComDivergencia
  ComDivergencia --> EmCalculo
  EmCalculo --> AguardandoAprovacao
  AguardandoAprovacao --> Aprovado
  Aprovado --> Assinado
  Assinado --> EmTransmissao
  EmTransmissao --> Autorizado
  EmTransmissao --> Rejeitado
  EmTransmissao --> EmContingencia
  EmContingencia --> Autorizado
  Rejeitado --> EmCalculo
  Autorizado --> Cancelado
  Autorizado --> [*]
  Rascunho --> Inutilizado
```

**Autorizado é ponto sem volta:** dali em diante só cancelamento, carta de
correção ou nota complementar — nunca edição.

### Tributo apurado
Cada item gera N tributos, e cada tributo guarda a **memória de cálculo**: base,
redução, alíquota, valor, a regra aplicada, a versão dela e o fundamento.

> Sem memória de cálculo o sistema não consegue responder *"por que essa nota
> saiu com esse imposto?"* — que é exatamente a pergunta do fisco e do contador.

### Propriedade de material
Para industrialização, todo saldo tem dono:

| Estado | Significa | Entra no patrimônio? |
|---|---|---|
| Próprio | comprado pela Toledo | ✅ |
| De terceiro em nosso poder | cliente mandou para industrializar | ❌ |
| Em poder de terceiro | mandamos para terceirizar | ✅ (fora fisicamente) |
| Em processo | consumido, virando produto | ✅ |
| Acabado | pronto | ✅ |

> **Material de terceiro somado ao patrimônio é erro contábil e fiscal.**
> É o motivo de a propriedade ser campo obrigatório da movimentação.

## Glossário do negócio → fiscal

| Termo Toledo | Equivalente fiscal |
|---|---|
| Bobina | matéria-prima, NCM próprio |
| Telha | produto acabado industrializado |
| Metro linear | unidade comercial (tributável a definir — PEND-050) |
| Pingadeira | soma ao comprimento cobrado (PEND-051) |
| Retalho | subproduto reaproveitável |
| Sucata | subproduto para venda, tratamento próprio |
| Orçamento | pré-venda, sem efeito fiscal |
| Pedido liberado | fato gerador em potencial → pré-nota |
| Romaneio | suporte de entrega, não documento fiscal |
