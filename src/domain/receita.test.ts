import { describe, it, expect } from 'vitest'
import { consumoTeorico, ErroReceita, explodirReceita, type Receita } from './receita'

// Sem teste até agora. É a receita que decide QUANTO material sai do estoque —
// errar aqui é material saindo da fábrica sem sair do sistema (ou o contrário).

const receita: Receita = {
  produto_id: 'p1',
  base: [
    { material_id: 'bobina_sup', qtd_por_metro: 5.5, papel: 'FACE_SUPERIOR' },
    { material_id: 'bobina_inf', qtd_por_metro: 5.5, papel: 'FACE_INFERIOR' },
    { material_id: 'cola', qtd_por_metro: 0.1 },
  ],
  variantes: [
    { nome: 'EPS 30', tipo_isolante: 'EPS', espessura_mm: 30, itens: [{ material_id: 'eps30', qtd_por_metro: 1 }] },
    { nome: 'EPS 50', tipo_isolante: 'EPS', espessura_mm: 50, itens: [{ material_id: 'eps50', qtd_por_metro: 1 }] },
    { nome: 'EPS 30 c/ filme', tipo_isolante: 'EPS', espessura_mm: 30, itens: [{ material_id: 'eps30', qtd_por_metro: 1 }, { material_id: 'filme', qtd_por_metro: 1 }] },
  ],
}
const semPintura = () => null
const achaCor = (face: 'FACE_SUPERIOR' | 'FACE_INFERIOR', cor: string) => `bobina_${cor}_${face === 'FACE_SUPERIOR' ? 'sup' : 'inf'}`

describe('explodirReceita — seleção de variante', () => {
  it('sem isolante devolve só a base', () => {
    const r = explodirReceita(receita, {}, semPintura)
    expect(r.map((x) => x.material_id).sort()).toEqual(['bobina_inf', 'bobina_sup', 'cola'])
  })

  it('escolhe a variante pelo par tipo + espessura', () => {
    const r = explodirReceita(receita, { isolante: { tipo: 'EPS', espessura_mm: 50 } }, semPintura)
    expect(r.find((x) => x.material_id === 'eps50')?.qtd_por_metro).toBe(1)
    expect(r.find((x) => x.material_id === 'eps30')).toBeUndefined()
  })

  it('variante inexistente é ERRO — não produz com receita errada', () => {
    expect(() => explodirReceita(receita, { isolante: { tipo: 'EPS', espessura_mm: 40 } }, semPintura))
      .toThrow(ErroReceita)
    expect(() => explodirReceita(receita, { isolante: { tipo: 'PIR', espessura_mm: 30 } }, semPintura))
      .toThrow(/PIR 30mm não cadastrada/)
  })

  it('com filme escolhe a variante que tem material de filme', () => {
    const r = explodirReceita(receita, { com_filme: true, isolante: { tipo: 'EPS', espessura_mm: 30 } }, semPintura, new Set(['filme']))
    expect(r.map((x) => x.material_id)).toContain('filme')
  })

  it('filme sem variante correspondente é erro', () => {
    expect(() => explodirReceita(receita, { com_filme: true }, semPintura, new Set(['inexistente'])))
      .toThrow(/Nenhuma variante com filme/)
  })
})

describe('explodirReceita — pintura', () => {
  it('PINTURA SUPERIOR troca só a bobina de cima', () => {
    const r = explodirReceita(receita, { pintura: { tipo: 'SUPERIOR', cor: 'branco' } }, achaCor)
    expect(r.map((x) => x.material_id)).toContain('bobina_branco_sup')
    expect(r.map((x) => x.material_id)).toContain('bobina_inf') // a de baixo fica
    expect(r.map((x) => x.material_id)).not.toContain('bobina_sup')
  })

  it('PINTURA INFERIOR troca só a de baixo', () => {
    const r = explodirReceita(receita, { pintura: { tipo: 'INFERIOR', cor: 'preto' } }, achaCor)
    expect(r.map((x) => x.material_id)).toContain('bobina_preto_inf')
    expect(r.map((x) => x.material_id)).toContain('bobina_sup')
  })

  it('ELETROSTÁTICA não troca bobina — a cor é do próprio aço', () => {
    const r = explodirReceita(receita, { pintura: { tipo: 'ELETROSTATICA', cor: 'amarelo' } }, achaCor)
    expect(r.map((x) => x.material_id).sort()).toEqual(['bobina_inf', 'bobina_sup', 'cola'])
  })

  it('cor sem material cadastrado é ERRO — não produz com bobina errada', () => {
    expect(() => explodirReceita(receita, { pintura: { tipo: 'SUPERIOR', cor: 'x' } }, semPintura))
      .toThrow(/não cadastrado/)
  })
})

describe('explodirReceita — peso por face (espessura é escolha do PEDIDO)', () => {
  it('a bobina escolhida na face manda no consumo de aço daquela face', () => {
    // 0,50 mm pesa mais por metro que 0,40 — TR25/40 e sanduíche aceitam as duas
    const r = explodirReceita(receita, {}, semPintura, new Set(), { FACE_SUPERIOR: 6.9 })
    expect(r.find((x) => x.material_id === 'bobina_sup')?.qtd_por_metro).toBe(6.9)
    expect(r.find((x) => x.material_id === 'bobina_inf')?.qtd_por_metro).toBe(5.5) // sem override, fica a receita
  })

  it('faces podem ter espessuras diferentes (0,50 em cima, 0,40 embaixo)', () => {
    const r = explodirReceita(receita, {}, semPintura, new Set(), { FACE_SUPERIOR: 6.9, FACE_INFERIOR: 5.5 })
    expect(r.find((x) => x.material_id === 'bobina_sup')?.qtd_por_metro).toBe(6.9)
    expect(r.find((x) => x.material_id === 'bobina_inf')?.qtd_por_metro).toBe(5.5)
  })

  it('valor inválido no override não zera o consumo — cai na receita', () => {
    for (const ruim of [0, -1, Number.NaN, null]) {
      const r = explodirReceita(receita, {}, semPintura, new Set(), { FACE_SUPERIOR: ruim as number })
      expect(r.find((x) => x.material_id === 'bobina_sup')?.qtd_por_metro).toBe(5.5)
    }
  })
})

describe('explodirReceita — consolidação', () => {
  it('material repetido em base e variante SOMA, não sobrescreve', () => {
    const r = explodirReceita(
      { produto_id: 'p', base: [{ material_id: 'cola', qtd_por_metro: 0.1 }], variantes: [{ nome: 'v', tipo_isolante: 'EPS', espessura_mm: 30, itens: [{ material_id: 'cola', qtd_por_metro: 0.05 }] }] },
      { isolante: { tipo: 'EPS', espessura_mm: 30 } },
      semPintura,
    )
    expect(r).toEqual([{ material_id: 'cola', qtd_por_metro: 0.15000000000000002 }])
  })

  it('não muta a receita original (chamar duas vezes dá o mesmo resultado)', () => {
    const a = explodirReceita(receita, { pintura: { tipo: 'SUPERIOR', cor: 'branco' } }, achaCor)
    const b = explodirReceita(receita, {}, semPintura)
    expect(a.map((x) => x.material_id)).toContain('bobina_branco_sup')
    expect(b.map((x) => x.material_id)).toContain('bobina_sup') // a 1ª chamada não sujou a receita
  })
})

describe('consumoTeorico — METRO LINEAR, não área', () => {
  it('multiplica cada material pelos metros', () => {
    expect(consumoTeorico([{ material_id: 'aco', qtd_por_metro: 5.5 }], 60)).toEqual([
      { material_id: 'aco', qtd_por_metro: 330 },
    ])
  })

  it('a largura útil NÃO entra — a chapa entra plana na perfiladeira', () => {
    // mesmo metro linear ⇒ mesmo consumo, independente do perfil escolhido
    const um = consumoTeorico([{ material_id: 'aco', qtd_por_metro: 5.5 }], 100)
    const outro = consumoTeorico([{ material_id: 'aco', qtd_por_metro: 5.5 }], 100)
    expect(um).toEqual(outro)
    expect(um[0].qtd_por_metro).toBe(550)
  })

  it('zero metro consome zero', () => {
    expect(consumoTeorico([{ material_id: 'aco', qtd_por_metro: 5.5 }], 0)).toEqual([{ material_id: 'aco', qtd_por_metro: 0 }])
  })
})
