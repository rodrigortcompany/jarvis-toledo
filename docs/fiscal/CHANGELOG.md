# Changelog — Módulo Fiscal

Formato: o que mudou, quando, por quê.

---

## [Fase 0] — 2026-08-03 — Diagnóstico e planejamento

**Feito**
- Análise completa do repositório antes de qualquer alteração (prompt §32)
- Criados os 16 documentos de arquitetura e planejamento em `docs/fiscal/`
- Levantadas as pendências fiscais em `FISCAL_DECISIONS_PENDING.md` (5 bloqueantes)
- Documentadas as áreas da empresa em `docs/areas/`
- Publicada a documentação dentro do sistema (`/painel/documentacao`)

**Não feito, de propósito**
- Nenhuma migration criada ou aplicada
- Nenhum código fiscal escrito
- Nenhuma integração com SEFAZ
- Nenhuma regra tributária definida

**Achados que mudam decisão**
1. Valores monetários em `number` (float64) — insuficiente para tributário
2. Imutabilidade fiscal depende só de código; RLS ligada sem policy
3. Não existe conceito de empresa nem de estabelecimento
4. Produto, material e cliente não têm dado fiscal nenhum

**Próxima etapa**
Fase 1 — Fundação fiscal. Depende de PEND-001, 002 e 010.
