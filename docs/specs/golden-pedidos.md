# GOLDEN — Pedidos-exemplo (13315 · 13268 · 13338 · 13348)

> ⚠️ **NOMES, CPF, TELEFONE E ENDEREÇO AQUI SÃO FICTÍCIOS.**
>
> Este documento nasceu da transcrição literal de pedidos reais, e por isso
> carregou CPF e endereço de clientes de verdade da Toledo desde o commit
> inicial — achado na auditoria de segurança de 17/08/2026. Os dados pessoais
> foram trocados por sintéticos; os CPFs têm dígito verificador válido, para o
> documento continuar servindo de exemplo de formato.
>
> Os VALORES, medidas, produtos e a estrutura do pedido são os reais: é isso
> que o golden test confere. Ao acrescentar um caso novo aqui, **use dado
> pessoal fictício** — o documento é versionado e vai para o GitHub.

> Transcrição fiel do conteúdo visível nos prints de
> `Toledo Metais/PRINT DO SISTEMA/05_PDFs_Pedidos/` e
> `.../02_Gerador_Pedido_Producao/`. São os **golden tests** do importador de
> PDF (PLANO §3.8) e do PDF de Produção (spec `spec-pdf-producao.md`).
> Convenções: texto transcrito literalmente, incluindo erros do original
> (marcados `[sic]`); o que a call/vídeo não mostrou está marcado
> `[NÃO VISÍVEL NOS PRINTS]`; nenhum campo foi inventado.
> Downloads do vídeo (print 056) confirmam os pares
> `pedido_NNNNN.pdf` (produção) ↔ `pedido_venda_NNNNNNNNN.pdf` (ERP Olist Tiny):
> 13315↔851448799 · 13268↔851422791 · 13338↔851454640 · 13348↔851456765 ·
> 13346↔851456426 (o 13346 aparece só na listagem; conteúdo não visível).

---

## PEDIDO 13315 — completo (produção + venda + preview do gerador)

*Prints: produção 045/054b/055/056/057/072/073/074/011/092/117/118 · venda
049/059/119/120/121/122/123 · preview 090/091/116.*

### A. PDF de Produção (`pedido_13315.pdf`)

```
[logo Telhas PRIME]        PEDIDO DE PRODUÇÃO          ┌─────────────────┐
                                Nº 13315               │    PREVISÃO     │
                                                       │   24/07/2026    │
                                                       └─────────────────┘
────────────────────────────────────────────────────────────────────────────
CLIENTE / ENTREGA
CLIENTE: Bruno Martins da Silva
TELEFONE: (34) 9237-0766
ENDEREÇO: Rua Sebastião José Sobrinho, Nº 280. Bairro: Segismundo Pereira.
          38408-280 - Uberlândia, MG
VENDEDOR: Maycon
DATA: 15/07/2026
                                   (sem tag CLIENTE RETIRA — pedido entrega)
────────────────────────────────────────────────────────────────────────────
TELHA FORRO AÇO AMADEIRADO ESCURO 3D
┌───────────┐
│ EPS 30 MM │
└───────────┘
────────────────────────────────────────────────────────────────────────────
MEDIDAS PARA PRODUÇÃO
• 06 TELHAS DE 4,85                                        SEM PINGADEIRA
  ^ linha inteira em VERMELHO

Área total: 29,10          (cinza)

COMPLEMENTOS
NENHUM

OBSERVAÇÕES
NENHUMA
```

Golden de área: `06 × 4,85 = 29,10 m²` (largura útil 1,00) — bate com PLANO §2.3.

### B. Pedido de Venda de origem (`pedido_venda_851448799.pdf` — entrada do importador)

Cabeçalho da empresa (topo-direita):

```
Telhas Prime LTDA
30.701.307/0001-80
(34) 90000-0001
Avenida Morum Bernardino, 1275
Presidente Roosevelt, Uberlândia - MG
38401-098
0032122970030
```

Título: `Pedido de Venda Nº 13315`

| Campo | Valor |
|---|---|
| Cliente | Bruno Martins da Silva — 111.444.777-35 |
| Endereço | Rua Sebastião José Sobrinho, Nº 280. Bairro: Segismundo Pereira. 38408-280 - Uberlândia, MG |
| Contato | Celular: (34) 9237-0766 |
| Vendedor(a) | Maycon |
| Número do pedido | 13315 |
| Data | 15/07/2026 |
| Data prevista | 24/07/2026 |

Itens:

| Item | Código (SKU)/GTIN/NCM | Qtd | Un | Preço un | Total |
|---|---|---|---|---|---|
| Telha forro Aço Amadeirado ESCURO 3D (TAM+EPS+FAM) 30 mm | NCM: 7314.41.00 | 29,10 | metro | 121,00 | 3.521,10 |

```
Número de itens: 1                              Total de produtos   3.521,10
Soma das quantidades: 29,10                     Frete                 100,00
                                                Despesas              213,00
                                                Total do pedido     3.834,10
```

Pagamento:

| Dias | Data vencimento | Forma de Pagamento | Valor | Observação |
|---|---|---|---|---|
| 0 | 15/07/2026 | Cartão de crédito | 3.834,10 | 4X VIA LINK |

Observações (bloco jurídico + técnico — o parser lê o TÉCNICO):

```
Observações
CONDIÇÕES DE VALIDADE E ACEITE

Este Pedido de Venda integra o Contrato de Compra e Venda da TELHAS PRIME
LTDA, formando um único instrumento jurídico.

O CLIENTE declara que:

conferiu e aprovou todas as medidas, quantidades, especificações técnicas,
preços e prazos;
está ciente de que os produtos poderão ser fabricados sob medida e/ou sob
encomenda;
reconhece que, após a liberação para produção, não será possível o
cancelamento sem ônus;
assume total responsabilidade pelas informações fornecidas para fabricação.

Este pedido será considerado válido e vinculante mediante:

assinatura física ou eletrônica;
confirmação por e-mail ou WhatsApp;
envio de ordem de compra;
ou pagamento, ainda que parcial.
Observações técnicas:

Produto fabricado sob medida conforme especificações aprovadas pelo cliente.
Conferir atentamente todas as medidas antes da aprovação:

Produto 1
Tipo de telha: Telha Forro Aço Amadeirado Escuro 3D
EPS: 30
Medidas:
- 06 x 4,85 - sem Pingadeira
Total: 29,10
```

> **REGRA DE OURO DO IMPORTADOR:** o bloco `Observações técnicas` é a fonte
> estruturada das medidas (`Produto N` / `Tipo de telha:` / `EPS:` /
> `Medidas:` / `- QQ x C,CC - sem|com Pingadeira` / `Total:`). O item da tabela
> (`Qtd 29,10 metro`) serve de conferência cruzada do total.

### C. Preview do gerador (localhost:3000, prints 090/116)

```
✓ Pedido pronto. Confira o preview abaixo antes de gerar o PDF.

Cliente / Entrega
  Pedido:    13315
  Cliente:   Bruno Martins da Silva
  Telefone:  (34) 9237-0766
  Endereço:  Rua Sebastião José Sobrinho, Nº 280. Bairro: Segismundo Pereira.
             38408-280 - Uberlândia, MG
  Vendedor:  Maycon
  Data:      15/07/2026
  Previsão:  24/07/2026

Produto 1: TELHA FORRO AÇO AMADEIRADO ESCURO 3D
  Isolante:    EPS 30 MM
  Pingadeira:  SEM
  Área total:  29,10
  Medidas:
  • 06 TELHAS DE 4,85 SEM PINGADEIRA

Complementos
  Nenhum

Observações
  NENHUMA

[Gerar PDF de Produção] [Novo pedido] [Histórico]
```

---

## PEDIDO 13268 — parcial (só o topo do PDF de produção; print 060)

```
[logo Telhas PRIME]        PEDIDO DE PRODUÇÃO          ┌─────────────────┐
                                Nº 13268               │    PREVISÃO     │
                                                       │   20/07/2026    │
                                                       └─────────────────┘
────────────────────────────────────────────────────────────────────────────
CLIENTE / ENTREGA
CLIENTE: Fabrício Peixoto                                  CLIENTE RETIRA
TELEFONE: (34) 90000-0002
ENDEREÇO: Avenida dos Ferreiras, Nº 525 , casa 479. Bairro: Aclimação.
          38.406-136 - Uberlândia, MG
VENDEDOR: Agnez
DATA: 10/07/2026
────────────────────────────────────────────────────────────────────────────
TELHA FORRO AÇO AMADEIRADO ESCURO 3D
┌───────────┐
│ EPS 50 MM │
└───────────┘
────────────────────────────────────────────────────────────────────────────
MEDIDAS PARA PRODUÇÃO
[NÃO VISÍVEL NOS PRINTS — o vídeo não rolou este PDF]
```

- Medidas, área, complementos e observações: `[NÃO VISÍVEL NOS PRINTS]`.
- Pedido de Venda `851422791`: `[NÃO VISÍVEL NOS PRINTS]`.
- Valor de golden test: tag `CLIENTE RETIRA` + caixa `EPS 50 MM` (única
  espessura ≠ 30 dos exemplos) + espaço em `Nº 525 ,` `[sic]`.

---

## PEDIDO 13338 — produção (topo) + venda completa (prints 061 e 062)

### A. PDF de Produção (`pedido_13338.pdf` — topo visível)

```
[logo Telhas PRIME]        PEDIDO DE PRODUÇÃO          ┌─────────────────┐
                                Nº 13338               │    PREVISÃO     │
                                                       │   20/07/2026    │
                                                       └─────────────────┘
────────────────────────────────────────────────────────────────────────────
CLIENTE / ENTREGA
CLIENTE: Juvenal Pereira da Rocha
TELEFONE: (34) 9000-0004
ENDEREÇO: Fazenda Vitória – Zona Rural, Nº s/n. Bairro: zora rural [sic].
          38420-000 - Monte Alegre de Minas, MG
VENDEDOR: Maycon
DATA: 16/07/2026
                                   (sem tag CLIENTE RETIRA — pedido entrega)
────────────────────────────────────────────────────────────────────────────
TELHA SANDUICHE TRADICIONAL
┌───────────┐
│ EPS 30 MM │
└───────────┘
────────────────────────────────────────────────────────────────────────────
MEDIDAS PARA PRODUÇÃO
[NÃO VISÍVEL NOS PRINTS — o vídeo não rolou este PDF]
```

> **Golden crítico do importador:** o PDF de produção usa o **endereço de
> ENTREGA** (fazenda) e o **fone do endereço de entrega**, não o endereço de
> cadastro (apartamento em Uberlândia) — ver venda abaixo.

### B. Pedido de Venda (`pedido_venda_851454640.pdf` — print 062)

Cabeçalho da empresa: idêntico ao do 13315.

Título: `Pedido de Venda Nº 13338`

| Campo | Valor |
|---|---|
| Cliente | Juvenal Pereira da Rocha — 222.555.888-46, IE: 000000000.00-00 |
| Endereço | Rua José Elias, Nº 50, AP 2902. Bairro: Jardim Karaíba. 38.411-201 - Uberlândia, MG |
| Endereço de entrega | Fazenda Vitória – Zona Rural, Nº s/n. Bairro: zora rural [sic]. 38420-000 - Monte Alegre de Minas, MG — Fone: (34) 9000-0004 |
| Contato | Fone: (34) 90000-0003 · Celular: (34) 9000-0004 |
| Vendedor(a) | Maycon |
| Número do pedido | 13338 |
| Situação | Aprovado |
| Data | 16/07/2026 |
| Data prevista | 20/07/2026 |

Itens (tabela `Item | SKU | GTIN | NCM | Qtd | Un | Preço un | Total`):

| Item | NCM | Qtd | Un | Preço un | Total |
|---|---|---|---|---|---|
| Telha Sanduiche Tradicional (TN+EPS +TN) 30mm — descrição: "Telha em aço galvalume, Trapézio 40, EPS (isopor) retarda chama 30mm de espessura, forro em telha na cor natural." | 7314.41.00 | 215,40 | metro | 89,00 | 19.170,60 |
| Parafuso Aço 4" (T. Sanduiche 30mm) | 7415.33.00 | 186,00 | unidad | 1,00 | 186,00 |

```
Número de itens: 2                              Total de produtos  19.356,60
Soma das quantidades: 401,40                    Frete                 750,00
                                                Total do pedido    20.106,60
```

Pagamento: tabela presente, linhas `[NÃO VISÍVEL NOS PRINTS]` (corte do print).

- Golden do importador: pedido de **2 itens** — o parafuso (unidade ≠ metro,
  NCM 7415.x) NÃO é telha: vira **COMPLEMENTO**, não gera bloco de medidas.
- Observações técnicas com as medidas linha a linha: `[NÃO VISÍVEL NOS PRINTS]`
  (o print corta antes do bloco; total esperado das telhas = 215,40 m).

---

## PEDIDO 13348 — produção completa (prints 064/065/066/067/068/070/071)

### A. PDF de Produção (`pedido_13348.pdf`)

```
[logo Telhas PRIME]        PEDIDO DE PRODUÇÃO          ┌─────────────────┐
                                Nº 13348               │    PREVISÃO     │
                                                       │   20/07/2026    │
                                                       └─────────────────┘
────────────────────────────────────────────────────────────────────────────
CLIENTE / ENTREGA
CLIENTE: Fabio Guimarães de Melo                           CLIENTE RETIRA
TELEFONE: (34) 90000-0005
ENDEREÇO: Rua Antônio Crescêncio, Nº 1025, Apto 3. Bairro: Bom Jesus.
          38.400-636 - Uberlândia, MG
VENDEDOR: Diego Amorim
DATA: 16/07/2026
────────────────────────────────────────────────────────────────────────────
▐ PINTURA SUPERIOR CERÂMICA ▌   ← tag laranja (#C05A28 aprox.), texto branco bold
TELHA SANDUICHE TRADICIONAL
┌───────────┐
│ EPS 30 MM │
└───────────┘
────────────────────────────────────────────────────────────────────────────
MEDIDAS PARA PRODUÇÃO
• 02 TELHAS DE 1,20        DE 5 CM                         COM PINGADEIRA
  ^ linha inteira em VERDE (inclusive o "DE 5 CM")

Área total: 2,40           (cinza)

COMPLEMENTOS
NENHUM

OBSERVAÇÕES
CLIENTE RETIRA / /         ← literal, com separadores vazios [sic]
```

- Golden de área: `02 × 1,20 = 2,40 m²`.
- Único exemplo com: tag laranja de pintura, linha VERDE, coluna central
  `DE 5 CM` (→ `largura_especial_cm`; semântica = Q2 da spec do PDF) e
  observação não-vazia.
- Pedido de Venda `851456765`: `[NÃO VISÍVEL NOS PRINTS]`.

---

## Resumo de cobertura

| Pedido | PDF produção | Pedido de venda | Peculiaridades cobertas |
|---|---|---|---|
| 13315 | ✅ completo | ✅ completo | linha vermelha SEM PINGADEIRA; obs técnicas parseáveis; Despesas no venda |
| 13268 | ◐ topo | ✗ | CLIENTE RETIRA; EPS 50 MM; vendedor Agnez |
| 13338 | ◐ topo | ✅ completo | endereço de ENTREGA ≠ cadastro; 2 itens (complemento parafuso); IE; Situação Aprovado |
| 13348 | ✅ completo | ✗ | tag laranja PINTURA SUPERIOR CERÂMICA; linha verde COM PINGADEIRA; `DE 5 CM`; obs `CLIENTE RETIRA / /` |
| 13346 | ✗ (só na listagem de Downloads) | ✗ | — |

**Pendência para fechar os goldens:** pedir ao Rafael/cliente os PDFs reais
`pedido_13268.pdf`, `pedido_13338.pdf` (íntegros), `pedido_venda_851422791.pdf`,
`pedido_venda_851456765.pdf` e o par do 13346 — os arquivos existem na pasta
Downloads da máquina dele (print 056).
