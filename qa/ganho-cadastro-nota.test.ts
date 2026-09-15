/**
 * GANHO COM PAPEL — O CADASTRO DO CLIENTE, COM ESCRITA REAL (Rodrigo, 15/09/2026).
 *
 * "Cadastro do CLIENTE (NOME, endereço, CPF ou CNPJ, Inscrição Estadual (se CNPJ
 * e se tiver), e-mail não é obrigado) se tiver COM PAPEL (NF) aí é obrigatório
 * esses dados." · "Tirar CEP obrigatório, tornar obrigatório se for com NF."
 *
 * Chama as gravações de verdade (`lib/cadastro-do-cliente`), as mesmas que o
 * Ganho (`moverEtapa`) chama depois de validar. O clique fica de fora — a action
 * pede login; a tela está em `formulario-ganho.tela.test.tsx`.
 *
 * Prova, no banco de produção:
 *   1. o cadastro PJ grava tipo, documento sem máscara, inscrição estadual,
 *      e-mail e o endereço da nota = o da entrega;
 *   2. ⚠️ o número do documento NÃO vai para a auditoria;
 *   3. o mesmo endereço não duplica — nem quando vem SEM CEP (venda sem papel);
 *   4. endereço da nota diferente vira linha própria, e gravar o endereço sem
 *      referência não apaga a referência da entrega;
 *   5. a migration 082 recusa "não tem inscrição" junto com um número;
 *   6. o CNPJ que já é de cliente de OUTRA vendedora barra; da mesma, não.
 *
 * Tudo leva `[QA-NOTA]` e é apagado no `afterAll`.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
process.env.NEXT_PUBLIC_SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL
process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY

const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }
const API = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`
async function get(t: string, q: string) {
  const r = await fetch(`${API}/${t}?${q}`, { headers: H })
  if (!r.ok) throw new Error(`GET ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function post(t: string, body: unknown) {
  const r = await fetch(`${API}/${t}`, { method: 'POST', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`POST ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function tentarPatch(t: string, q: string, body: unknown) {
  const r = await fetch(`${API}/${t}?${q}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
  return { ok: r.ok, texto: await r.text() }
}
async function del(t: string, q: string) {
  const r = await fetch(`${API}/${t}?${q}`, { method: 'DELETE', headers: H })
  if (!r.ok) throw new Error(`DELETE ${t}: ${await r.text()}`)
}

const { conflitoDeDocumento, gravarCadastroParaNota, gravarEnderecoDoCliente } = await import('@/lib/cadastro-do-cliente')
const { normalizarCadastroParaNota, validarCadastroParaNota } = await import('@/domain/cadastro-do-cliente')
const { normalizarEndereco, validarEntregaDoGanho } = await import('@/domain/acordo-do-ganho')

// CNPJ de exemplo com dígito certo — não é de empresa real conhecida; o cliente é [QA-NOTA].
const CNPJ = '11.222.333/0001-81'
const ENTREGA = { cep: '13970-000', logradouro: 'Rua das Palmeiras', numero: '120', complemento: 'Galpão 2', bairro: 'Centro', cidade: 'Itapira', uf: 'SP', referencia: 'Portão azul ao lado do mercado' }

let vendedoras: { user_id: string; nome: string }[] = []
let admin = ''
const criados: string[] = []

async function novoCliente(nome: string, dona: string) {
  const [c] = await post('toledo_clientes', { nome: `[QA-NOTA] ${nome}`, telefones: [], vendedor_dono_id: dona })
  criados.push(c.id as string)
  return c.id as string
}

beforeAll(async () => {
  vendedoras = (await get('toledo_profiles', 'select=user_id,nome&papel=eq.vendedor&ativo=eq.true&order=nome&limit=2')) as typeof vendedoras
  const [a] = await get('toledo_profiles', 'select=user_id&papel=eq.admin&ativo=eq.true&limit=1')
  admin = a.user_id as string
  expect(vendedoras.length).toBe(2)
})

afterAll(async () => {
  if (criados.length) {
    const ids = criados.join(',')
    await del('toledo_auditoria', `entidade_id=in.(${ids})`)
    await del('toledo_clientes', `id=in.(${ids})`)
  }
  const sobra = await get('toledo_clientes', 'select=id&nome=like.%5BQA-NOTA%5D*')
  expect(sobra).toHaveLength(0)
})

describe('🔴 Ganho com papel grava o cadastro do cliente', () => {
  it('empresa com inscrição estadual e endereço da nota = o da entrega; CNPJ fora da auditoria', async () => {
    const clienteId = await novoCliente('Construtora', vendedoras[0].user_id)
    const entrega = { retira: false as const, endereco: ENTREGA }
    const bruto = { nome: ' Construtora  Horizonte Ltda ', documento: CNPJ, inscricaoEstadual: '110.042.490.114', semInscricaoEstadual: false, email: ' Obra@Horizonte.com.br ', endereco: null }
    expect(validarEntregaDoGanho(entrega, { exigeCep: true })).toEqual({ ok: true })
    expect(validarCadastroParaNota(bruto, entrega)).toEqual({ ok: true })
    const cadastro = normalizarCadastroParaNota(bruto)

    const end = await gravarEnderecoDoCliente(clienteId, normalizarEndereco(ENTREGA), 'Entrega')
    if ('erro' in end) throw new Error(end.erro)
    const r = await gravarCadastroParaNota({ clienteId, cadastro, enderecoEntregaId: end.id, usuarioId: admin, negocioId: '00000000-0000-0000-0000-000000000000' })
    expect(r).toEqual({ ok: true })

    const [c] = await get('toledo_clientes', `select=nome,tipo,cpf_cnpj,inscricao_estadual,sem_inscricao_estadual,email,endereco_cadastro_id&id=eq.${clienteId}`)
    expect(c).toEqual({
      nome: 'Construtora Horizonte Ltda',
      tipo: 'PJ',
      cpf_cnpj: '11222333000181',
      inscricao_estadual: '110042490114',
      sem_inscricao_estadual: false,
      email: 'obra@horizonte.com.br',
      endereco_cadastro_id: end.id,
    })
    const [e] = await get('toledo_enderecos', `select=cep,referencia,complemento,rotulo&id=eq.${end.id}`)
    expect(e).toEqual({ cep: '13970000', referencia: 'Portão azul ao lado do mercado', complemento: 'Galpão 2', rotulo: 'Entrega' })

    // ⚠️ Documento não vai para a auditoria — nem com máscara, nem sem.
    const audit = await get('toledo_auditoria', `select=acao,depois&entidade_id=eq.${clienteId}`)
    expect(audit.map((a) => a.acao)).toEqual(['cliente.cadastro_para_nota'])
    const texto = JSON.stringify(audit)
    expect(texto).not.toContain('11222333000181')
    expect(texto).not.toContain('0001-81')
    expect(texto).not.toContain('110042490114')
  })

  it('o mesmo endereço não duplica — nem sem CEP (venda sem papel)', async () => {
    const clienteId = await novoCliente('Sem CEP', vendedoras[0].user_id)
    const semCep = normalizarEndereco({ ...ENTREGA, cep: '' })
    const a = await gravarEnderecoDoCliente(clienteId, semCep, 'Entrega')
    const b = await gravarEnderecoDoCliente(clienteId, { ...semCep, referencia: 'Portão verde agora' }, 'Entrega')
    if ('erro' in a || 'erro' in b) throw new Error('gravação falhou')
    expect(b.id).toBe(a.id)
    const linhas = await get('toledo_enderecos', `select=id,cep,referencia&cliente_id=eq.${clienteId}`)
    expect(linhas).toEqual([{ id: a.id, cep: null, referencia: 'Portão verde agora' }])
  })

  it('endereço da nota diferente vira linha própria; o mesmo endereço sem referência não apaga a da entrega', async () => {
    const clienteId = await novoCliente('Pessoa', vendedoras[0].user_id)
    const entrega = await gravarEnderecoDoCliente(clienteId, normalizarEndereco(ENTREGA), 'Entrega')
    if ('erro' in entrega) throw new Error(entrega.erro)
    const outro = { cep: '13970-100', logradouro: 'Rua Sete de Setembro', numero: '45', complemento: '', bairro: 'Vila Ilze', cidade: 'Itapira', uf: 'SP' }
    const cadastro = normalizarCadastroParaNota({ nome: 'Maria da Silva', documento: '111.444.777-35', inscricaoEstadual: null, semInscricaoEstadual: false, email: null, endereco: outro })
    const r = await gravarCadastroParaNota({ clienteId, cadastro, enderecoEntregaId: entrega.id, usuarioId: admin, negocioId: '00000000-0000-0000-0000-000000000000' })
    expect(r).toEqual({ ok: true })
    const [c] = await get('toledo_clientes', `select=tipo,inscricao_estadual,endereco_cadastro_id&id=eq.${clienteId}`)
    expect(c.tipo).toBe('PF')
    expect(c.inscricao_estadual).toBeNull()
    expect(c.endereco_cadastro_id).not.toBe(entrega.id)
    const [nota] = await get('toledo_enderecos', `select=rotulo,referencia,logradouro&id=eq.${c.endereco_cadastro_id}`)
    expect(nota).toEqual({ rotulo: 'Cadastro', referencia: null, logradouro: 'Rua Sete de Setembro' })

    // A nota no MESMO endereço da entrega: atualiza a linha, a referência fica.
    const r2 = await gravarCadastroParaNota({ clienteId, cadastro: { ...cadastro, endereco: normalizarEndereco({ ...ENTREGA, referencia: '' }) }, enderecoEntregaId: entrega.id, usuarioId: admin, negocioId: '00000000-0000-0000-0000-000000000000' })
    expect(r2).toEqual({ ok: true })
    const [daEntrega] = await get('toledo_enderecos', `select=referencia&id=eq.${entrega.id}`)
    expect(daEntrega.referencia).toBe('Portão azul ao lado do mercado')
    const [c2] = await get('toledo_clientes', `select=endereco_cadastro_id&id=eq.${clienteId}`)
    expect(c2.endereco_cadastro_id).toBe(entrega.id)
  })

  it('migration 082: "não tem inscrição estadual" e um número não convivem', async () => {
    const clienteId = await novoCliente('Constraint', vendedoras[0].user_id)
    const r = await tentarPatch('toledo_clientes', `id=eq.${clienteId}`, { inscricao_estadual: '110042490114', sem_inscricao_estadual: true })
    expect(r.ok).toBe(false)
    expect(r.texto).toMatch(/toledo_clientes_ie_ou_sem_ie/)
  })

  it('🔴 o CNPJ que já é de cliente de OUTRA vendedora barra; da mesma vendedora, não', async () => {
    // Outro CNPJ válido: o do 1º cenário já é da vendedora A e barraria a B com razão.
    const [a, b] = vendedoras
    const existente = await novoCliente('Empresa da colega', b.user_id)
    await tentarPatch('toledo_clientes', `id=eq.${existente}`, { cpf_cnpj: '11444777000161', tipo: 'PJ' })
    const novo = await novoCliente('Lead novo', a.user_id)
    const cadastro = normalizarCadastroParaNota({ nome: 'Empresa Exemplo Ltda', documento: '11.444.777/0001-61', inscricaoEstadual: null, semInscricaoEstadual: true, email: null, endereco: null })

    const barra = await conflitoDeDocumento(novo, a.user_id, cadastro)
    expect(barra).toMatch(new RegExp(`CNPJ já é do cliente \\[QA-NOTA\\] Empresa da colega, da carteira de ${b.nome}`))
    expect(await conflitoDeDocumento(novo, b.user_id, cadastro)).toBeNull()
  })
})
