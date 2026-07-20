# SPEC — Catálogo (Produtos · Materiais · Receitas · Máquinas · Pintura)

> **STATUS: RASCUNHO A VALIDAR COM O CLIENTE (Kaique/Jefferson — Toledo Metais).**
> Todo valor sem fonte nos prints está marcado **[ESTIMADO]**. Nada disso trava o
> desenvolvimento: o seed entra como rascunho e a implantação corrige em tela.
>
> **Fontes:** `PLANO.md` PARTE 0/1.3/3.6 · `DOCUMENTACAO_DO_SISTEMA.md` §3.5 ·
> prints `136–142` (receitas/catálogo MP), `088` (estoque), `129/131/133/134`
> (consumo com unidades e custos), `042/072/120` (PDF pedido 13315 — golden test)
> em `/Volumes/SSD 1TB RT/Toledo Metais/PRINT DO SISTEMA/`.
>
> **Tabelas alvo (001_nucleo.sql):** `toledo_produtos`, `toledo_materiais`,
> `toledo_receitas` + `toledo_receita_base_itens` + `toledo_receita_variantes` +
> `toledo_receita_variante_itens`, `toledo_materiais_pintura`, `toledo_maquinas`.
> **Domain (pronto, 19/19 testes — NÃO reescrever):** `src/domain/area.ts`,
> `src/domain/receita.ts`, `src/domain/peso.ts`.

---

## 1. Escopo e princípios

- O catálogo é a fundação da Fase 1: sem produto+receita não existe pedido,
  consumo teórico, nem peso de carga (Fase 3 depende de `peso_kg_por_unidade`).
- **m² é a moeda universal.** Área = `quantidade × comprimento_m × largura`
  (`largura_especial_cm/100` quando informada, senão `largura_util_m` do produto)
  — já implementado em `area.ts`. Golden test do original: **06 × 4,85 = 29,10 m²**
  (largura útil 1,00 — confirmado nos prints 042/072/120, pedido 13315).
- Receita = **BASE** (sempre entra) + **VARIANTES de isolante** (uma por
  tipo+espessura) + **substituições de pintura** — espelho exato dos prints
  137–142, já implementado em `receita.ts` (`explodirReceita`).
- Peso: `peso_kg = área_m2 × Σ(qtd_por_m2 × peso_kg_por_unidade)` (`peso.ts`).
  Consequência prática: **bobina e cola (unidade kg) têm `peso_kg_por_unidade = 1`**;
  EPS/PIR/filme (unidade un ou m²) precisam de peso real cadastrado, senão
  `ErroPeso` — o campo é obrigatório no form para material usado em receita.

---

## 2. Produtos (seed proposto — RASCUNHO A VALIDAR)

Mix dito na call (PLANO 0.1): **Trapézio 100, Trapézio 25, Trapézio 40** +
sanduíche/forro ("confirmar catálogo"). Proposta de 6 produtos:

| # | nome | tipo | largura_util_m | comprimento_max_m | Observação |
|---|------|------|----------------|-------------------|------------|
| P1 | Telha Trapézio 25 Galvalume | `TRAPEZIO_25` | 0,98 **[ESTIMADO]** | 12,00 **[ESTIMADO]** | telha simples (só aço) |
| P2 | Telha Trapézio 40 Galvalume | `TRAPEZIO_40` | 0,98 **[ESTIMADO]** | 12,00 **[ESTIMADO]** | aparece no original como "TELHA TRAPÉZIO 40 -0,50MM GALVALUME" |
| P3 | Telha Trapézio 100 Galvalume | `TRAPEZIO_100` | 0,92 **[ESTIMADO]** | 12,00 **[ESTIMADO]** | perfil alto (mais aço/m²) |
| P4 | Telha Sanduíche Trapézio | `SANDUICHE` | 1,00 (paridade original) | 12,00 **[ESTIMADO]** | 2 faces de aço + isolante + cola |
| P5 | Telha Semi Sanduíche | `SANDUICHE` | 1,00 (paridade original) | 12,00 **[ESTIMADO]** | 1 face de aço + isolante colado (atributo `semi: true`) |
| P6 | Telha Forro Aço | `FORRO` | **1,00** (golden test 06×4,85=29,10) | 8,00 **[ESTIMADO]** | face inferior aparente (cor) |

**Atributos (`toledo_produtos.atributos` JSONB) — proposta:**

```json
{
  "cores": ["GALVALUME", "BRANCO", "PRETO", "CERAMICA",
             "AMADEIRADO CLARO", "AMADEIRADO ESCURO", "AMADEIRADO RUSTICO"],
  "isolantes": [
    { "tipo": "EPS TRAPEZIO", "espessuras_mm": [30, 50] },
    { "tipo": "EPS BANDEJA",  "espessuras_mm": [30, 50] },
    { "tipo": "PIR",          "espessuras_mm": [30] }
  ],
  "semi": false
}
```

- P1–P3 (trapézio simples): sem `isolantes`; cores via pintura/eletrostática.
- P4 (sanduíche): isolantes `EPS TRAPEZIO 30/50` + `PIR 30` (prints 137–138).
- P5 (semi sanduíche): `EPS TRAPEZIO 30/50` + `EPS BANDEJA 30/50` — no original
  as variantes bandeja chamam "EPS 30/50 MM - LISO" (print 140).
- P6 (forro): `EPS BANDEJA 30/50` (print 141).

**[DECIDIR COM O CLIENTE] — modelagem de cor do forro.** O original tem UM
produto por cor de forro (`TELHA FORRO AÇO BRANCO` com bobina branca fixa na
base — print 141; idem amadeirado claro/escuro/rústico/preto). Proposta daqui:
**produto único "Telha Forro Aço"** com `cor` no item do pedido → a explosão
substitui a `FACE_INFERIOR` pelo material da cor via `toledo_materiais_pintura`
(mesmo mecanismo da pintura — zero duplicação de receita). Se o cliente preferir
paridade 1:1 com o original (um produto por cor), o seed vira 5–6 linhas de
forro apontando receitas com a bobina da cor na base — decisão barata, mudar
só o seed.

**Fora do seed inicial (validar se existem na Toledo):** telha ondulada,
cumeeiras/rufos (entram como `complementos` do item, não produto), Trapézio 40
em outras espessuras de chapa (0,43/0,50 — ver §8).

---

## 3. Materiais (seed proposto — RASCUNHO A VALIDAR)

Categorias do schema: `BOBINA | ISOLANTE | COLA | FILME | OUTRO`. O original usa
"AÇO/ISOLANTE/Cola" (prints 129/136) — mapear AÇO→`BOBINA`.

Custos abaixo = **valores da Prisma (Uberlândia, 17/07/2026), lidos nos prints
129/133/136** → entram como `custo_referencia`; `custo_medio` fica nulo até a
Toledo lançar entradas reais. Preços da Toledo virão na implantação.

### 3.1 Bobinas (unidade `kg`, `peso_kg_por_unidade = 1,0`)

| nome | custo_referencia (R$/kg) | Fonte |
|------|--------------------------|-------|
| Bobina aço galvalume | 7,06 | prints 129/136 |
| Bobina aço pintado branco | 7,90 | prints 129/136 |
| Bobina aço pintado preto | 7,90 | prints 129/136 |
| Bobina Cerâmica | 8,04 | prints 129/136 |
| Bobina aço amadeirado claro | 9,50 | prints 129/136 |
| Bobina aço amadeirado escuro 3D | 10,50 | prints 129/136 |
| Bobina aço amadeirado rústico | 10,50 | prints 129/136 |

Mínimos de estoque (status BAIXO/OK — paridade print 088, valores da Prisma,
**[ESTIMADO]** para a Toledo até validar):

| Bobina | min_bobinas | min_kg |
|--------|-------------|--------|
| Galvalume | 4 | 20.000 |
| Branco | 2 | 10.000 |
| Preta | 1 | 5.000 |
| Cerâmica | 1 | 4.000 |
| Amadeirado claro | 3 | 12.000 |
| Demais | 1 **[ESTIMADO]** | 4.000 **[ESTIMADO]** |

> Print 088 mostra peso médio de bobina entre ~4.300 e ~7.800 kg — útil para a
> Fase 4 (BOBINA física), não entra na Fase 1.

### 3.2 Isolantes (unidade `un` = 1 chapa/m², como no original)

| nome | custo_referencia (R$/un) | peso_kg_por_unidade | Fonte custo / obs. peso |
|------|--------------------------|---------------------|--------------------------|
| EPS (isopor) Trapézio de 30 | 8,50 | 0,40 **[ESTIMADO]** | print 129 · EPS ~13 kg/m³ × 0,03 m³ |
| EPS (isopor) Trapézio de 50 | 14,46 | 0,65 **[ESTIMADO]** | print 129 · idem × 0,05 m³ |
| EPS (isopor) Bandeja de 30 | 16,55 | 0,40 **[ESTIMADO]** | print 129 |
| EPS (isopor) Bandeja de 50 | 21,68 | 0,65 **[ESTIMADO]** | print 129 |
| PIR Trapézio de 30 | 28,00 **[ESTIMADO]** | 1,20 **[ESTIMADO]** | existe na receita (print 138); custo não visível · PIR ~38 kg/m³ |

> Pesos de isolante são **estimativas por densidade** (EPS telhado ~12–15 kg/m³,
> PIR ~35–42 kg/m³). Impactam só o peso de carga (Fase 3) — validar com uma
> pesagem real na implantação (teste de ouro do PLANO 4.3).
> ⚠️ A doc cita "EPS Trapézio de 30 **Lux**" e "Bobina **Hidráulica**" como
> leituras incertas de prints antigos — não entram no seed; confirmar se existem.

### 3.3 Cola e filme

| nome | categoria | unidade | custo_referencia | peso_kg_por_unidade |
|------|-----------|---------|------------------|---------------------|
| Cola PU | `COLA` | kg | 23,55 (prints 129/136) | 1,0 |
| Filme plástico | `FILME` | m² | 1,00 **[ESTIMADO]** | 0,03 **[ESTIMADO]** |

> Filme plástico existe no original como item de variante ("variante com filme"
> — box de ajuda, print 137). Não apareceu com custo legível em nenhum print.

---

## 4. Receitas BOM (espelho dos prints 137–142 — RASCUNHO A VALIDAR)

Regra do schema: 1 receita por produto (`toledo_receitas.produto_id` unique);
base em `toledo_receita_base_itens` (com `papel` = face), variantes em
`toledo_receita_variantes` (+ itens). Quantidades sempre **por m²**.

### R-P4 — Telha Sanduíche Trapézio (prints 137–138, confirmado em áudio 15:15)

| BASE | qtd_por_m2 | papel |
|------|-----------|-------|
| Bobina aço galvalume | 3,7 kg | `FACE_SUPERIOR` |
| Cola PU | 0,15 kg | — |
| Bobina aço galvalume | 3,7 kg | `FACE_INFERIOR` |

| VARIANTE | tipo_isolante | espessura_mm | itens |
|----------|---------------|--------------|-------|
| EPS 30 MM | EPS TRAPEZIO | 30 | EPS Trapézio de 30 × 1 |
| EPS 50 MM | EPS TRAPEZIO | 50 | EPS Trapézio de 50 × 1 |
| PIR 30 MM | PIR | 30 | PIR Trapézio de 30 × 1 |

### R-P5 — Telha Semi Sanduíche (prints 139–140)

| BASE | qtd_por_m2 | papel |
|------|-----------|-------|
| Bobina aço galvalume | 3,7 kg | `FACE_SUPERIOR` |
| Cola PU | **0,1 kg** (menos cola: 1 face) | — |

| VARIANTE | tipo_isolante | espessura_mm | itens |
|----------|---------------|--------------|-------|
| EPS 30 MM | EPS TRAPEZIO | 30 | EPS Trapézio de 30 × 1 |
| EPS 50 MM | EPS TRAPEZIO | 50 | EPS Trapézio de 50 × 1 |
| EPS 30 MM - LISO | EPS BANDEJA | 30 | EPS Bandeja de 30 × 1 |
| EPS 50 MM - LISO | EPS BANDEJA | 50 | EPS Bandeja de 50 × 1 |

### R-P6 — Telha Forro Aço (print 141, no original "TELHA FORRO AÇO BRANCO")

| BASE | qtd_por_m2 | papel |
|------|-----------|-------|
| Bobina aço galvalume | 3,7 kg | `FACE_SUPERIOR` |
| Bobina aço galvalume¹ | 3,7 kg | `FACE_INFERIOR` |
| Cola PU | 0,15 kg | — |

| VARIANTE | tipo_isolante | espessura_mm | itens |
|----------|---------------|--------------|-------|
| EPS 30 MM | EPS BANDEJA | 30 | EPS Bandeja de 30 × 1 |
| EPS 50 MM | EPS BANDEJA | 50 | EPS Bandeja de 50 × 1 |

¹ No original a base já traz a bobina da cor (branca no print 141). Na proposta
de produto único (§2), a base fica galvalume e a **cor do item substitui a
`FACE_INFERIOR`** via mapa de pintura — mesma mecânica, uma receita só.

### R-P1/P2/P3 — Trapézio 25 / 40 / 100 (simples — NÃO existe no material-fonte)

| BASE | qtd_por_m2 | papel |
|------|-----------|-------|
| Bobina aço galvalume | TP25/TP40: 4,4 kg **[ESTIMADO]** · TP100: 5,2 kg **[ESTIMADO]** | `FACE_SUPERIOR`² |

Sem variantes de isolante (a auditoria do original mostra "Simples (sem
isolante)" — print 131; no nosso modelo = item sem `isolante`, `explodirReceita`
usa só a base).

² Marcar a face mesmo em telha simples permite `PINTURA SUPERIOR <cor>` em
trapézio pintado (caso real: "TELHA GALVALUME SIMPLES [PRETO]" no Kanban do
original). O 3,7 kg/m² da Prisma sugere chapa 0,43 mm; os 4,4/5,2 são chute
para 0,50 mm + perfil (quanto mais alta a onda, mais chapa por m² útil) —
**validar espessura de chapa e consumo real com a Toledo** (§8).

### Substituições (já implementadas em `receita.ts` — só conferência)

- `PINTURA SUPERIOR <cor>` → troca material da `FACE_SUPERIOR` pelo do mapa (§5).
- `PINTURA INFERIOR <cor>` → idem `FACE_INFERIOR`.
- `PINTURA ELETROSTÁTICA` → **ignora** (cor no próprio aço — box de ajuda print
  137; auditoria print 131 mostra "EPS 30mm ⚡ Eletrostática CINZA 7024", ou
  seja, cor RAL registrada sem trocar bobina).
- `FILME` → seleciona variante que contenha material categoria `FILME`.
  **[DECIDIR]** quais produtos ganham variantes "com filme" no seed (no original
  cria-se a variante duplicada com o item Filme plástico; nenhum print mostra
  uma cadastrada).

**Seleção de variante (como o original casa isolante → variante).** Box de ajuda
do print 136b, literal: *"Quando o sistema processa um pedido finalizado, ele
tenta casar pela **palavra do isolante** (TRAPEZIO/LISO/BANDEJA/PIR) e pela
**espessura** (30, 50). Soma base + variante."* No Toledo OS o item do pedido já
traz `isolante_tipo` + `isolante_espessura_mm` estruturados (match exato contra
`toledo_receita_variantes`); as palavras-chave TRAPEZIO/LISO/BANDEJA/PIR só
sobrevivem no **importador de PDF ponte** (PLANO 3.8), com a mesma bateria de
testes da explosão de receita. Atenção ao sinônimo do original: variante
"`- LISO`" no nome = tipo `EPS BANDEJA` (print 140).

---

## 5. Mapa cor→bobina (`toledo_materiais_pintura` — RASCUNHO A VALIDAR)

Proposta: registrar **as duas faces para toda cor** (o custo de sobrar linha é
zero; faltar linha = `ErroReceita MATERIAL_PINTURA_NAO_ENCONTRADO` na venda).

| cor | FACE_SUPERIOR → material | FACE_INFERIOR → material |
|-----|--------------------------|--------------------------|
| BRANCO | Bobina aço pintado branco | Bobina aço pintado branco |
| PRETO | Bobina aço pintado preto | Bobina aço pintado preto |
| CERAMICA | Bobina Cerâmica | Bobina Cerâmica |
| AMADEIRADO CLARO | Bobina aço amadeirado claro | Bobina aço amadeirado claro |
| AMADEIRADO ESCURO | Bobina aço amadeirado escuro 3D | Bobina aço amadeirado escuro 3D |
| AMADEIRADO RUSTICO | Bobina aço amadeirado rústico | Bobina aço amadeirado rústico |

> Chave de cor ≠ nome do material: no print 136 o select "COR (PINTURA)" da
> bobina escura é **AMADEIRADO ESCURO** (sem "3D" — o "3D" é acabamento, fica só
> no nome do material). A cor é a chave de match; o material carrega o nome real.

Convenção: `cor` gravada **MAIÚSCULA sem acento** (chave de match vinda da
calculadora e do importador de PDF — "CERÂMICA" no PDF normaliza p/ "CERAMICA").
**[A VALIDAR]** quais cores a Toledo realmente estoca (amadeirados são o forte
da Prisma; a Toledo pode ter outro mix — ex.: só branco/cerâmica/galvalume).

---

## 6. Máquinas genéricas (`toledo_maquinas` — tudo [ESTIMADO], validar na implantação)

A Toledo tem **várias máquinas** e troca bobina no meio (PLANO 0.1). Para a
Fase 1 basta um seed genérico que permita distribuir OPs (PLANO 3.2) e alimentar
o farol de prazo (fila m² ÷ `capacidade_m2_dia`):

| nome | tipos_produto | largura_bobina_aceita | capacidade_m2_dia |
|------|---------------|------------------------|-------------------|
| Perfiladeira Trapézio 25/40 | `{TRAPEZIO_25, TRAPEZIO_40}` | 1,20 m **[ESTIMADO]** | 800 **[ESTIMADO]** |
| Perfiladeira Trapézio 100 | `{TRAPEZIO_100}` | 1,20 m **[ESTIMADO]** | 600 **[ESTIMADO]** |
| Linha Sanduíche/Forro | `{SANDUICHE, FORRO}` | 1,20 m **[ESTIMADO]** | 500 **[ESTIMADO]** |

Perguntar na implantação: quantas máquinas reais, quais perfis cada uma roda,
capacidade média real (m²/dia) — a resposta calibra a previsão de data (3.5).

---

## 7. Telas do módulo Catálogo (Fase 1 — paridade prints 136–142 + 088)

Rota `src/app/painel/catalogo/` (papel `admin`; leitura para `pcp`):

1. **Materiais** — tabela (nome, categoria, unidade, custo ref./médio, peso/un,
   estoque atual, mínimos, status `BAIXO/OK` como `Badge`) + form criar/editar.
   Status = `estoque_atual < min_kg` (bobina/cola) ou `< min_bobinas` — paridade
   print 088. Peso/un obrigatório se o material estiver em alguma receita.
2. **Produtos** — tabela + form com atributos (cores, isolantes) editáveis.
3. **Composição por Tipo (receitas)** — clone funcional dos prints 137–142:
   BASE (material, qtd/m², select de papel/face) + VARIANTES (nome, tipo,
   espessura, itens) + botão "Salvar tudo deste tipo". Reaproveitar o box de
   ajuda azul do original (FILME / PINTURA) como texto de UI — é documentação
   que o cliente já conhece.
4. **Pintura (mapa cor→bobina)** — tabela simples cor × face × material.
5. **Máquinas** — tabela + form.

Validações de domínio (mensagens em português no topo do form):
- Variante duplicada (mesmo `tipo_isolante` + `espessura_mm`) → bloquear.
- Receita sem item `FACE_SUPERIOR` num produto com pintura habilitada → alerta.
- Material em receita sem `peso_kg_por_unidade` → bloquear salvamento (ErroPeso
  estourararia na Fase 3).
- Toda mutação: `auditar()`; sem transição de status neste módulo.

---

## 8. Perguntas abertas ao cliente (copiar para `DECISOES.md`)

1. Catálogo real: só Trapézio 100/25/40 + sanduíche + forro? Existe ondulada,
   Trapézio em chapa 0,43 e 0,50, forro PVC…?
2. **Largura útil real de cada perfil** (TP25/TP40/TP100) e do sanduíche/forro
   — os 0,98/0,92 são chute; o golden test só cobre forro (1,00).
3. Comprimento máximo por produto (limite de fabricação — o limite de frota é
   outro, vem do cadastro de veículos).
4. Espessuras de chapa vendidas e **kg de aço por m² por perfil** (o 3,7 da
   Prisma vale para a Toledo?).
5. Cores de bobina estocadas na Toledo (mix pode diferir do da Prisma).
6. Isolantes: EPS 30/50 só? Tem 100 mm? PIR entra mesmo? Fornecedor entrega
   por chapa de 1 m² (unidade `un` como no original) ou por m³?
7. Consumo de cola real (0,15 / 0,10 kg/m² da Prisma confere?).
8. Filme plástico: usam? Em quais produtos?
9. Forro: produto único com cor (proposta §2) ou um produto por cor (paridade)?
10. Máquinas: quantas, quais perfis, capacidade m²/dia, largura de bobina.
11. Mínimos de estoque por bobina (para o status BAIXO/OK).
12. Custos iniciais reais (R$/kg e R$/un) para `custo_referencia`.

---

## 9. Critérios de aceite da spec

- [ ] Seed insere P1–P6, materiais §3, receitas §4, mapa §5, máquinas §6 sem
      violar constraints do `001_nucleo.sql`.
- [ ] `explodirReceita` + seed reproduzem o consumo do original: 1 m² de
      sanduíche EPS 30 = 7,4 kg galvalume + 0,15 kg cola + 1 un EPS Trapézio 30.
- [ ] Golden test de área segue verde: 06 × 4,85 (largura 1,00) = 29,10 m².
- [ ] Peso: 1 m² sanduíche EPS 30 ≈ 7,4 + 0,15 + 0,40 = **7,95 kg/m²**
      [ESTIMADO] — validar contra pesagem real na implantação.
- [ ] Toda linha [ESTIMADO] revisada com o cliente antes do go-live da Fase 1.
