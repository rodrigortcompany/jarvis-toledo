/**
 * OS REQUISITOS DO RODRIGO, EXECUTÁVEIS.
 *
 * Cada `it` abaixo é uma linha da especificação que ele mandou (31/07 e 03/08).
 * Existe para que "isso foi feito?" tenha resposta de máquina, não de memória:
 * se alguém quebrar um destes, o teste cai com o nome do requisito.
 *
 * ⚠️ Requisito ainda NÃO implementado entra aqui como `it.todo` — aparece na
 * saída do vitest como pendente, em vez de sumir da lista.
 */
import { describe, it, expect } from 'vitest'
import { comprimentoEfetivoM, comprimentoTotal, areaItem } from './area'
import { valorItemVenda, opcoesCascata, exigeEspessura, precoDoItem, validarPrecoPraticado, type LinhaMatriz } from './precificacao'
import { facesPintaveis, type CorBobina } from './eletrostatica'
import { percentualPago, saldoAReceber, statusPagamento, somaPagamentos } from './pagamento'
import { pedidoProntoParaCarga } from './carga'

// Espelho reduzido da matriz real (toledo_precos_matriz), com os 5 tipos que existem.
const MATRIZ: LinhaMatriz[] = [
  { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', espessura_mm: null, cor_interna: 'Natural 0,40', cor_externa: null, preco_cheio_base: 43.4, preco_piso_base: 38.47 },
  { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', espessura_mm: null, cor_interna: 'Grafite', cor_externa: null, preco_cheio_base: 53.12, preco_piso_base: 41.26 },
  { tipo: 'TELHA SIMPLES', maquina: 'TM40/980', espessura_mm: null, cor_interna: 'Natural 0,40', cor_externa: null, preco_cheio_base: 45, preco_piso_base: 40 },
  { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura_mm: 30, cor_interna: 'Branco', cor_externa: 'Natural 0,40', preco_cheio_base: 120, preco_piso_base: 100 },
  { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura_mm: 50, cor_interna: 'Branco', cor_externa: 'Natural 0,40', preco_cheio_base: 140, preco_piso_base: 118 },
  { tipo: 'TELHA TERMOFORRO', maquina: 'TM40/980', espessura_mm: 30, cor_interna: 'Branco', cor_externa: 'Branco', preco_cheio_base: 150, preco_piso_base: 130 },
  { tipo: 'TELHA SEMI TERMO', maquina: 'TM40/980', espessura_mm: 30, cor_interna: 'Natural 0,50', cor_externa: 'Branco', preco_cheio_base: 110, preco_piso_base: 95 },
]

const CORES: CorBobina[] = [
  { nome: 'Natural 0,40', tipo: 'NATURAL' },
  { nome: 'Natural 0,50', tipo: 'NATURAL' },
  { nome: 'Natural 0,65', tipo: 'NATURAL' },
  { nome: 'Branco', tipo: 'PP' },
  { nome: 'Grafite', tipo: 'PP' },
]

// ───────────────────────────────────────────────────────────────────────────
describe('REQ 1 — cascata: tipo → máquina → espessura (se termo) → cor interna → cor externa', () => {
  it('1º passo oferece SIMPLES, TERMO(acústica), TERMOFORRO e SEMI TERMO', () => {
    const c = opcoesCascata(MATRIZ, {})
    expect(c.tipos).toContain('TELHA SIMPLES')
    expect(c.tipos).toContain('TELHA TERMO') // "TERMOACÚSTICA" na fala
    expect(c.tipos).toContain('TELHA TERMOFORRO')
    expect(c.tipos).toContain('TELHA SEMI TERMO')
  })

  it('2º passo só mostra as máquinas do tipo escolhido', () => {
    const c = opcoesCascata(MATRIZ, { tipo: 'TELHA SIMPLES' })
    expect(c.maquinas.sort()).toEqual(['TM25/1020', 'TM40/980'])
  })

  it('3º passo: espessura do EPS aparece em TERMO, e NÃO em SIMPLES', () => {
    expect(exigeEspessura(MATRIZ, 'TELHA TERMO')).toBe(true)
    expect(exigeEspessura(MATRIZ, 'TELHA TERMOFORRO')).toBe(true)
    expect(exigeEspessura(MATRIZ, 'TELHA SEMI TERMO')).toBe(true)
    expect(exigeEspessura(MATRIZ, 'TELHA SIMPLES')).toBe(false)

    const c = opcoesCascata(MATRIZ, { tipo: 'TELHA TERMO', maquina: 'TM40/980' })
    expect(c.espessuras).toEqual([30, 50])
  })

  it('4º e 5º passo: cor interna e depois externa, filtradas pelo que veio antes', () => {
    const c4 = opcoesCascata(MATRIZ, { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura_mm: 30 })
    expect(c4.coresInternas).toEqual(['Branco'])

    const c5 = opcoesCascata(MATRIZ, { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura_mm: 30, cor_interna: 'Branco' })
    expect(c5.coresExternas).toEqual(['Natural 0,40'])
    expect(c5.linha).not.toBeNull() // cascata completa resolve UMA linha de preço
  })
})

describe('REQ 2 — eletrostática só se o material for NATURAL', () => {
  it('bobina pré-pintada NÃO libera eletrostática', () => {
    expect(facesPintaveis({ cor_interna: 'Grafite', cor_externa: null }, CORES)).toEqual({ superior: false, inferior: false })
  })

  it('galvalume natural 0,40 / 0,50 / 0,65 libera', () => {
    for (const n of ['Natural 0,40', 'Natural 0,50', 'Natural 0,65']) {
      expect(facesPintaveis({ cor_interna: n, cor_externa: null }, CORES).superior).toBe(true)
    }
  })

  it('a regra é POR FACE: natural em cima e pré-pintada embaixo libera só em cima', () => {
    expect(facesPintaveis({ cor_interna: 'Branco', cor_externa: 'Natural 0,40' }, CORES)).toEqual({ superior: true, inferior: false })
  })
})

describe('REQ 3 — preço sugerido e trava do mínimo por faixa de quantidade', () => {
  it('a tabela sugere o preço e devolve o piso da faixa', () => {
    const grande = precoDoItem({ preco_cheio_base: 43.4, preco_piso_base: 38.47 }, 200)
    expect(grande.cheio).toBe(43.4)
    expect(grande.piso).toBe(38.47)

    // pedido pequeno encarece cheio E piso juntos
    const pequeno = precoDoItem({ preco_cheio_base: 43.4, preco_piso_base: 38.47 }, 20)
    expect(pequeno.cheio).toBe(56.42)
    expect(pequeno.piso).toBe(50.01)
  })

  it('não deixa avançar abaixo do mínimo', () => {
    expect(validarPrecoPraticado(38.47, 38.47).ok).toBe(true)
    expect(validarPrecoPraticado(30, 38.47).ok).toBe(false)
  })

  it('o desconto em % é aplicado ANTES de checar o piso', () => {
    const piso = 44.24
    expect(validarPrecoPraticado(54.06 * 0.8, piso).ok).toBe(false) // 20% fura
    expect(validarPrecoPraticado(54.06 * 0.85, piso).ok).toBe(true) // 15% passa
  })
})

describe('REQ 4 — pingadeira soma ao comprimento cobrado', () => {
  it('o exemplo do Rodrigo: 5 m + 3 cm = 5,03 m lineares', () => {
    expect(comprimentoEfetivoM({ quantidade: 1, comprimento_m: 5, pingadeira: true, pingadeira_tamanho_cm: 3 })).toBe(5.03)
  })

  it('o valor multiplica como se a telha inteira tivesse esse comprimento', () => {
    const medidas = [{ quantidade: 10, comprimento_m: 5, pingadeira: true, pingadeira_tamanho_cm: 3 }]
    const metros = comprimentoTotal(medidas)
    expect(metros).toBe(50.3)
    expect(valorItemVenda(metros, 100, 0)).toBe(5030) // sem pingadeira seriam 5.000
  })

  it('a chapa a mais também conta como material (área)', () => {
    expect(areaItem([{ quantidade: 1, comprimento_m: 5, pingadeira: true, pingadeira_tamanho_cm: 3 }], 1)).toBe(5.03)
  })
})

describe('REQ 5 — telha por METRO LINEAR, largura não entra', () => {
  it('o mesmo metro custa o mesmo preço, seja qual for o perfil', () => {
    // TR100 (0,92 de largura útil) e TR25 (0,98): 50 m a R$ 100 = R$ 5.000 nos dois
    expect(valorItemVenda(50, 100, 0)).toBe(5000)
  })

  it('desconto entra uma vez só', () => {
    expect(valorItemVenda(50, 100, 10)).toBe(4500)
  })
})

describe('REQ 8 — folha com valor: condição de pagamento e progresso', () => {
  it('entrada, já recebido e o que falta na entrega', () => {
    const total = 3807.4
    const pagos = somaPagamentos([{ valor: 1000 }])
    expect(pagos).toBe(1000)
    expect(saldoAReceber(pagos, total)).toBe(2807.4)
    expect(statusPagamento(pagos, total)).toBe('PARCIAL')
    expect(percentualPago(pagos, total)).toBeCloseTo(26.3, 1)
  })

  it('quitado é 100% e nada a receber', () => {
    expect(saldoAReceber(3807.4, 3807.4)).toBe(0)
    expect(statusPagamento(3807.4, 3807.4)).toBe('PAGO')
    expect(percentualPago(3807.4, 3807.4)).toBe(100)
  })

  it('quase quitado NÃO exibe 100% — senão parece pago sem estar', () => {
    expect(percentualPago(3807.39, 3807.4)).toBe(99.9)
  })
})

describe('REQ 10 — romaneio só leva pedido pronto de verdade', () => {
  it('meio pedido não sobe no caminhão', () => {
    expect(pedidoProntoParaCarga(['FINALIZADO', 'EM_PRODUCAO'])).toBe(false)
    expect(pedidoProntoParaCarga(['FINALIZADO', 'FINALIZADO'])).toBe(true)
  })
})

// ───────────────────────────────────────────────────────────────────────────
// AINDA NÃO IMPLEMENTADO — aparece como pendente na saída do vitest, de propósito.
// Os três primeiros dependem de migration (coluna nova); o último, da planilha.
describe('REQUISITOS EM ABERTO', () => {
  it.todo('REQ 6 — TELHA COM REMONTE: sim/não → superior/inferior → medida em cm → pingadeira opcional')
  it.todo('REQ 6b — remonte deixa aviso ACOMPANHAR PELO DESENHO visível para o PCP')
  it.todo('REQ 7 — desconto abaixo do mínimo aguarda liberação SÓ de Kaique ou Jefferson')
  it.todo('REQ 7b — Kaique e Jefferson recebem notificação do desconto a liberar')
  it.todo('REQ 9 — forma de pagamento descrita: dinheiro, pix (qual banco), cartão')
  it.todo('REQ 12 — descrições e unidades de matéria-prima conforme a planilha Principal')
})
