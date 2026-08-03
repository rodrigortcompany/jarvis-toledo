# Pendências Fiscais — decisões que o sistema NÃO pode tomar sozinho

> Toda linha aqui é uma decisão que depende da operação real da Toledo e precisa
> de **validação do contador ou do setor fiscal**. Enquanto estiver aberta, o
> código não assume nada: ou bloqueia, ou pede parametrização.
>
> **Este arquivo é o contrato do "No Invention".** Se uma regra fiscal aparecer
> no sistema sem estar aqui resolvida ou em tabela oficial, é bug.

**Legenda:** ⛔ bloqueante (trava a fase) · ⚠️ importante · 📋 parametrização

---

## BLOQUEANTES — sem isso não existe emissão

### PEND-001 ⛔ Identificação da empresa
Não existe no sistema: **CNPJ, Inscrição Estadual, Inscrição Municipal, CNAE
principal, UF, endereço fiscal completo, regime tributário**.

- **Impacto:** nenhuma NF-e pode ser emitida; nenhuma regra de ICMS pode ser
  escolhida (interno × interestadual depende da UF de origem).
- **Quem responde:** contador + Kaique.
- **O que preciso:** ficha cadastral completa da empresa, e se há mais de um
  estabelecimento (matriz/filial), cada um com seu CNPJ e IE.

### PEND-002 ⛔ Regime tributário
O prompt mestre diz **Lucro Real**. Isso não está confirmado por documento.

- **Impacto:** define se PIS/COFINS é cumulativo ou não-cumulativo, se há crédito,
  e muda o CST de praticamente toda operação.
- **Risco de errar:** apuração inteira errada, com recolhimento a menor ou a maior.

### PEND-003 ⛔ Certificado digital A1
Não há certificado, nem definição de onde ficará armazenado.

- **Impacto:** sem assinatura não há autorização.
- **Ver:** [SECURITY.md](./SECURITY.md) — certificado **nunca** entra no repositório.

### PEND-004 ⛔ Série e numeração de NF-e
- Qual série? Numeração já usada no ERP antigo? A partir de qual número continuar?
- **Impacto:** duplicidade de número é rejeição e transtorno com o fisco.

---

## NCM, CEST e classificação — por produto

### PEND-010 ⛔ NCM de cada produto e matéria-prima
Nenhum produto ou material tem NCM hoje.

- **Não vou inventar.** NCM de telha, bobina, perfil, tubo, sucata e retalho tem
  que vir da classificação que a Toledo já usa nas notas atuais.
- **Caminho mais barato:** extrair dos XMLs de compra e das notas de venda do ERP
  antigo, e o contador valida.
- **Atenção (regra do prompt, §10):** o NCM da matéria-prima **não vira**
  automaticamente o NCM do produto industrializado. Chapa comprada, peça cortada,
  peça dobrada e telha são produtos diferentes, com classificações diferentes.

### PEND-011 ⚠️ CEST e ICMS-ST
Telha metálica entra em substituição tributária na UF da Toledo?

- **Impacto:** muda base, alíquota, campos da NF-e e o preço final.
- **Depende de:** UF (PEND-001) e do convênio vigente.

### PEND-012 ⚠️ Origem da mercadoria (0 a 8)
Nacional, importada direta, importada adquirida no mercado interno, conteúdo de
importação… Cada bobina tem uma origem, e isso vai no CST.

---

## Operações — CFOP e natureza

### PEND-020 ⛔ Mapa de naturezas de operação
Preciso da lista real de operações que a Toledo faz, e o CFOP que ela usa hoje em
cada uma. Levantamento inicial pela operação observada no sistema:

| Operação | Existe hoje? | CFOP | CST |
|---|---|---|---|
| Venda de produção própria — dentro do estado | ✅ o grosso | ⛔ | ⛔ |
| Venda de produção própria — fora do estado | ✅ | ⛔ | ⛔ |
| Revenda de mercadoria | ⚠️ confirmar | ⛔ | ⛔ |
| Venda a consumidor final não contribuinte | ✅ (pessoa física) | ⛔ | ⛔ |
| Remessa para industrialização | ⚠️ confirmar | ⛔ | ⛔ |
| Retorno de industrialização | ⚠️ confirmar | ⛔ | ⛔ |
| Industrialização por encomenda (para cliente) | ✅ (telha sob medida) | ⛔ | ⛔ |
| Devolução de venda | ✅ acontece | ⛔ | ⛔ |
| Compra de matéria-prima | ✅ | ⛔ | ⛔ |
| Compra de uso e consumo | ✅ | ⛔ | ⛔ |
| Compra de ativo | ⚠️ | ⛔ | ⛔ |
| Venda de sucata / retalho | ✅ gera sucata | ⛔ | ⛔ |
| Transferência entre estabelecimentos | ⚠️ depende de PEND-001 | ⛔ | ⛔ |

> **A telha sob medida é o ponto mais delicado.** A Toledo fabrica conforme a
> medida do cliente. Isso é *venda de produção própria* ou *industrialização por
> encomenda*? A resposta muda CFOP, IPI e a incidência. **Precisa do contador.**

### PEND-021 ⚠️ IPI
A Toledo é contribuinte de IPI? Qual enquadramento e alíquota TIPI por NCM?

- **Impacto:** industrialização gera IPI; a alíquota vem da TIPI por NCM, e o
  enquadramento (isento, não tributado, suspenso) é decisão fiscal.

### PEND-022 ⚠️ DIFAL e FCP
Venda interestadual a consumidor final não contribuinte gera DIFAL e,
dependendo da UF de destino, FCP.

- **Impacto:** valor a recolher e campos obrigatórios na NF-e.

---

## Créditos

### PEND-030 ⚠️ Política de crédito
Imposto destacado na nota de entrada **não é** crédito automático (regra do
prompt, §14). Preciso saber, por tipo de item:

| Tipo de item | Credita ICMS? | IPI? | PIS/COFINS? |
|---|---|---|---|
| Matéria-prima (bobina) | ⛔ | ⛔ | ⛔ |
| Uso e consumo | ⛔ | ⛔ | ⛔ |
| Ativo imobilizado (CIAP) | ⛔ | ⛔ | ⛔ |
| Energia elétrica | ⛔ | ⛔ | ⛔ |
| Frete sobre compra | ⛔ | ⛔ | ⛔ |

---

## Reforma tributária

### PEND-040 📋 IBS / CBS / Imposto Seletivo
O sistema tem que **coexistir**, não substituir (regra do prompt, §22).

- Nenhuma alíquota de IBS/CBS será escrita no código.
- A regra tributária já nasce com **vigência por data de fato gerador**, para que
  a transição seja parametrização e não reescrita.

---

## Operacionais

### PEND-050 ⚠️ Unidade tributável × unidade de venda
A Toledo vende telha por **metro linear**. A NF-e exige unidade comercial e
unidade tributável, e o SPED trabalha com a unidade do cadastro.

- Metro linear é a unidade tributável, ou converte para peça/kg/m²?
- **Impacto:** quantidade na NF-e, no SPED e no inventário.
- **Nota:** o sistema já calcula m², metro linear e kg — a conversão existe. O que
  falta é **decidir qual vai no documento**.

### PEND-051 ⚠️ Pingadeira e remonte na NF-e
A pingadeira já entra no metro cobrado (5,00 m + 3 cm = 5,03 m). Na nota, isso
aparece como quantidade de 5,03 m, ou como item separado?

### PEND-052 ⚠️ Sucata e retalho
São produtos com NCM próprio e movimentam estoque. Hoje o sistema não os
cadastra. A venda de sucata tem tratamento fiscal específico.

---

## Registro de resolução

| ID | Resolvido em | Por quem | Decisão |
|---|---|---|---|
| — | — | — | *(nenhuma pendência resolvida até agora)* |
