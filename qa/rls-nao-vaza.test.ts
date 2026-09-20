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

/**
 * 🔴 A ÚNICA EXCEÇÃO: o conteúdo do SITE institucional.
 *
 * `toledo_site_*` é o que está publicado em toledometais.com.br — produto, case,
 * depoimento, post, cor, foto. O site lê com a chave pública (server-side, ISR)
 * e a política entrega SÓ a linha `ativo`; rascunho e produto desativado ficam
 * de fora, e `toledo_site_segredos` e `toledo_site_editores` não têm política
 * nenhuma (ninguém lê de fora).
 *
 * Esconder esses registros seria esconder o próprio site. O que este arquivo
 * cobra deles está no teste de baixo: a política NÃO pode ser `true` em tabela
 * que tenha rascunho.
 */
const CONTEUDO_PUBLICO_DO_SITE = [
  'toledo_site_cases',
  'toledo_site_case_fotos',
  'toledo_site_config',
  'toledo_site_cores',
  'toledo_site_depoimentos',
  'toledo_site_instagram_posts',
  'toledo_site_posts',
  'toledo_site_produto_fotos',
  'toledo_site_produtos',
]

/** Nestas duas, TODA linha é pública: config do site e post do Instagram. */
const PUBLICO_INTEIRO = ['toledo_site_config', 'toledo_site_instagram_posts']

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
      if (Array.isArray(corpo) && corpo.length > 0 && !CONTEUDO_PUBLICO_DO_SITE.includes(t)) vazando.push(t)
    }
    // eslint-disable-next-line no-console
    console.log(`\n  🔒 ${tabelas.length} tabelas testadas com a chave pública · ${vazando.length} vazando\n`)
    expect(vazando, 'estas tabelas entregam dado para qualquer um com a chave do navegador').toEqual([])
  })

  it('🔴 o RH continua fechado — é onde entram CPF, salário e ponto', async () => {
    // Estavam as OITO com RLS desligada até 20/09/2026 (migration 084). Só a
    // `config` aparecia na varredura acima, porque as outras estão vazias — e
    // tabela vazia sem RLS é bomba de efeito retardado: cala até o dia em que
    // alguém importa o primeiro funcionário.
    const rh = tabelas.filter((t) => t.startsWith('toledo_rh_'))
    expect(rh.length, 'nenhuma tabela de RH na lista — a varredura não olhou o RH').toBeGreaterThanOrEqual(8)
    const abertas: string[] = []
    for (const t of rh) {
      const r = await fetch(`${URL_BASE}/${t}?select=*&limit=1`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } })
      if (!r.ok) continue
      const corpo = (await r.json()) as unknown
      if (Array.isArray(corpo) && corpo.length > 0) abertas.push(t)
    }
    expect(abertas, 'tabela de RH respondendo para a chave pública').toEqual([])
  })

  it('🔴 no site, a chave pública só alcança o que está ATIVO — rascunho não', async () => {
    // A exceção do site é conteúdo publicado. O que não pode é a política ser
    // `true` numa tabela que tem rascunho: aí o produto desativado e o post não
    // publicado sairiam junto, e o concorrente leria o lançamento antes da loja.
    const r = await fetch(`${URL_BASE}/rpc/tabelas_toledo`, {
      method: 'POST',
      headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
      body: '{}',
    })
    expect(r.ok).toBe(true)
    const politicas = await fetch(`${URL_BASE}/rpc/politicas_select_anon`, {
      method: 'POST',
      headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
      body: '{}',
    })
    // 🔴 OLHA A POLÍTICA, NÃO O DADO. Hoje não existe produto desativado nem post
    // em rascunho no site — conferir "nenhuma linha inativa voltou" passaria sem
    // exercitar nada. A RPC (migration 085) mostra a regra que vale.
    if (politicas.ok) {
      const linhas = (await politicas.json()) as { tabela: string; usando: string }[]
      const doSite = linhas.filter((l) => CONTEUDO_PUBLICO_DO_SITE.includes(l.tabela))
      // eslint-disable-next-line no-console
      console.log(`  🔎 ${doSite.length} políticas de leitura pública no site conferidas`)
      expect(doSite.length, 'a RPC não devolveu as políticas do site — a checagem ficaria vazia').toBeGreaterThanOrEqual(7)
      const soltas = doSite
        .filter((l) => !PUBLICO_INTEIRO.includes(l.tabela))
        .filter((l) => String(l.usando).trim() === 'true')
        .map((l) => l.tabela)
      expect(soltas, 'política `true` em tabela do site que tem rascunho').toEqual([])
      return
    }
    // Sem a RPC: confere pelo dado — nenhuma linha inativa pode voltar.
    for (const t of ['toledo_site_produtos', 'toledo_site_posts', 'toledo_site_cases', 'toledo_site_depoimentos', 'toledo_site_cores']) {
      const inativas = await fetch(`${URL_BASE}/${t}?select=id&ativo=is.false&limit=1`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } })
      if (!inativas.ok) continue
      expect((await inativas.json()) as unknown[], `${t}: linha inativa alcançável pela chave pública`).toEqual([])
    }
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
