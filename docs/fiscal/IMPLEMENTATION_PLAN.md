# Plano de Implementação — Fiscal

## Onde estamos

**Fase 0 — Diagnóstico: concluída.** Repositório analisado, arquitetura mapeada,
riscos levantados, documentação inicial criada. Nenhuma linha de código fiscal
escrita, nenhuma migration aplicada. É exatamente o que a §32 do prompt manda.

## Regra que atravessa todas as fases

> Nenhuma fase avança com pendência **⛔ bloqueante** aberta em
> [FISCAL_DECISIONS_PENDING.md](./FISCAL_DECISIONS_PENDING.md).

Hoje há 5 bloqueantes abertas (PEND-001 a 004, 010, 020). Em termos práticos:
**a Fase 1 pode começar; a Fase 3 não pode nem ser planejada em detalhe.**

---

## Fase 1 — Fundação fiscal

**Objetivo:** o sistema passa a saber quem é a empresa e o que é cada produto,
fiscalmente.

- [ ] Migration: empresas, estabelecimentos, séries, participantes, produtos fiscais
- [ ] Migration: naturezas de operação, regras, resultados de regra
- [ ] Domínio: `src/domain/fiscal/decimal.ts` — política decimal antes de qualquer conta
- [ ] Telas de cadastro (padrão `/painel/fiscal/*`), com permissão por tela
- [ ] Auditoria em todo cadastro fiscal
- [ ] Testes do domínio

**Aceite:** cadastrar empresa, estabelecimento, participante e produto com NCM;
tudo auditado; zero regra fiscal hardcoded.

**Depende de:** PEND-001, 002, 010.

---

## Fase 2 — Entrada fiscal

**Objetivo:** a nota do fornecedor entra pelo XML, não pela digitação.

- [ ] Upload e importação em lote de XML; validação de schema e chave; duplicidade
- [ ] Armazenar XML original + hash — **nunca alterado**
- [ ] De-para de produto com **aprovação humana**
- [ ] Conferência em 3 níveis (comercial, física, fiscal), configurável
- [ ] Entrada em estoque com proprietário e custo
- [ ] Geração de título a pagar
- [ ] Créditos em estado `SUGERIDO` — nunca apropriados automaticamente

**Aceite:** XML de fornecedor real (homologação) entra, vira estoque e título,
com crédito aguardando análise.

**Depende de:** Fase 1 + PEND-030.

---

## Fase 3 — Emissão de NF-e

⛔ **Não detalhar antes de PEND-001, 003, 004 e 020 resolvidas.**

- [ ] Pré-nota a partir do pedido liberado
- [ ] Motor tributário completo com memória de cálculo
- [ ] XML + validação XSD + assinatura A1
- [ ] Transmissão em **homologação** primeiro, sempre
- [ ] DANFE, eventos (cancelamento, CC-e, inutilização), contingência

**Aceite:** nota autorizada em homologação, com DANFE conferido pelo contador.

---

## Fase 4 — Industrialização
Material próprio × de terceiro; remessa e retorno; conta-corrente por
participante; perdas, retalhos e sucata; rastreabilidade ponta a ponta.

## Fase 5 — Apuração
Livros, créditos, débitos, ajustes, períodos com fechamento formal, SPED.

## Fase 6 — Auditoria e inteligência
Dashboards fiscais, cruzamentos, alertas, reconciliação.

---

## Primeira entrega funcional (prompt §30)

Cadastrar empresa → estabelecimento → participante → produto com dados fiscais →
natureza → regra → importar XML → validar → identificar fornecedor → relacionar
produtos → conferir → aprovar → estoque → contas a pagar → auditoria.

> **Emissão real em produção só depois disso estar estável.**

## Riscos

| Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|
| Float em cálculo tributário | **alta** (é o estado atual) | rejeição de NF-e | decimal no motor, Fase 1 |
| NCM errado por dedução | alta se ninguém validar | autuação | PEND-010, contador valida |
| Documento fiscal apagado | baixa | irrecuperável | proteção no banco |
| Certificado vazando | baixa | gravíssimo | ver SECURITY.md |
| Numeração duplicada | média | rejeição | série com controle transacional |
| Reforma tributária | **certa** | reescrita se mal modelado | vigência por data desde o dia 1 |
