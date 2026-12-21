# Toledo OS

Sistema Toledo Metais — `COMERCIAL (CRM) → PCP (PRODUÇÃO) → LOGÍSTICA (ENTREGAS)`.

- **Plano mestre:** `docs/PLANO.md` (fonte da verdade; material-fonte no SSD `Toledo Metais/PRINT DO SISTEMA/`)
- **Decisões/ADRs:** `DECISOES.md` · **Fora do plano:** `IDEIAS_FUTURAS.md`
- **Stack:** Next.js 15 (App Router) + Supabase (compartilhado por ora, ADR-002) + Vercel
- **Domínio futuro:** toledo.rtcompany.com.br (ainda NÃO apontar)

## Dev

```bash
npm install
cp .env.example .env.local   # preencher as 3 envs
npm test                      # golden tests do domínio
npm run dev
```

## Migrations

SQL versionado em `supabase/migrations/`, aplicado via Supabase MCP
(`apply_migration`) no banco do Toledo (FRIA primeiro, QUENTE depois do "aprovei"). Nunca editar migration
aplicada; criar a próxima.

## Deploy (runbook — padrão ClinicaOS, deploy de cópia sem .git)

```bash
SRC=/Users/rodrigo/Developer/JarvisOS/apps/toledo
TMP=$(mktemp -d)/toledo && mkdir -p $TMP
rsync -a --exclude node_modules --exclude .next --exclude .git "$SRC/" "$TMP/"
cp -r "$SRC/.vercel" "$TMP/" 2>/dev/null || true   # mantém o link do projeto
cd $TMP && npx vercel deploy --prod --yes --archive=tgz \
  --token=<VERCEL_TOKEN> --scope=rt-companys-projects
```

Envs no Vercel: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`.

Luís IA (ver `docs/LUIS.md`): `OPENAI_API_KEY` (ativa o Luís e a transcrição de áudio) e
`LUIS_MODELO` (padrão `gpt-4.1-mini`).
Sem `OPENAI_API_KEY` o Luís aparece e degrada com elegância ("ainda não fui ativado").
