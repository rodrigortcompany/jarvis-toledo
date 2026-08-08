/**
 * O FLUXO DEPOIS DA VENDA, contra o cadastro real.
 *
 * Orçamento → pedido → PCP → produção → carga → romaneio. Cada etapa depende de
 * um cadastro estar preenchido, e cadastro vazio não dá erro: dá comportamento
 * mudo. Máquina sem `tipos_produto` faz a OP nascer sem máquina; veículo sem
 * capacidade faz a sugestão de carga devolver nada; etapa de funil faltando faz
 * o card não ter para onde ir.
 *
 * Este arquivo pergunta, para os dados que estão no ar HOJE: dá para levar uma
 * venda do começo ao fim sem esbarrar em cadastro faltando?
 */

import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { escolherMaquina, type MaquinaCapaz } from '@/domain/kanban'
import { sugerirVeiculo, pedidoProntoParaCarga, type VeiculoCapacidade } from '@/domain/carga'
import { podeAvancarRomaneio, proximoStatus, ocupacaoPeso } from '@/domain/romaneio'
import { podeMoverEtapa, COLUNAS_FUNIL } from '@/domain/crm'
import { TIPOS_TELHA } from '@/domain/composicao-telha'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

async function sel(tabela: string, query: string): Promise<Record<string, unknown>[]> {
  const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${tabela}?${query}`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  })
  if (!r.ok) throw new Error(`${tabela}: ${r.status} ${await r.text()}`)
  return r.json()
}

let maquinas: Record<string, unknown>[] = []
let veiculos: Record<string, unknown>[] = []
let capacidades: Record<string, unknown>[] = []
let etapas: Record<string, unknown>[] = []
let produtos: Record<string, unknown>[] = []
let cadencias: Record<string, unknown>[] = []

beforeAll(async () => {
  ;[maquinas, veiculos, capacidades, etapas, produtos, cadencias] = await Promise.all([
    sel('toledo_maquinas', 'select=*'),
    sel('toledo_veiculos', 'select=*'),
    sel('toledo_veiculo_capacidades', 'select=*'),
    sel('toledo_etapas_funil', 'select=*'),
    sel('toledo_produtos', 'select=*&ativo=eq.true'),
    sel('toledo_cadencias', 'select=*'),
  ])
})

describe('1 · o funil tem para onde levar a venda', () => {
  it('as etapas do funil estão cadastradas', () => {
    expect(etapas.length).toBeGreaterThan(0)
  })

  it('dá para percorrer o funil inteiro, LEAD → VENDIDO', () => {
    const bloqueios: string[] = []
    for (let i = 0; i < COLUNAS_FUNIL.length - 1; i++) {
      const r = podeMoverEtapa(COLUNAS_FUNIL[i], COLUNAS_FUNIL[i + 1], false)
      if (!r.ok) bloqueios.push(`${COLUNAS_FUNIL[i]} → ${COLUNAS_FUNIL[i + 1]}: ${r.motivo}`)
    }
    expect(bloqueios).toEqual([])
  })

  it('VENDIDO pede confirmação e PERDIDO pede motivo — nenhum passa direto', () => {
    const vendido = podeMoverEtapa('NEGOCIACAO', 'VENDIDO', false)
    const perdido = podeMoverEtapa('NEGOCIACAO', 'PERDIDO', false)
    expect(vendido.ok && vendido.exigeConfirmacao).toBe(true)
    expect(perdido.ok && perdido.exigeMotivo).toBe(true)
  })

  it('venda que já virou pedido não volta no funil', () => {
    expect(podeMoverEtapa('VENDIDO', 'NEGOCIACAO', true).ok).toBe(false)
  })

  it('há cadência cadastrada para o lead não morrer parado', () => {
    expect(cadencias.length).toBeGreaterThan(0)
  })
})

describe('2 · o produto vendido tem máquina que o produz', () => {
  const capazes = (): MaquinaCapaz[] =>
    maquinas.map((m) => ({
      id: String(m.id),
      nome: String(m.nome),
      ativo: m.ativo !== false,
      tipos_produto: (m.tipos_produto as string[]) ?? [],
      status_operacional: (m.status_operacional as string) ?? 'OPERANDO',
      capacidade_m2_dia: Number(m.capacidade_m2_dia) || 0,
    })) as MaquinaCapaz[]

  it('toda máquina ativa declara que tipos produz — sem isso a OP nasce órfã', () => {
    const semTipos = maquinas
      .filter((m) => m.ativo !== false && ((m.tipos_produto as string[]) ?? []).length === 0)
      .map((m) => m.nome)
    expect(semTipos).toEqual([])
  })

  it('todo tipo de produto ativo encontra ao menos uma máquina', () => {
    const tipos = [...new Set(produtos.map((p) => String(p.tipo)))]
    const orfaos = tipos.filter((t) => escolherMaquina(t, capazes()) == null)
    expect(orfaos).toEqual([])
  })

  it('os 4 tipos de telha que vendemos têm perfil cadastrado', () => {
    const nomes = new Set(maquinas.filter((m) => m.ativo !== false).map((m) => String(m.nome)))
    // TELHA TERMOFORRO só roda no TM40/980 — se ele sumir, o tipo fica invendável.
    expect(nomes.has('TM40/980')).toBe(true)
    expect(TIPOS_TELHA).toHaveLength(4)
  })

  /**
   * ⚠️ INFORMATIVO, não bloqueante — conferido no código antes de decidir isso:
   * `capacidade_m2_dia` só é EXIBIDA (tela de cadastro e consulta do Luís).
   * Nada programa produção com ela, então máquina sem o número não trava o
   * fluxo; só deixa a coluna com um travessão para o PCP.
   */
  it('capacidade por dia das perfiladeiras (só falta preencher)', () => {
    const semCapacidade = maquinas
      .filter((m) => m.ativo !== false && !(Number(m.capacidade_m2_dia) > 0))
      .map((m) => String(m.nome))
    if (semCapacidade.length > 0) {
      // eslint-disable-next-line no-console
      console.log(`\n  ℹ️  ${semCapacidade.length} perfiladeira(s) sem capacidade/dia: ${semCapacidade.join(', ')}`)
      console.log('      Não trava nada — o campo é só exibido. Vale o Kaique preencher.\n')
    }
    // O que NÃO pode faltar é a máquina existir e estar operando.
    expect(maquinas.filter((m) => m.ativo !== false).length).toBeGreaterThan(0)
  })
})

describe('3 · produção → carga', () => {
  it('pedido só vai para carga com TODAS as OPs prontas', () => {
    expect(pedidoProntoParaCarga(['FINALIZADO', 'FINALIZADO'])).toBe(true)
    expect(pedidoProntoParaCarga(['FINALIZADO', 'EM_PRODUCAO'])).toBe(false)
    // OP cancelada não pode prender o pedido fora da carga para sempre.
    expect(pedidoProntoParaCarga(['FINALIZADO', 'CANCELADO'])).toBe(true)
    // Sem OP nenhuma não é "pronto" — é pedido que ainda não entrou na fábrica.
    expect(pedidoProntoParaCarga([])).toBe(false)
  })
})

describe('4 · carga e romaneio', () => {
  const frota = (): VeiculoCapacidade[] =>
    // ⚠️ A capacidade de PESO mora em `toledo_veiculos.capacidade_peso_kg`.
    // `toledo_veiculo_capacidades` é outra coisa: quantidade máxima POR PRODUTO.
    veiculos
      .filter((v) => v.ativo !== false)
      .map((v) => ({
        id: String(v.id),
        identificacao: String(v.identificacao ?? v.placa ?? v.id),
        capacidadeKg: Number(v.capacidade_peso_kg) || null,
      }))

  it('há veículo cadastrado com capacidade', () => {
    expect(veiculos.length).toBeGreaterThan(0)
    const semCap = frota().filter((v) => !(Number(v.capacidadeKg) > 0)).map((v) => v.identificacao)
    expect(semCap).toEqual([])
  })

  it('uma carga típica encontra veículo', () => {
    // 300 m de telha termo ≈ 2.500 kg.
    const sugestao = sugerirVeiculo(2500, frota())
    expect(sugestao).not.toBeNull()
  })

  it('carga acima de toda a frota não inventa veículo', () => {
    // A regra não devolve null: devolve o MAIOR veículo com `cabe: false`, para
    // o operador saber que a carga vai precisar dividir em vez de ficar sem
    // sugestão nenhuma.
    const maiorCapacidade = Math.max(...frota().map((v) => Number(v.capacidadeKg) || 0), 0)
    const estouro = sugerirVeiculo(maiorCapacidade + 5000, frota())
    expect(estouro?.cabe).toBe(false)
  })

  it('o romaneio anda na ordem e não pula etapa', () => {
    expect(proximoStatus('MONTANDO')).toBe('CARREGANDO')
    expect(proximoStatus('CARREGANDO')).toBe('EM_ROTA')
    expect(proximoStatus('EM_ROTA')).toBe('ENTREGUE')
    expect(proximoStatus('ENTREGUE')).toBeNull()
    expect(podeAvancarRomaneio('MONTANDO', 'CARREGANDO')).toBe(true)
    // Não pula da separação direto para entregue — o cliente receberia
    // "entregue" sem o caminhão ter saído.
    expect(podeAvancarRomaneio('MONTANDO', 'ENTREGUE')).toBe(false)
  })

  it('a ocupação denuncia excesso de peso', () => {
    expect(ocupacaoPeso(3000, 5000).excedido).toBe(false)
    expect(ocupacaoPeso(6000, 5000).excedido).toBe(true)
    // Capacidade não cadastrada não pode virar "cabe tudo".
    expect(ocupacaoPeso(6000, null).pct).toBe(0)
  })
})
