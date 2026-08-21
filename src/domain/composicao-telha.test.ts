import { describe, it, expect } from 'vitest'
// O total da composição é CRU (ver custo-insumo.ts): quem arredonda é o preço.
import { arredondar } from './custo-insumo'
import {
  CHAVE_EPS_TRAPEZOIDAL_TM100,
  chaveDaEspessuraNominal,
  espessuraNominalDaChave,
  chaveIsolanteEfetiva,
  cobraAdicionalLimpeza,
  composicaoDaTelha,
  consumoDaComposicao,
  facesPintaveisDoTipo,
  maquinasDoTipo,
  nomeDoProduto,
  opcoesDaVenda,
  rotuloFace,
  tipoPorId,
  TIPOS_TELHA,
  type ContextoComposicao,
  type InsumoCadastrado,
  tipoDoNomeDoProduto,
  perfisDeTrapezio,
} from './composicao-telha'
import { consumoTeorico } from './receita'

// Insumos exatamente como na calculadora do Kaique (07/08/2026).
const bob = (nome: string, custo_bruto: number, icms: number, frete: number, peso: number, natural: boolean): InsumoCadastrado => ({
  grupo: 'BOBINA', nome, chave: nome, codigo: `BOB-${nome}`, natural,
  custo_bruto, icms_pct: icms, ipi_pct: 3.25, pis_cofins_pct: 9.25,
  frete, unidade: 'kg', peso_kg_por_metro: peso,
})

const INSUMOS: InsumoCadastrado[] = [
  bob('Natural 0,40', 8.1, 18, 0, 3.65, true),
  bob('Natural 0,50', 7.1, 4, 0.3, 4.5, true),
  bob('Natural 0,65', 8.5, 4, 0, 5.2, true),
  bob('Branco', 7.5, 4, 0.33, 3.65, false),
  bob('Grafite', 8.52, 4, 0.33, 3.65, false),
  {
    grupo: 'COLA', nome: 'Cola Flexx', chave: 'flexx', codigo: 'COL-FLEXX',
    custo_bruto: 23.3, icms_pct: 12, ipi_pct: 3.25, pis_cofins_pct: 9.25,
    frete: 0, unidade: 'kg', peso_kg_por_metro: 0.15,
  },
  {
    grupo: 'ISOLANTE', nome: '28 mm', chave: '28', codigo: 'EPS-28',
    custo_bruto: 8.73, icms_pct: 18, ipi_pct: 3.25, pis_cofins_pct: 9.25, frete: 0, unidade: 'pc',
  },
  {
    grupo: 'ISOLANTE', nome: '48 mm', chave: '48', codigo: 'EPS-48',
    custo_bruto: 14.4, icms_pct: 18, ipi_pct: 3.25, pis_cofins_pct: 9.25, frete: 0, unidade: 'pc',
  },
  {
    grupo: 'ISOLANTE', nome: '28 mm (trapezoidal TM100)', chave: '28T100', codigo: 'EPS-28-T100',
    custo_bruto: 11.21, icms_pct: 18, ipi_pct: 3.25, pis_cofins_pct: 9.25, frete: 0, unidade: 'pc',
  },
  {
    grupo: 'ISOLANTE_FORRO', nome: '28 mm', chave: '28', codigo: 'EPS-FOR-28',
    custo_bruto: 15.9, icms_pct: 18, ipi_pct: 3.25, pis_cofins_pct: 9.25, frete: 0, unidade: 'pc',
  },
]

const CTX: ContextoComposicao = {
  insumos: INSUMOS,
  pinturas: [
    { nome: 'Amarelo', valor: 17 },
    { nome: 'Branco', valor: 12 },
    { nome: 'Preto', valor: 13 },
  ],
  adicionalLimpeza: 12,
}

const NATURAIS = new Set(['Natural 0,40', 'Natural 0,50', 'Natural 0,65'])
const ehNatural = (c: string | null | undefined) => NATURAIS.has(String(c ?? ''))

const ok = (r: ReturnType<typeof composicaoDaTelha>) => {
  if (!r.ok) throw new Error(`composição falhou: ${r.faltando.join(', ')}`)
  return r.custo
}

describe('o que entra em cada tipo', () => {
  it('Simples é uma chapa só — nada de cola nem isolante', () => {
    const c = ok(composicaoDaTelha({ tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40' }, CTX))
    expect(c.itens).toHaveLength(1)
    expect(arredondar(c.totalLiquido)).toBe(22.96)
  })

  it('Termoacústica é 2 faces + cola + EPS', () => {
    const c = ok(composicaoDaTelha(
      { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' },
      CTX,
    ))
    expect(c.itens.map((i) => i.codigo)).toEqual(['BOB-Natural 0,50', 'BOB-Natural 0,50', 'EPS-28', 'COL-FLEXX'])
    expect(arredondar(c.totalLiquido)).toBe(70.13)
    expect(arredondar(c.totalBruto)).toBe(81.3)
  })

  it('Semitermo é 1 face + cola + EPS', () => {
    const c = ok(composicaoDaTelha(
      { tipo: 'TELHA SEMI TERMO', maquina: 'TM40/980', espessura: '28', cor_unica: 'Natural 0,40' },
      CTX,
    ))
    expect(c.itens).toHaveLength(3)
    expect(c.itens.map((i) => i.codigo)).toContain('EPS-28')
  })

  it('Termoforro usa o EPS Forro, não o EPS comum', () => {
    const c = ok(composicaoDaTelha(
      { tipo: 'TELHA TERMOFORRO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Branco', cor_externa: 'Natural 0,40' },
      CTX,
    ))
    expect(c.itens.map((i) => i.codigo)).toContain('EPS-FOR-28')
    expect(c.itens.map((i) => i.codigo)).not.toContain('EPS-28')
  })

  it('Termoforro só roda no TM40/980', () => {
    const todas = ['TM17/980', 'TM25/1020', 'TM40/980', 'TM40/1020', 'TM100/952']
    expect(maquinasDoTipo(tipoPorId('TELHA TERMOFORRO'), todas)).toEqual(['TM40/980'])
    expect(maquinasDoTipo(tipoPorId('TELHA TERMO'), todas)).toHaveLength(5)
  })

  it('TERMOPIR não é oferecido enquanto o insumo PIR não existir', () => {
    expect(tipoPorId('TELHA TERMOPIR')).toBeNull()
    expect(TIPOS_TELHA.map((t) => t.id)).not.toContain('TELHA TERMOPIR')
  })
})

describe('a troca de EPS do TM100 — o R$ 2 que sumiria calado', () => {
  it('TM100 com 28 mm passa a usar o trapezoidal', () => {
    expect(chaveIsolanteEfetiva('ISOLANTE', '28', 'TM100/952')).toBe(CHAVE_EPS_TRAPEZOIDAL_TM100)
  })

  it('qualquer outra máquina mantém o 28 comum', () => {
    expect(chaveIsolanteEfetiva('ISOLANTE', '28', 'TM40/980')).toBe('28')
  })

  it('48 mm não troca, nem no TM100', () => {
    expect(chaveIsolanteEfetiva('ISOLANTE', '48', 'TM100/952')).toBe('48')
  })

  it('EPS Forro nunca troca — não existe versão trapezoidal', () => {
    expect(chaveIsolanteEfetiva('ISOLANTE_FORRO', '28', 'TM100/952')).toBe('28')
  })

  it('a telha do TM100 sai mais cara que a mesma telha em outra máquina', () => {
    const base = { tipo: 'TELHA TERMO', espessura: '28', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' }
    const tm40 = ok(composicaoDaTelha({ ...base, maquina: 'TM40/980' }, CTX))
    const tm100 = ok(composicaoDaTelha({ ...base, maquina: 'TM100/952' }, CTX))
    expect(arredondar(tm40.totalLiquido)).toBe(70.13)
    expect(arredondar(tm100.totalLiquido)).toBe(72.06)
    expect(tm100.totalLiquido).toBeGreaterThan(tm40.totalLiquido)
  })
})

describe('espessura nominal da planilha → chave do insumo', () => {
  /**
   * A tabela fala 30/50; a calculadora fala 28/48 — a medida real da mesma
   * bandeja. Se as duas pontas (orçamento e comparação da tela de Margens) não
   * traduzirem igual, o preço que o Kaique vê na comparação não é o que a
   * vendedora pratica.
   */
  it('30 vira 28 e 50 vira 48', () => {
    expect(chaveDaEspessuraNominal(30)).toBe('28')
    expect(chaveDaEspessuraNominal(50)).toBe('48')
  })

  it('espessura fora do mapa passa direto — cadastro novo não precisa de código', () => {
    expect(chaveDaEspessuraNominal(35)).toBe('35')
  })

  it('sem espessura não inventa espessura', () => {
    expect(chaveDaEspessuraNominal(null)).toBeNull()
    expect(chaveDaEspessuraNominal(undefined)).toBeNull()
    expect(chaveDaEspessuraNominal(Number.NaN)).toBeNull()
  })

  it('a telha da planilha de 30 mm acha o EPS de 28 na composição', () => {
    const c = ok(composicaoDaTelha(
      {
        tipo: 'TELHA TERMO',
        maquina: 'TM40/980',
        espessura: chaveDaEspessuraNominal(30),
        cor_interna: 'Natural 0,50',
        cor_externa: 'Natural 0,50',
      },
      CTX,
    ))
    expect(c.itens.map((i) => i.codigo)).toContain('EPS-28')
  })
})

describe('quais faces aceitam pintura', () => {
  it('Simples natural pinta dos dois lados — é a mesma chapa nua', () => {
    const f = facesPintaveisDoTipo(tipoPorId('TELHA SIMPLES'), { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40' }, ehNatural)
    expect(f).toEqual({ superior: true, inferior: true })
  })

  it('Simples pré-pintada não aceita eletrostática em lado nenhum', () => {
    const f = facesPintaveisDoTipo(tipoPorId('TELHA SIMPLES'), { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Branco' }, ehNatural)
    expect(f).toEqual({ superior: false, inferior: false })
  })

  it('Semitermo pinta só em cima — embaixo tem EPS colado', () => {
    const f = facesPintaveisDoTipo(tipoPorId('TELHA SEMI TERMO'), { tipo: 'TELHA SEMI TERMO', maquina: 'TM40/980', cor_unica: 'Natural 0,40' }, ehNatural)
    expect(f).toEqual({ superior: true, inferior: false })
  })

  it('Termoacústica decide face a face', () => {
    const f = facesPintaveisDoTipo(
      tipoPorId('TELHA TERMO'),
      { tipo: 'TELHA TERMO', maquina: 'TM40/980', cor_externa: 'Natural 0,50', cor_interna: 'Branco' },
      ehNatural,
    )
    expect(f).toEqual({ superior: true, inferior: false })
  })

  it('Termoforro nunca pinta a face de baixo, mesmo natural dos dois lados', () => {
    const f = facesPintaveisDoTipo(
      tipoPorId('TELHA TERMOFORRO'),
      { tipo: 'TELHA TERMOFORRO', maquina: 'TM40/980', cor_externa: 'Natural 0,40', cor_interna: 'Natural 0,40' },
      ehNatural,
    )
    expect(f).toEqual({ superior: true, inferior: false })
  })

  it('a fábrica chama as faces do jeito certo em cada tipo', () => {
    expect(rotuloFace(tipoPorId('TELHA TERMO'), 'superior')).toBe('Face externa')
    expect(rotuloFace(tipoPorId('TELHA TERMO'), 'inferior')).toBe('Face interna')
    expect(rotuloFace(tipoPorId('TELHA SIMPLES'), 'superior')).toBe('Face superior')
    expect(rotuloFace(tipoPorId('TELHA TERMOFORRO'), 'superior')).toBe('Face superior')
  })
})

describe('adicional de limpeza', () => {
  const simples = { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40' }

  it('cobra só quando a Simples é pintada nos DOIS lados', () => {
    expect(cobraAdicionalLimpeza(tipoPorId('TELHA SIMPLES'), { ...simples, pintura_superior: 'Amarelo' })).toBe(false)
    expect(cobraAdicionalLimpeza(tipoPorId('TELHA SIMPLES'), { ...simples, pintura_superior: 'Amarelo', pintura_inferior: 'Branco' })).toBe(true)
  })

  it('não cobra na Termoacústica pintada dos dois lados', () => {
    const sel = { tipo: 'TELHA TERMO', maquina: 'TM40/980', pintura_superior: 'Amarelo', pintura_inferior: 'Branco' }
    expect(cobraAdicionalLimpeza(tipoPorId('TELHA TERMO'), sel)).toBe(false)
  })

  it('entra na composição como linha própria', () => {
    const c = ok(composicaoDaTelha({ ...simples, pintura_superior: 'Amarelo', pintura_inferior: 'Branco' }, CTX))
    const codigos = c.itens.map((i) => i.codigo)
    expect(codigos).toEqual(['BOB-Natural 0,40', 'PINTURA', 'PINTURA', 'LIMPEZA'])
    // 22,9617 + 17 + 12 + 12
    expect(arredondar(c.totalLiquido)).toBe(63.96)
  })
})

describe('composição incompleta não vira preço', () => {
  it('sem cor não calcula — devolve o que falta', () => {
    const r = composicaoDaTelha({ tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Natural 0,50' }, CTX)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.faltando).toContain('Cor externa')
  })

  it('sem espessura não calcula', () => {
    const r = composicaoDaTelha({ tipo: 'TELHA TERMO', maquina: 'TM40/980', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' }, CTX)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.faltando).toContain('Espessura do isolamento')
  })

  it('sem cola cadastrada não calcula — telha termo sem cola seria 3% mais barata', () => {
    const semCola = { ...CTX, insumos: INSUMOS.filter((i) => i.grupo !== 'COLA') }
    const r = composicaoDaTelha(
      { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' },
      semCola,
    )
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.faltando).toContain('Cola')
  })

  it('tipo desconhecido não calcula', () => {
    expect(composicaoDaTelha({ tipo: 'TELHA VOADORA', maquina: 'TM40/980' }, CTX).ok).toBe(false)
  })
})

describe('nome do produto', () => {
  it('modelo vem logo depois do tipo (pedido do Rodrigo, 05/08)', () => {
    const n = nomeDoProduto({ tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40' }, CTX)
    expect(n).toBe('TELHA SIMPLES TM25/1020 NATURAL 0,40')
  })

  it('termo mostra espessura e as duas cores', () => {
    const n = nomeDoProduto(
      { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Branco', cor_externa: 'Natural 0,50' },
      CTX,
    )
    expect(n).toBe('TELHA TERMOACÚSTICA TM40/980 EPS28MM INT. BRANCO EXT. NATURAL 0,50')
  })

  it('no TM100 o nome mostra 28 mm, sem explicar a bandeja trapezoidal', () => {
    const n = nomeDoProduto(
      { tipo: 'TELHA TERMO', maquina: 'TM100/952', espessura: '28', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' },
      CTX,
    )
    expect(n).toContain('EPS28MM')
    expect(n).not.toContain('trapezoidal')
  })

  it('a pintura aparece por face', () => {
    const n = nomeDoProduto(
      { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40', pintura_superior: 'Amarelo', pintura_inferior: 'Branco' },
      CTX,
    )
    expect(n).toContain('PINT.SUP. AMARELO')
    expect(n).toContain('PINT.INF. BRANCO')
  })
})

// ─── A venda sai dos INSUMOS, não de um catálogo (08/08/2026) ────────────────

describe('o que dá para vender vem do que está cadastrado', () => {
  const MAQUINAS = ['TM17/980', 'TM25/1020', 'TM40/980', 'TM40/1020', 'TM100/952']

  it('os 4 tipos aparecem quando há bobina, cola e os dois isolantes', () => {
    expect(opcoesDaVenda({}, INSUMOS, MAQUINAS).tipos).toHaveLength(4)
  })

  /**
   * Tipo que precisa de cola e não tem cola some da lista — em vez de aparecer,
   * ser escolhido e falhar só na hora do preço.
   */
  it('sem cola, sobra só a Simples', () => {
    const semCola = INSUMOS.filter((i) => i.grupo !== 'COLA')
    expect(opcoesDaVenda({}, semCola, MAQUINAS).tipos.map((t) => t.id)).toEqual(['TELHA SIMPLES'])
  })

  it('sem EPS Forro, o Termoforro some', () => {
    const semForro = INSUMOS.filter((i) => i.grupo !== 'ISOLANTE_FORRO')
    expect(opcoesDaVenda({}, semForro, MAQUINAS).tipos.map((t) => t.id)).not.toContain('TELHA TERMOFORRO')
  })

  it('as cores são as bobinas cadastradas — cadastrar bobina é publicar cor', () => {
    expect(opcoesDaVenda({ tipo: 'TELHA SIMPLES' }, INSUMOS, MAQUINAS).cores).toEqual([
      'Natural 0,40', 'Natural 0,50', 'Natural 0,65', 'Branco', 'Grafite',
    ])
  })

  it('Termoforro só oferece o TM40/980', () => {
    expect(opcoesDaVenda({ tipo: 'TELHA TERMOFORRO' }, INSUMOS, MAQUINAS).maquinas).toEqual(['TM40/980'])
  })

  it('a Simples não pergunta espessura; a Termo pergunta', () => {
    expect(opcoesDaVenda({ tipo: 'TELHA SIMPLES' }, INSUMOS, MAQUINAS).exigeEspessura).toBe(false)
    expect(opcoesDaVenda({ tipo: 'TELHA TERMO' }, INSUMOS, MAQUINAS).exigeEspessura).toBe(true)
  })

  /**
   * O EPS trapezoidal do TM100 é TROCA automática (`chaveIsolanteEfetiva`), não
   * escolha. Oferecê-lo faria a vendedora decidir o que a máquina decide.
   */
  it('o EPS trapezoidal do TM100 não aparece como opção', () => {
    const esp = opcoesDaVenda({ tipo: 'TELHA TERMO' }, INSUMOS, MAQUINAS).espessuras
    // Valor = nominal (o que o item grava); rótulo = medida real.
    expect(esp.map((e) => e.valor)).toEqual(['30', '50'])
    expect(esp.map((e) => e.valor)).not.toContain(CHAVE_EPS_TRAPEZOIDAL_TM100)
  })

  it('o Termoforro puxa o EPS FORRO, não o comum', () => {
    expect(opcoesDaVenda({ tipo: 'TELHA TERMOFORRO' }, INSUMOS, MAQUINAS).espessuras.map((e) => e.valor)).toEqual(['30'])
  })

  /**
   * 🔴 UMA FACE = UM CAMPO DE COR.
   *
   * Com a cascata vindo da matriz, a telha de uma face mostrava DOIS campos e o
   * preço saía do interno — auto-preenchido com "Natural" mesmo quando a
   * vendedora escolhia pré-pintada no externo (o único visível no Semitermo).
   * R$ 16,59/m a menos, R$ 6.220 num item de 375 m. Sem campo escondido, não há
   * o que divergir.
   */
  it('Simples e Semitermo têm UMA face; Termo e Termoforro têm duas', () => {
    expect(opcoesDaVenda({ tipo: 'TELHA SIMPLES' }, INSUMOS, MAQUINAS).faces).toBe(1)
    expect(opcoesDaVenda({ tipo: 'TELHA SEMI TERMO' }, INSUMOS, MAQUINAS).faces).toBe(1)
    expect(opcoesDaVenda({ tipo: 'TELHA TERMO' }, INSUMOS, MAQUINAS).faces).toBe(2)
    expect(opcoesDaVenda({ tipo: 'TELHA TERMOFORRO' }, INSUMOS, MAQUINAS).faces).toBe(2)
  })

  it('tudo que a tela oferece, a composição consegue precificar', () => {
    const o = opcoesDaVenda({ tipo: 'TELHA TERMO' }, INSUMOS, MAQUINAS)
    const falhas: string[] = []
    for (const maquina of o.maquinas) {
      for (const esp of o.espessuras) {
        for (const cor of o.cores) {
          // A tela converte nominal → chave antes de compor, igual ao servidor.
          const r = composicaoDaTelha(
            {
              tipo: 'TELHA TERMO',
              maquina,
              espessura: chaveDaEspessuraNominal(Number(esp.valor)),
              cor_interna: cor,
              cor_externa: cor,
            },
            CTX,
          )
          if (!r.ok) falhas.push(`${maquina} ${esp.valor} ${cor}`)
        }
      }
    }
    expect(falhas).toEqual([])
  })
})

describe('a ponte entre a espessura nominal e a real', () => {
  /**
   * O item grava 30/50 (o que receita, matriz e estoque entendem) e a tela
   * mostra 28/48 (a medida real). Se as duas pontas discordarem, a busca de
   * variante de receita não casa e a OP nasce sem consumo.
   */
  it('a volta desfaz a ida', () => {
    expect(espessuraNominalDaChave(chaveDaEspessuraNominal(30))).toBe(30)
    expect(espessuraNominalDaChave(chaveDaEspessuraNominal(50))).toBe(50)
  })

  it('espessura fora do mapa atravessa nos dois sentidos', () => {
    expect(espessuraNominalDaChave(chaveDaEspessuraNominal(35))).toBe(35)
  })

  it('vazio não vira zero', () => {
    expect(espessuraNominalDaChave(null)).toBeNull()
    expect(espessuraNominalDaChave('')).toBeNull()
  })

  /**
   * 🔴 MUDOU EM 13/08/2026, por decisão do Rodrigo: "em Espessura do EPS tem
   * que aparecer para as VENDEDORAS 30mm ou 50mm, não puxar exatamente o do
   * cadastro de insumos".
   *
   * A placa mede 28 e 48 mm de verdade, e é assim que ela é comprada e
   * cadastrada. Mas receita, matriz e estoque falam NOMINAL — e a vendedora e o
   * cliente também: ninguém pede "telha de 28". A medida de compra não tem por
   * que aparecer na boca da venda. O rótulo antigo vinha de `i.nome`, que é o
   * nome do insumo no cadastro.
   */
  it('o botão mostra e grava a espessura NOMINAL', () => {
    const esp = opcoesDaVenda({ tipo: 'TELHA TERMO' }, INSUMOS, ['TM40/980']).espessuras
    expect(esp.map((e) => e.valor)).toEqual(['30', '50'])
    expect(esp.map((e) => e.rotulo)).toEqual(['30 mm', '50 mm'])
  })
})

describe('o peso da telha, para a carga não sair errada', () => {
  /**
   * 🔴 `peso_kg` era gravado ZERO literal no pedido nascido do CRM. Como
   * `sugerirVeiculo` procura "o menor caminhão que comporta o peso", o menor
   * sempre comportava: TODA carga sugeria o menor veículo da frota, com a barra
   * de ocupação em 0% e verde. Quem descobria era o motorista, na rampa.
   *
   * O peso agora sai da MESMA composição que faz o preço — as duas coisas vêm
   * da mesma escolha, e é por terem sido calculadas em lugares diferentes que
   * uma ficou certa e a outra zerada.
   */
  it('a Simples pesa o da própria chapa', () => {
    const c = ok(composicaoDaTelha({ tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40' }, CTX))
    expect(c.pesoPorMetroKg).toBe(3.65)
  })

  it('a Termo soma as duas faces, a cola e o EPS', () => {
    const c = ok(composicaoDaTelha(
      { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' },
      { ...CTX, insumos: INSUMOS.map((i) => (i.grupo === 'ISOLANTE' ? { ...i, peso_unitario_kg: 0.4 } : i)) },
    ))
    // 4,50 × 2 faces + 0,15 de cola + 0,40 do EPS
    expect(c.pesoPorMetroKg).toBe(9.55)
  })

  it('pintura não pesa — é tinta, não aço', () => {
    const semTinta = ok(composicaoDaTelha({ tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40' }, CTX))
    const comTinta = ok(composicaoDaTelha(
      { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40', pintura_superior: 'Amarelo' },
      CTX,
    ))
    expect(comTinta.pesoPorMetroKg).toBe(semTinta.pesoPorMetroKg)
    expect(comTinta.totalLiquido).toBeGreaterThan(semTinta.totalLiquido)
  })

  it('uma carga de 300 m de termo dá tonelada, não zero', () => {
    const c = ok(composicaoDaTelha(
      { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' },
      { ...CTX, insumos: INSUMOS.map((i) => (i.grupo === 'ISOLANTE' ? { ...i, peso_unitario_kg: 0.4 } : i)) },
    ))
    expect(Math.round(c.pesoPorMetroKg * 300)).toBe(2865)
  })
})

describe('o Modelo/máquina da venda é o PERFIL da telha', () => {
  /**
   * 🔴 Rodrigo (13/08/2026): "nessa tela do orçamento não era pra ter esse
   * modelo LINHA SANDUÍCHE/FORRO. Aqui é somente o MODELO DO TRAPÉZIO da telha."
   *
   * `Linha Sanduíche/Forro` é a linha de COLAGEM — ela monta o sanduíche depois
   * que as chapas já foram perfiladas. Ela não define perfil nenhum, então não
   * é resposta para "qual o modelo da telha".
   *
   * Ela aparecia porque `maquinasDoTipo` devolve TODAS as máquinas ativas quando
   * o tipo não declara as suas — e quase nenhum tipo declara, porque o perfil é
   * escolha da venda, não do cadastro.
   */
  it('só entram máquinas que perfilam trapézio', () => {
    const todas = [
      { nome: 'TM40/1020', tipos_produto: ['TRAPEZIO_40'] },
      { nome: 'TM100/952', tipos_produto: ['TRAPEZIO_100'] },
      { nome: 'Linha Sanduíche/Forro', tipos_produto: ['SANDUICHE', 'FORRO'] },
    ]
    expect(perfisDeTrapezio(todas)).toEqual(['TM40/1020', 'TM100/952'])
  })

  it('máquina sem tipo declarado não entra — não dá para saber o que ela perfila', () => {
    expect(perfisDeTrapezio([{ nome: 'Genérica', tipos_produto: null }])).toEqual([])
  })

  it('lista vazia não quebra', () => {
    expect(perfisDeTrapezio([])).toEqual([])
  })
})

// ─── Consumo derivado da composição — para produto sem receita cadastrada ────

describe('consumoDaComposicao — a mesma bobina, pela porta do material_id', () => {
  // Mesmos insumos do resto do arquivo, com a ponte (migration 050) preenchida
  // só onde ela existiria de verdade: Natural 0,50 tem material; Natural 0,40
  // fica SEM (mesma situação real do Grafite/Amadeirado) para provar a falha dura.
  const CTX_COM_MATERIAL: ContextoComposicao = {
    ...CTX,
    insumos: INSUMOS.map((i) => {
      if (i.codigo === 'BOB-Natural 0,50') return { ...i, material_id: 'MAT-GALVALUME' }
      if (i.codigo === 'COL-FLEXX') return { ...i, material_id: 'MAT-COLA' }
      if (i.codigo === 'EPS-28') return { ...i, material_id: 'MAT-EPS-28', peso_unitario_kg: 0.4 }
      return i
    }),
  }

  it('duas faces da MESMA bobina consolidam num material só — igual a receita da Termoforro faz', () => {
    const c = ok(composicaoDaTelha(
      { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' },
      CTX_COM_MATERIAL,
    ))
    const r = consumoDaComposicao(c)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.consumo).toHaveLength(3)
    expect(r.consumo).toEqual(expect.arrayContaining([
      { material_id: 'MAT-GALVALUME', qtd_por_metro: 9 }, // 4,5 (face externa) + 4,5 (face interna)
      { material_id: 'MAT-COLA', qtd_por_metro: 0.15 },
      // EPS é comprado por PEÇA: consome 1 peça por metro, não os 0,4 kg que ela
      // pesa — mesma distinção que domain/peso.ts já faz entre qtd e peso.
      { material_id: 'MAT-EPS-28', qtd_por_metro: 1 },
    ]))
  })

  it('MESMO FORMATO que explodirReceita devolve — alimenta consumoTeorico sem adaptação', () => {
    const c = ok(composicaoDaTelha(
      { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' },
      CTX_COM_MATERIAL,
    ))
    const r = consumoDaComposicao(c)
    if (!r.ok) throw new Error('composição não fechou')
    // A mesma função que escala o consumo da receita por metros lineares
    // vendidos escala o consumo derivado da composição — é o mesmo formato.
    const total = consumoTeorico(r.consumo, 300)
    expect(total.find((m) => m.material_id === 'MAT-GALVALUME')?.qtd_por_metro).toBe(2700)
  })

  it('pintura e limpeza NÃO entram — são valor agregado, não insumo de estoque', () => {
    const simples: ContextoComposicao = {
      ...CTX_COM_MATERIAL,
      insumos: CTX_COM_MATERIAL.insumos.map((i) => (i.codigo === 'BOB-Natural 0,40' ? { ...i, material_id: 'MAT-GALVALUME' } : i)),
    }
    const c = ok(composicaoDaTelha(
      { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40', pintura_superior: 'Amarelo', pintura_inferior: 'Branco' },
      simples,
    ))
    expect(c.itens.map((i) => i.codigo)).toEqual(['BOB-Natural 0,40', 'PINTURA', 'PINTURA', 'LIMPEZA'])
    const r = consumoDaComposicao(c)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    // só a bobina — pintura/limpeza ficaram de fora, de propósito.
    expect(r.consumo).toEqual([{ material_id: 'MAT-GALVALUME', qtd_por_metro: 3.65 }])
  })

  it('insumo sem material_id FALHA em vez de sumir do total calado — vira estoque que não baixa', () => {
    // Natural 0,40 não recebeu material_id em CTX_COM_MATERIAL: é o caso real do
    // Grafite/Amadeirado (migration 050) — cor que vende e precifica mas não tem
    // material de estoque correspondente ainda.
    const c = ok(composicaoDaTelha({ tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40' }, CTX_COM_MATERIAL))
    const r = consumoDaComposicao(c)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.faltando).toContain('Bobina — Natural 0,40')
  })
})

/**
 * 🔴 DO NOME DO PRODUTO PARA O TIPO DA COMPOSIÇÃO.
 *
 * A conferência de preço (botão do admin, pedido do Kaique em 18/08/2026)
 * recalcula o custo a partir do item do pedido — e o item guarda o PRODUTO, não
 * o tipo da composição. Sem esta tradução, ou a conferência não funciona, ou
 * pior: casa com o tipo errado e mostra os insumos de outra telha.
 *
 * ⚠️ MOSTRAR O INSUMO ERRADO É PIOR QUE NÃO MOSTRAR. A tela existe para o
 * Kaique conferir antes de liberar o time; uma tradução silenciosamente errada
 * transformaria a ferramenta de conferência em fonte de erro. Por isso, o que
 * não casar com segurança devolve `null` e a tela diz que não deu.
 *
 * Os nomes vieram do cadastro real em 18/08/2026.
 */
describe('tipo da composição a partir do nome do produto', () => {
  it.each([
    ['Telha Simples', 'TELHA SIMPLES'],
    ['Telha Termo', 'TELHA TERMO'],
    ['Telha Termoforro', 'TELHA TERMOFORRO'],
    ['Telha Semi Termo', 'TELHA SEMI TERMO'],
    // O cadastro tem nomes comerciais que não repetem o id:
    ['Telha Termoacústica - TM 25/1020', 'TELHA TERMO'],
    ['Telha Trapézio Galvalume - TM 25/1020', 'TELHA SIMPLES'],
    ['Telha Trapézio Galvalume - TM 100/952', 'TELHA SIMPLES'],
  ])('%s → %s', (nome, id) => {
    expect(tipoDoNomeDoProduto(nome)?.id).toBe(id)
  })

  it('TERMOFORRO não pode cair em TERMO — um contém o outro', () => {
    // "Telha Termoforro" contém "Termo". Casar por prefixo pegaria o tipo errado
    // e a conferência mostraria EPS trapézio no lugar de EPS bandeja.
    expect(tipoDoNomeDoProduto('Telha Termoforro')?.id).toBe('TELHA TERMOFORRO')
  })

  it('SEMI TERMO não cai em TERMO pelo mesmo motivo', () => {
    expect(tipoDoNomeDoProduto('Telha Semi Termo')?.id).toBe('TELHA SEMI TERMO')
  })

  it('nome desconhecido devolve null — não chuta', () => {
    expect(tipoDoNomeDoProduto('Cumeeira')).toBeNull()
    expect(tipoDoNomeDoProduto('')).toBeNull()
    expect(tipoDoNomeDoProduto(null)).toBeNull()
  })
})
