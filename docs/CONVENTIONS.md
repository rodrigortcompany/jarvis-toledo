# CONVENTIONS — Toledo OS (obrigatório para todo código novo)

## Arquitetura
- Next.js 15 App Router. Rotas do sistema em `src/app/painel/<modulo>/`.
- **Server actions** por módulo em `src/app/painel/<modulo>/actions.ts` (`'use server'`).
- Regra pura de negócio (cálculo, parser, validação) vai em `src/domain/*.ts` — SEM
  imports de Next/Supabase — com teste colocalizado `*.test.ts` (vitest).
- Acesso a dados SÓ via `src/lib/data.ts`: `db()`, `exigirPapel()`, `auditar()`,
  `registrarEventoStatus()`, `fmtData()`, `fmtNum()`.

## Regras inegociáveis
1. `await exigirPapel('pcp')` no TOPO de toda server action e page restrita
   (admin sempre passa). Papéis: admin, vendedor, pcp, producao, logistica,
   motorista, financeiro.
2. Toda MUTAÇÃO chama `auditar()`. Toda TRANSIÇÃO de status chama
   `registrarEventoStatus()` e valida com `src/domain/status.ts` (gate de
   pagamento: `podeEntrarFilaPCP`). Override sempre com motivo.
3. Tabelas têm prefixo `toledo_` (banco compartilhado — ADR-002).
4. UI 100% em português do chão de fábrica (`docs/PLANO.md` Apêndice A).
5. Componentes de `src/components/ui.tsx` (Card, Badge, Btn, Tabela, Kpi…).
   Tailwind puro. NÃO adicionar libs de UI.
6. **NÃO editar `package.json`** (dep nova = anotar em `IDEIAS_FUTURAS.md` e
   implementar fallback). Exceção já instalada: `unpdf` (extração de texto de PDF).
7. **NÃO rodar `next build`/`next dev`** durante o desenvolvimento paralelo —
   a integração roda o build uma vez no fim. Pode rodar `npx vitest run`.
8. Datas em `America/Sao_Paulo` via `fmtData` (NUNCA `setDate(0)`/aritmética manual).
9. m² é a moeda universal: todo agregado exibe m² (e telhas) — `fmtNum`.
10. Nada fora do plano (`docs/PLANO.md`) sem registrar em `IDEIAS_FUTURAS.md`.
11. Client Components só quando precisa de interação (drag, filtro vivo). O resto
    é Server Component + `<form action>`.

## Padrão de listagem/forms
- Listas: Server Component busca via `db()`, renderiza `Tabela`.
- Criar/editar: `<form action={serverAction}>` + `revalidatePath()`.
- Erros de validação de domínio: lançar/retornar mensagem em português, exibir
  no topo do form.
