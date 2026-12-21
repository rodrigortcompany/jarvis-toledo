# DECISOES.md — Toledo OS

Lista viva. ADRs curtos + perguntas abertas ao cliente (PLANO Parte 7).

## ADR-001 · Stack adaptada para Vercel + Supabase (19/07/2026, Rodrigo)
O PLANO fixava NestJS + Docker + VPS + Caddy. Rodrigo decidiu Vercel + Supabase.
Adaptação (o domínio do plano fica intacto):
- NestJS + React/Vite → **Next.js 15 App Router full-stack** (padrão da casa: RastreIA/ClinicaOS)
- Prisma → **SQL migrations versionadas** (`supabase/migrations/`) aplicadas via MCP
- JWT próprio → **Supabase Auth** + `toledo_profiles.papel` (RBAC no app)
- SSE → refresh 30 s na F1 (como o plano já previa); **Supabase Realtime** na F4
- Puppeteer → **print-view HTML fiel** (F1); arquivo PDF via chromium serverless depois
- Caddy/Docker/backup manual → Vercel + backups gerenciados do Supabase

## ADR-002 · Banco compartilhado com prefixo (19/07/2026, Rodrigo)
Fase de venda: usar o Supabase pago que já existia (compartilhado). Desde 20/12/2026 o Toledo tem banco próprio (`toledo-quente`) e o compartilhado não é mais usado.
**Após aprovação do cliente: migrar para projeto dedicado (US$10/mês).**
- Tabelas prefixadas `toledo_` no schema `public` (não expor schema novo no
  PostgREST do projeto compartilhado — blast radius zero).
- RLS ligado em TUDO sem policies → anon/authenticated não leem nada; todo
  acesso é server-side com service role (padrão jarvis_diagnosticos).
- Migração dedicado: tabelas 1:1, drop do prefixo, script de export/import;
  usuários recriados (time pequeno).

## ADR-003 · Auditoria app-level (19/07/2026)
`toledo_auditoria` escrita pela camada de dados do app (não trigger) na F1.
Trigger genérico é candidato à F4 se houver furo.

## ADR-004 · Luís IA via RAW HTTP (sem SDK), read-only (20/07/2026)
ADENDO A5. Assistente de chat que responde com os DADOS do sistema.
- **Sem `@anthropic-ai/sdk`** — chamada à Messages API por `fetch` nativo, para
  honrar CONVENTIONS 6 (nenhuma dependência nova). Loop de tool-use manual em
  `src/lib/luis/agente.ts`; wire-format documentado (x-api-key, tools, tool_result).
- **Read-only por construção:** as únicas ferramentas (`src/lib/luis/tools.ts`)
  são consultas curadas e parametrizadas — não existe SQL livre nem caminho de
  escrita. v1 = "só leitura + sugestões" (ADENDO). Ações com confirmação = v2.
- **Escopo v1 = dados que já existem** (F1 + F2 CRM): pedidos, OPs, máquinas+status,
  estoque, catálogo, funil, equipe. Logística (veículos/rota/romaneio) NÃO existe
  ainda → as ferramentas de carga/caminhão entram junto com a F3 (o Luís avisa
  com franqueza que essa parte ainda não está no ar em vez de inventar).
- Modelo padrão `claude-opus-4-8`, trocável por env `LUIS_MODELO` (ex.:
  `claude-haiku-4-5` para respostas mais rápidas/baratas) sem mexer no código.
- Gate por papel (pcp/producao/logistica/vendedor/financeiro + admin). Log de
  conversa em `toledo_luis_conversas` (migration 006) best-effort p/ auditoria.
- **Requer `ANTHROPIC_API_KEY` no Vercel** — sem a env, o Luís degrada com
  elegância ("ainda não fui ativado"), sem quebrar nada.

## [DECIDIR COM O CLIENTE] — antes da fase correspondente
- [ ] Coluna EXPEDIÇÃO existe no Kanban? (F1 — leitura incerta nos prints)
- [ ] Pesagem na troca de bobina: obrigatória ou ajuste no fim? (F4)
- [ ] Catálogo completo de produtos + larguras úteis (F1)
- [ ] Capacidades reais da frota (F3)
- [ ] Corredores de entrega (F3)
- [ ] Alçadas de desconto por papel (F2)
- [ ] Telas de RH/EPI ficam para quando? (fora de escopo por ora)
