import { describe, it, expect } from 'vitest'
import { areaMedida, areaItem, totalTelhas, validarComprimento, round2, fmtComprimento, comprimentoTotal } from './area'
import { explodirReceita, consumoTeorico, ErroReceita, type Receita } from './receita'
import { pesoItemKg, validarRomaneio, ErroPeso } from './peso'
import { podeEntrarFilaPCP, podeTransicionarOP } from './status'

// ─── ÁREA — golden test do plano (2.3): 06 × 4,85 = 29,10 m² ───────────────
describe('área', () => {
  it('GOLDEN: 06 × 4,85 m com largura útil 1,00 = 29,10 m²', () => {
    expect(areaMedida({ quantidade: 6, comprimento_m: 4.85 }, 1.0)).toBe(29.1)
  })

  it('soma medidas do item (pingadeira por medida não afeta área)', () => {
    // PDF original: "06 TELHAS… SEM / 02 TELHAS… COM"
    const area = areaItem(
      [
        { quantidade: 6, comprimento_m: 4.85 },
        { quantidade: 2, comprimento_m: 3.0 },
      ],
      1.0,
    )
    expect(area).toBe(round2(29.1 + 6.0))
    expect(totalTelhas([{ quantidade: 6, comprimento_m: 4.85 }, { quantidade: 2, comprimento_m: 3 }])).toBe(8)
  })

  it('largura especial em cm substitui a largura útil', () => {
    expect(areaMedida({ quantidade: 10, comprimento_m: 2.0, largura_especial_cm: 50 }, 1.0)).toBe(10.0)
  })

  it('comprimento acima do máximo do produto é barrado', () => {
    // O produto tem que ser MAIS APERTADO que o teto de 10 m da casa para ser
    // ele quem barra — com 12 no cadastro, quem recusa 13,5 é o teto
    // (Rodrigo, 19/08/2026). Ver `validarComprimento` em domain/area.
    const r = validarComprimento(9.5, { comprimento_max_produto_m: 8 })
    expect(r).toEqual({ ok: false, motivo: 'EXCEDE_PRODUTO', limite_m: 8 })
  })

  it('🔴 acima de 10 m nunca passa, por mais que o cadastro autorize', () => {
    expect(validarComprimento(13.5, { comprimento_max_produto_m: 12 })).toEqual({
      ok: false, motivo: 'EXCEDE_MAXIMO', limite_m: 10,
    })
  })

  it('BLOQUEIO na venda: telha maior que a maior carroceria ativa da frota', () => {
    const r = validarComprimento(9.5, { comprimento_max_produto_m: 12, maior_carroceria_ativa_m: 9.0 })
    expect(r).toEqual({ ok: false, motivo: 'EXCEDE_FROTA', limite_m: 9.0 })
  })
})

// ─── RECEITA — explosão + substituições (pintura/filme/eletrostática) ──────
const RECEITA_SANDUICHE: Receita = {
  produto_id: 'sanduiche',
  base: [
    { material_id: 'bobina-galvalume-sup', qtd_por_metro: 1, papel: 'FACE_SUPERIOR' },
    { material_id: 'bobina-galvalume-inf', qtd_por_metro: 1, papel: 'FACE_INFERIOR' },
    { material_id: 'cola', qtd_por_metro: 0.2 },
  ],
  variantes: [
    { nome: 'EPS 30', tipo_isolante: 'EPS', espessura_mm: 30, itens: [{ material_id: 'eps-30', qtd_por_metro: 1 }] },
    { nome: 'EPS 50', tipo_isolante: 'EPS', espessura_mm: 50, itens: [{ material_id: 'eps-50', qtd_por_metro: 1 }] },
    {
      nome: 'EPS 30 + FILME',
      tipo_isolante: 'EPS',
      espessura_mm: 30,
      itens: [
        { material_id: 'eps-30', qtd_por_metro: 1 },
        { material_id: 'filme-plastico', qtd_por_metro: 1 },
      ],
    },
  ],
}

const resolverPintura = (face: string, cor: string) =>
  cor === 'BRANCO' ? `bobina-pintada-branca-${face === 'FACE_SUPERIOR' ? 'sup' : 'inf'}` : null

const FILMES = new Set(['filme-plastico'])

describe('explosão de receita', () => {
  it('base + variante por isolante (isolante ÚNICO por item)', () => {
    const r = explodirReceita(RECEITA_SANDUICHE, { isolante: { tipo: 'EPS', espessura_mm: 30 } }, resolverPintura, FILMES)
    const ids = r.map((m) => m.material_id).sort()
    expect(ids).toEqual(['bobina-galvalume-inf', 'bobina-galvalume-sup', 'cola', 'eps-30'])
  })

  it('variante inexistente lança erro (mata o "EPS 50 em cima, 30 embaixo")', () => {
    expect(() =>
      explodirReceita(RECEITA_SANDUICHE, { isolante: { tipo: 'PIR', espessura_mm: 30 } }, resolverPintura, FILMES),
    ).toThrow(ErroReceita)
  })

  it('PINTURA SUPERIOR troca só o material da face superior', () => {
    const r = explodirReceita(
      RECEITA_SANDUICHE,
      { isolante: { tipo: 'EPS', espessura_mm: 30 }, pintura: { tipo: 'SUPERIOR', cor: 'BRANCO' } },
      resolverPintura,
      FILMES,
    )
    const ids = r.map((m) => m.material_id)
    expect(ids).toContain('bobina-pintada-branca-sup')
    expect(ids).toContain('bobina-galvalume-inf')
    expect(ids).not.toContain('bobina-galvalume-sup')
  })

  it('PINTURA ELETROSTÁTICA não troca bobina (cor é do próprio aço)', () => {
    const r = explodirReceita(
      RECEITA_SANDUICHE,
      { isolante: { tipo: 'EPS', espessura_mm: 30 }, pintura: { tipo: 'ELETROSTATICA', cor: 'PRETO' } },
      resolverPintura,
      FILMES,
    )
    expect(r.map((m) => m.material_id)).toContain('bobina-galvalume-sup')
  })

  it('FILME seleciona a variante que contém material de filme', () => {
    const r = explodirReceita(
      RECEITA_SANDUICHE,
      { isolante: { tipo: 'EPS', espessura_mm: 30 }, com_filme: true },
      resolverPintura,
      FILMES,
    )
    expect(r.map((m) => m.material_id)).toContain('filme-plastico')
  })

  it('pintura com cor não cadastrada lança erro', () => {
    expect(() =>
      explodirReceita(
        RECEITA_SANDUICHE,
        { isolante: { tipo: 'EPS', espessura_mm: 30 }, pintura: { tipo: 'SUPERIOR', cor: 'ROXO' } },
        resolverPintura,
        FILMES,
      ),
    ).toThrow(ErroReceita)
  })

  it('consumo teórico multiplica pela área', () => {
    const exp = explodirReceita(RECEITA_SANDUICHE, { isolante: { tipo: 'EPS', espessura_mm: 30 } }, resolverPintura, FILMES)
    const consumo = consumoTeorico(exp, 29.1)
    const eps = consumo.find((c) => c.material_id === 'eps-30')!
    expect(round2(eps.qtd_por_metro)).toBe(29.1)
  })
})

// ─── PESO — sai do BOM, zero digitação (4.3) ───────────────────────────────
describe('peso da carga', () => {
  const PESOS = new Map([
    ['bobina-galvalume-sup', 4.2],
    ['bobina-galvalume-inf', 4.2],
    ['cola', 0.5],
    ['eps-30', 0.45],
  ])

  it('peso_kg = área × Σ(qtd/m² × peso/unidade)', () => {
    const exp = explodirReceita(RECEITA_SANDUICHE, { isolante: { tipo: 'EPS', espessura_mm: 30 } }, resolverPintura, FILMES)
    // kg/m² = 4.2 + 4.2 + 0.2×0.5 + 0.45 = 8.95 → × 29.1 = 260.445 ≈ 260.45 (EPS "1 un/m²")
    expect(pesoItemKg(29.1, exp, PESOS)).toBe(260.45)
  })

  it('material sem peso cadastrado lança erro (peso da carga não fecha)', () => {
    expect(() => pesoItemKg(10, [{ material_id: 'misterio', qtd_por_metro: 1 }], PESOS)).toThrow(ErroPeso)
  })

  it('validador de romaneio: peso, comprimento de peça e m² prático', () => {
    const v = validarRomaneio({
      total_kg: 5200,
      capacidade_kg: 5000,
      maior_peca_m: 7.5,
      comprimento_carroceria_m: 7.0,
      total_m2: 480,
      capacidade_m2_pratica: 500,
    })
    expect(v).toEqual({ excede_peso: true, peca_maior_que_carroceria: true, excede_m2_pratico: false })
  })
})

// ─── STATUS — gate de pagamento + transições (3.4) ─────────────────────────
describe('gate do PCP e transições', () => {
  it('pedido sem pagamento NÃO entra na fila (override permitido e registrado)', () => {
    const r = podeEntrarFilaPCP({ status_pagamento: 'PENDENTE', receita_existe: true })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.permite_override).toBe(true)
  })

  it('pedido PAGO com receita entra na fila', () => {
    expect(podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: true })).toEqual({ ok: true })
  })

  it('produto sem receita bloqueia SEM override', () => {
    const r = podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: false })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.permite_override).toBe(false)
  })

  it('kanban: PENDENTE→EM_PRODUCAO→FINALIZADO; FINALIZADO é terminal', () => {
    expect(podeTransicionarOP('PENDENTE', 'EM_PRODUCAO').ok).toBe(true)
    expect(podeTransicionarOP('EM_PRODUCAO', 'FINALIZADO').ok).toBe(true)
    expect(podeTransicionarOP('FINALIZADO', 'EM_PRODUCAO').ok).toBe(false)
    expect(podeTransicionarOP('PENDENTE', 'FINALIZADO').ok).toBe(false)
  })
})

describe('fmtComprimento — 2 casas com vírgula (call: "5,4" → "5,40")', () => {
  it('completa a segunda casa', () => {
    expect(fmtComprimento(5.4)).toBe('5,40')
    expect(fmtComprimento(6)).toBe('6,00')
  })

  it('usa vírgula, nunca ponto (pt-BR)', () => {
    expect(fmtComprimento(4.85)).toBe('4,85')
    expect(fmtComprimento(12.5)).not.toContain('.')
  })

  it('arredonda a 2 casas', () => {
    expect(fmtComprimento(5.678)).toBe('5,68')
  })

  it('nulo/indefinido/NaN vira string vazia (campo de formulário)', () => {
    expect(fmtComprimento(null)).toBe('')
    expect(fmtComprimento(undefined)).toBe('')
    expect(fmtComprimento(NaN)).toBe('')
  })
})

describe('comprimentoTotal — a metragem de VENDA (metro linear)', () => {
  it('caso real do Rodrigo: 12×3,23 + 2×1,22 + 3×3,00 = 50,20 m', () => {
    expect(
      comprimentoTotal([
        { quantidade: 12, comprimento_m: 3.23 },
        { quantidade: 2, comprimento_m: 1.22 },
        { quantidade: 3, comprimento_m: 3.0 },
      ]),
    ).toBe(50.2)
  })

  it('NÃO multiplica por largura — o modelo não muda a metragem', () => {
    const medidas = [{ quantidade: 10, comprimento_m: 5.5 }]
    expect(comprimentoTotal(medidas)).toBe(55)
  })

  it('ignora linha com quantidade ou comprimento inválido', () => {
    expect(
      comprimentoTotal([
        { quantidade: 10, comprimento_m: 5 },
        { quantidade: 0, comprimento_m: 5 },
        { quantidade: 3, comprimento_m: -1 },
        { quantidade: NaN, comprimento_m: 5 },
      ]),
    ).toBe(50)
  })

  it('lista vazia é zero, não NaN', () => {
    expect(comprimentoTotal([])).toBe(0)
  })

  it('arredonda a 2 casas', () => {
    expect(comprimentoTotal([{ quantidade: 3, comprimento_m: 1.111 }])).toBe(3.33)
  })
})

describe('consumo NÃO depende da largura útil (Rodrigo, 27/07/2026)', () => {
  // "Largura útil não afeta consumo de material, apenas a largura final da telha.
  //  Consumo sempre vai ser o mesmo, da chapa de aço igual a volume."
  // A chapa entra plana com largura fixa na perfiladeira; o perfil só decide
  // quanto daquele metro vira cobertura. Antes isto multiplicava pela ÁREA e o
  // aço saía subestimado nos perfis mais estreitos.
  const explodido = [{ material_id: 'bobina', qtd_por_metro: 4.5 }]

  it('50 m de telha consomem o mesmo, seja o perfil largo ou estreito', () => {
    const consumo = consumoTeorico(explodido, 50)
    expect(consumo[0].qtd_por_metro).toBe(225) // 50 m × 4,5 kg/m
  })

  it('o cálculo recebe METROS, não área — dobrar o comprimento dobra o aço', () => {
    expect(consumoTeorico(explodido, 100)[0].qtd_por_metro).toBe(450)
  })

  it('peso segue a mesma base do consumo', () => {
    const kg = pesoItemKg(50, [{ material_id: 'bobina', qtd_por_metro: 4.5 }], new Map([['bobina', 1]]))
    expect(kg).toBe(225)
  })

  it('metragem zero não consome nada', () => {
    expect(consumoTeorico(explodido, 0)[0].qtd_por_metro).toBe(0)
  })
})

describe('peso da bobina vem da COR de cada face (Rodrigo, 27/07/2026)', () => {
  // "TR25 ou 40 tem 0,40 ou 0,50. Sanduíche também 0,40 ou 0,50 — às vezes a
  //  pessoa coloca 0,50 na parte de cima do sanduíche. TR100 = 0,65."
  // A espessura é escolha do PEDIDO e pode diferir entre as faces; por isso não
  // cabe valor fixo na receita do produto.
  const receitaSanduiche: Receita = {
    produto_id: 'sanduiche',
    base: [
      { material_id: 'aco', qtd_por_metro: 3.65, papel: 'FACE_SUPERIOR' },
      { material_id: 'aco-inf', qtd_por_metro: 3.65, papel: 'FACE_INFERIOR' },
    ],
    variantes: [],
  }
  const semPintura = () => null

  it('sem cor informada, usa o valor da receita (fallback)', () => {
    const r = explodirReceita(receitaSanduiche, {}, semPintura)
    expect(r.find((m) => m.material_id === 'aco')?.qtd_por_metro).toBe(3.65)
  })

  it('0,50 em cima e 0,40 embaixo — o caso que o Rodrigo descreveu', () => {
    const r = explodirReceita(receitaSanduiche, {}, semPintura, new Set(), {
      FACE_SUPERIOR: 4.5,
      FACE_INFERIOR: 3.65,
    })
    expect(r.find((m) => m.material_id === 'aco')?.qtd_por_metro).toBe(4.5)
    expect(r.find((m) => m.material_id === 'aco-inf')?.qtd_por_metro).toBe(3.65)
  })

  it('0,65 do Trapézio 100 entra pela cor, não pelo produto', () => {
    const r = explodirReceita(
      { produto_id: 'tr100', base: [{ material_id: 'aco', qtd_por_metro: 3.65, papel: 'FACE_SUPERIOR' }], variantes: [] },
      {},
      semPintura,
      new Set(),
      { FACE_SUPERIOR: 5.2 },
    )
    expect(r[0].qtd_por_metro).toBe(5.2)
  })

  it('peso inválido ou zero não sobrescreve a receita', () => {
    const r = explodirReceita(receitaSanduiche, {}, semPintura, new Set(), { FACE_SUPERIOR: 0 })
    expect(r.find((m) => m.material_id === 'aco')?.qtd_por_metro).toBe(3.65)
  })

  it('item sem papel de face não é afetado pelo override', () => {
    const comCola: Receita = {
      produto_id: 'x',
      base: [{ material_id: 'cola', qtd_por_metro: 0.15, papel: null }],
      variantes: [],
    }
    const r = explodirReceita(comCola, {}, semPintura, new Set(), { FACE_SUPERIOR: 99 })
    expect(r[0].qtd_por_metro).toBe(0.15)
  })
})
