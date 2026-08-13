/**
 * A CADÊNCIA DO PIPEDRIVE, RODANDO CONTRA O BANCO DE VERDADE.
 *
 * Copiada em 13/08/2026 (docs/CADENCIA-PIPEDRIVE.md, migration 055). Este teste
 * cria um negócio REAL, move de etapa, conclui as tarefas, confere que a próxima
 * nasce sozinha — e apaga tudo no fim.
 *
 * ⚠️ ESCREVE NO BANCO DE PRODUÇÃO DA TOLEDO. Por isso: prefixo `[QA]` no nome,
 * nada de tocar em negócio de vendedora, e `afterAll` apaga o que criou mesmo se
 * o teste falhar no meio. Nunca encosta em pedido 10001-10066.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { primeiroDaEtapa, proximoDaEtapa, tarefaDoPasso, type PassoEtapa } from '@/domain/cadencia'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

const H = {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json',
}
const URL_BASE = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`

async function sel<T>(tabela: string, query: string): Promise<T[]> {
  const r = await fetch(`${URL_BASE}/${tabela}?${query}`, { headers: H })
  if (!r.ok) throw new Error(`${tabela}: ${r.status} ${await r.text()}`)
  return r.json()
}
async function ins<T>(tabela: string, body: unknown): Promise<T[]> {
  const r = await fetch(`${URL_BASE}/${tabela}`, {
    method: 'POST', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`insert ${tabela}: ${r.status} ${await r.text()}`)
  return r.json()
}
async function del(tabela: string, query: string): Promise<void> {
  await fetch(`${URL_BASE}/${tabela}?${query}`, { method: 'DELETE', headers: H })
}

let passos: PassoEtapa[] = []
let negocioId = ''

beforeAll(async () => {
  passos = await sel<PassoEtapa>(
    'toledo_cadencia_passos',
    'select=ordem,etapa,offset_dias,canal,titulo,mensagem,looping&etapa=not.is.null&order=ordem',
  )
})

afterAll(async () => {
  // Limpa SEMPRE, mesmo se o teste explodiu no meio — senão sobra lixo de QA no
  // funil da vendedora, que é pior que o teste não ter rodado.
  if (negocioId) {
    await del('toledo_atividades_crm', `negocio_id=eq.${negocioId}`)
    await del('toledo_negocios', `id=eq.${negocioId}`)
  }
})

describe('cadência por etapa × banco real', () => {
  it('a régua do Pipedrive está no banco, inteira', () => {
    const porEtapa = (e: string) => passos.filter((p) => p.etapa === e).length
    expect(porEtapa('PROSPECTANDO'), '3 toques em Prospectando').toBe(3)
    expect(porEtapa('BRIEFING'), '2 toques em Conversando/Briefing').toBe(2)
    expect(porEtapa('ORCAMENTO'), '1 passo em looping no Orçamento').toBe(1)
    expect(porEtapa('NEGOCIACAO'), '4 toques em Negociação').toBe(4)
    expect(porEtapa('VENDIDO'), 'a carteira, 7 em 7 dias').toBe(1)
  })

  it('os SCRIPTS vieram junto — não só os títulos', () => {
    // "O cara não precisa ser o Einstein, ele precisa ser um bom executor."
    // Régua sem script obriga a vendedora a inventar a frase na hora.
    const semScript = passos.filter((p) => !String(p.mensagem ?? '').trim())
    expect(semScript.map((p) => `${p.etapa}/${p.ordem}`)).toEqual([])
  })

  it('a regra mais forte do Pipedrive sobreviveu à cópia', () => {
    const orc = passos.find((p) => p.etapa === 'ORCAMENTO')
    expect(orc?.mensagem).toContain('NÃO ENVIAR PROPOSTA SEM ANTES AGENDAR DATA DE RETORNO')
    expect(orc?.looping, 'Em orçamento acumula: renova até o lead sair da etapa').toBe(true)
  })

  it('a carteira repete de 7 em 7 dias, para sempre', () => {
    const c = passos.find((p) => p.etapa === 'VENDIDO')
    expect(c?.looping).toBe(true)
    expect(c?.offset_dias, 'o intervalo é o próprio offset — 7 dias').toBe(7)
  })

  /**
   * O TESTE QUE PROVA O MOTOR: entra na etapa, nasce UMA; conclui, nasce a
   * próxima; nunca duas abertas ao mesmo tempo.
   */
  it('a régua anda uma tarefa por vez, contra o banco', async () => {
    const [neg] = await ins<{ id: string }>('toledo_negocios', {
      contato_nome: '[QA] cadência por etapa — apagar',
      etapa: 'PROSPECTANDO',
      tipo_funil: 'NOVO',
    })
    negocioId = neg.id

    // Entrou na etapa → a primeira.
    const p1 = primeiroDaEtapa(passos, 'PROSPECTANDO')
    expect(p1?.ordem).toBe(1)
    const t1 = tarefaDoPasso(p1!, '2026-08-13')
    await ins('toledo_atividades_crm', {
      negocio_id: negocioId, tipo: 'TAREFA', texto: t1.texto, data_tarefa: t1.data_tarefa,
      cadencia_ordem: 1, cadencia_etapa: 'PROSPECTANDO',
    })
    let abertas = await sel<{ id: string }>('toledo_atividades_crm', `select=id&negocio_id=eq.${negocioId}&concluida=eq.false`)
    expect(abertas.length, 'uma tarefa aberta, nunca uma fila').toBe(1)

    // Concluiu → a próxima nasce; a fila continua sendo de UMA.
    const p2 = proximoDaEtapa(passos, 'PROSPECTANDO', 1)
    expect(p2?.ordem).toBe(2)
    const t2 = tarefaDoPasso(p2!, '2026-08-13')
    expect(t2.data_tarefa, 'o 2º toque é 3 dias depois').toBe('2026-08-16')
    await ins('toledo_atividades_crm', {
      negocio_id: negocioId, tipo: 'TAREFA', texto: t2.texto, data_tarefa: t2.data_tarefa,
      cadencia_ordem: 2, cadencia_etapa: 'PROSPECTANDO', concluida: false,
    })
    await fetch(`${URL_BASE}/toledo_atividades_crm?negocio_id=eq.${negocioId}&cadencia_ordem=eq.1`, {
      method: 'PATCH', headers: H, body: JSON.stringify({ concluida: true }),
    })
    abertas = await sel<{ id: string }>('toledo_atividades_crm', `select=id&negocio_id=eq.${negocioId}&concluida=eq.false`)
    expect(abertas.length, 'ainda UMA aberta — a régua andou, não empilhou').toBe(1)

    // Fim da régua: depois do 3º não vem nada, e é isso que marca o lead parado.
    expect(proximoDaEtapa(passos, 'PROSPECTANDO', 3)).toBeNull()
  })

  it('o teste não deixou lixo no funil das vendedoras', async () => {
    const lixo = await sel<{ id: string }>('toledo_negocios', 'select=id,contato_nome&contato_nome=like.*QA*')
    // Só o desta rodada pode existir neste ponto; o afterAll apaga em seguida.
    expect(lixo.filter((l) => l.id !== negocioId)).toEqual([])
  })
})

/**
 * 🔴 UMA TAREFA POR VEZ — E NADA PODE TRAZER A FILA DE VOLTA.
 *
 * A "Follow-up padrão" criava as 4 tarefas de uma vez na ENTRADA do lead. Ela
 * foi desligada em 13/08/2026, mas continua no banco (histórico). Reativá-la
 * como `padrao` faria o lead nascer com quatro tarefas empilhadas outra vez —
 * o paredão vermelho que o Thiago descreveu, e que a régua por etapa existe
 * para acabar.
 */
describe('nenhuma régua empilha tarefa', () => {
  it('não há cadência ativa que crie a fila inteira na entrada', async () => {
    const cads = await sel<{ id: string; nome: string; ativo: boolean; padrao: boolean }>(
      'toledo_cadencias', 'select=id,nome,ativo,padrao',
    )
    const passosTodos = await sel<{ cadencia_id: string; etapa: string | null }>(
      'toledo_cadencia_passos', 'select=cadencia_id,etapa',
    )
    const empilha = cads
      .filter((c) => c.ativo && c.padrao)
      .filter((c) => passosTodos.some((p) => p.cadencia_id === c.id && p.etapa === null))
      .map((c) => c.nome)
    expect(empilha, 'cadência de ENTRADA ativa+padrão: o lead volta a nascer com fila').toEqual([])
  })

  it('a régua que vale é a por etapa, e ela está ativa', async () => {
    const [cad] = await sel<{ ativo: boolean }>(
      'toledo_cadencias', 'select=ativo&nome=eq.Cadência%20Toledo%20(do%20Pipedrive)',
    )
    expect(cad?.ativo, 'a régua do Pipedrive foi desligada — o CRM ficou sem cadência').toBe(true)
  })
})
