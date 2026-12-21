// Aplica um arquivo .sql SOMENTE no banco FRIA (teste), usando a chave do .env.local.
// Uso: node scripts/fria-migration.mjs supabase/migrations/NNN_nome.sql
import { readFileSync } from 'node:fs'

const REF_FRIA = 'lngvvbhzzsjoxxmsskvd'
const arquivo = process.argv[2]
if (!arquivo) { console.error('Informe o arquivo .sql'); process.exit(1) }

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const url = env.NEXT_PUBLIC_SUPABASE_URL ?? ''
if (!url.includes(REF_FRIA)) {
  console.error('BLOQUEADO: o .env.local nao aponta para a base FRIA. Nada foi aplicado.')
  process.exit(1)
}

const sql = readFileSync(arquivo, 'utf8')
const resp = await fetch(`${url}/rest/v1/rpc/toledo_dev_exec_sql`, {
  method: 'POST',
  headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ p_sql: sql }),
})
const texto = await resp.text()
if (!resp.ok) { console.error(`ERRO ${resp.status}: ${texto}`); process.exit(1) }
console.log(`Aplicado na FRIA: ${arquivo}`)
