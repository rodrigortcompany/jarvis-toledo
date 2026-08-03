# Módulo Fiscal — Toledo OS

> **Estado: FASE 0 (diagnóstico e planejamento).** Nada de fiscal foi implementado
> ainda. Este diretório é o contrato do que vai ser construído, e existe para que
> nenhuma regra tributária entre no sistema sem estar escrita, versionada e
> validada por quem responde por ela.

## O que este módulo vai ser

Um módulo que leva a Toledo da **compra da bobina até a NF-e do produto vendido**,
com rastro em relacionamento real — não em campo de observação.

Hoje o Toledo OS já cobre comercial, PCP, produção, estoque, logística e
financeiro. O que falta para fechar o ciclo é a camada fiscal: entrada de XML de
fornecedor, motor tributário, emissão de NF-e, industrialização com material de
terceiros, apuração e SPED.

## Regra de ouro deste módulo

**Nada de regra fiscal inventada.** CFOP, CST, CSOSN, alíquota, redução de base,
benefício, NCM, CEST, ST, DIFAL, FCP, IBS, CBS e Imposto Seletivo **não são
adivinhados pelo sistema nem pelo desenvolvedor**. Cada um deles ou vem de tabela
oficial, ou vem de parametrização feita por quem responde fiscalmente pela
empresa.

Toda dúvida vira linha em [`FISCAL_DECISIONS_PENDING.md`](./FISCAL_DECISIONS_PENDING.md),
com contexto, alternativas e impacto. Nenhuma delas se resolve sozinha no código.

## Mapa dos documentos

| Documento | O que responde |
|---|---|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Como o módulo se encaixa no que já existe, e onde ficam as fronteiras |
| [DOMAIN_MODEL.md](./DOMAIN_MODEL.md) | Os conceitos do negócio fiscal e como se relacionam |
| [DATABASE_MODEL.md](./DATABASE_MODEL.md) | Tabelas propostas, com o porquê de cada uma |
| [TAX_ENGINE.md](./TAX_ENGINE.md) | O motor tributário: entrada, saída, seleção de regra, memória de cálculo |
| [NFE_INTEGRATION.md](./NFE_INTEGRATION.md) | SEFAZ: estados, filas, idempotência, contingência |
| [INDUSTRIALIZATION.md](./INDUSTRIALIZATION.md) | Material próprio × de terceiro × em terceiro; conta-corrente por participante |
| [SECURITY.md](./SECURITY.md) | Certificado digital, segredos, permissões, imutabilidade |
| [AUDIT.md](./AUDIT.md) | O que se registra, como, e o que não pode ser apagado |
| [API.md](./API.md) | Superfície de server actions e rotas do módulo |
| [TEST_PLAN.md](./TEST_PLAN.md) | Casos mínimos e como testar sem tocar na SEFAZ real |
| [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) | Fases 0 a 6, com critério de aceite |
| [MIGRATION_PLAN.md](./MIGRATION_PLAN.md) | Como o dado que já existe entra no mundo fiscal |
| [DOCUMENTATION_REFERENCES.md](./DOCUMENTATION_REFERENCES.md) | Índice da documentação oficial usada |
| [FISCAL_DECISIONS_PENDING.md](./FISCAL_DECISIONS_PENDING.md) | Tudo que depende do contador / setor fiscal |
| [CHANGELOG.md](./CHANGELOG.md) | O que mudou, quando e por quê |

## Contexto da empresa (a confirmar — ver PENDING)

| Item | Valor assumido | Status |
|---|---|---|
| Regime tributário | Lucro Real | ⚠️ do prompt mestre; **confirmar com o contador** |
| Setor | Metalúrgico — telhas, perfis, corte, dobra, perfilação | ✅ confirmado pela operação |
| UF | (não informada) | ⛔ **bloqueante** — define ICMS interno, FCP, ST |
| CNPJ / IE / CNAE | (não informados) | ⛔ **bloqueante** para qualquer emissão |
| Estabelecimentos | (não informados) | ⛔ matriz? filial? |

> ⛔ **Nenhum desses dados existe hoje no banco.** O sistema não tem sequer uma
> tabela de empresa — ver [DATABASE_MODEL.md](./DATABASE_MODEL.md).
