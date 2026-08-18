/**
 * 🔴 NENHUMA TABELA PODE SER LIDA PELA CHAVE PÚBLICA.
 *
 * Auditoria de 17/08/2026, a pedido do Rodrigo: "não pode vazar NADA".
 *
 * O que foi encontrado naquele dia: DEZ tabelas sem RLS, todas respondendo
 * HTTP 200 com dado para a `anon key` — a chave que vai no bundle do navegador
 * e que qualquer pessoa lê abrindo o DevTools. Entre elas, `toledo_integracoes`,
 * que guarda o TOKEN DA API4COM: quem pegasse podia fazer ligação pela conta da
 * Toledo. E as margens de lucro por tipo de telha, que são o segredo comercial
 * da fábrica.
 *
 * ⚠️ POR QUE ISSO PASSOU DESPERCEBIDO: o sistema inteiro funciona por
 * service-role no servidor, e service-role IGNORA RLS. Ou seja, a proteção
 * podia estar desligada em metade das tabelas sem que uma única tela quebrasse.
 * Nada no uso diário denuncia o buraco — só uma requisição de fora denuncia.
 *
 * Por isso este teste faz a requisição de fora. Ele não olha configuração: ele
 * TENTA LER, com a chave pública, e exige que não venha dado.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

const URL_BASE = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY

/** Toda tabela do Toledo, direto do catálogo — nada de lista escrita à mão. */
let tabelas: string[] = []

beforeAll(async () => {
  const r = await fetch(`${URL_BASE}/rpc/tabelas_toledo`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: '{}',
  })
  if (r.ok) {
    tabelas = (await r.json()) as string[]
  }
})

describe('nada vaza pela chave pública', () => {
  it('a lista de tabelas veio do banco, não de uma constante', () => {
    // Lista escrita à mão envelhece: a tabela criada amanhã não entraria nela,
    // e é justamente a nova que costuma nascer sem RLS.
    expect(tabelas.length, 'não consegui listar as tabelas — rode a migration 060').toBeGreaterThan(40)
  })

  it('NENHUMA tabela devolve dado para a anon key', async () => {
    const vazando: string[] = []
    for (const t of tabelas) {
      const r = await fetch(`${URL_BASE}/${t}?select=*&limit=1`, {
        headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
      })
      if (!r.ok) continue // 401/403/404 é bloqueio, e bloqueio é o que se quer
      const corpo = (await r.json()) as unknown
      if (Array.isArray(corpo) && corpo.length > 0) vazando.push(t)
    }
    // eslint-disable-next-line no-console
    console.log(`\n  🔒 ${tabelas.length} tabelas testadas com a chave pública · ${vazando.length} vazando\n`)
    expect(vazando, 'estas tabelas entregam dado para qualquer um com a chave do navegador').toEqual([])
  })

  it('e a chave de SERVIÇO continua lendo — o sistema não pode ter quebrado', async () => {
    // O contrapeso do teste acima: se alguém "resolvesse" o vazamento derrubando
    // o acesso do servidor, o painel inteiro pararia e este teste acusaria.
    const r = await fetch(`${URL_BASE}/toledo_pedidos?select=id&limit=1`, {
      headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` },
    })
    expect(r.ok, 'o servidor perdeu acesso ao banco').toBe(true)
  })
})
