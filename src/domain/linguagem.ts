/**
 * LINGUAGEM DE GENTE → DADO DO SISTEMA.
 *
 * ORIGEM (Rodrigo, 28/07/2026): "coloque todos os possíveis jeitos de um humano
 * PEDIR, confirmar, etc. Valores, etc."
 *
 * O ditado da vendedora não vem formatado. Ela fala "dez telhas de dois e vinte e
 * três", "10 un de 2.23cm", "2,23 m". Deixar o modelo adivinhar isso sozinho é
 * como o sistema erra caro — e neste projeto já corrigimos QUATRO erros de
 * unidade num dia só.
 *
 * Por isso a interpretação mora aqui, pura e testada, e SEMPRE devolve o nível de
 * confiança: o que foi interpretado vai destacado na tela para a pessoa conferir.
 * Nada é decidido em silêncio.
 */

// ═══════════════════════════════════════════════════════════════════════════
// NÚMEROS
// ═══════════════════════════════════════════════════════════════════════════

const POR_EXTENSO: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50,
  sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100,
  duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500,
  seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900, mil: 1000,
  meio: 0.5, meia: 0.5,
}

export function semAcento(t: string): string {
  return t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

/**
 * Número escrito de qualquer jeito → número.
 * Aceita "1.234,56", "1234.56", "1234,56", "dez", "vinte e cinco", "meia dúzia" não.
 * Devolve null quando não dá para ler — melhor null que um chute.
 */
export function interpretarNumero(entrada: unknown): number | null {
  if (typeof entrada === 'number') return Number.isFinite(entrada) ? entrada : null
  const bruto = semAcento(String(entrada ?? ''))
  if (!bruto) return null

  // 1) Dígitos, com separador brasileiro OU americano.
  const comDigitos = bruto.match(/-?\d[\d.,]*/)
  if (comDigitos) {
    let t = comDigitos[0]
    const temVirgula = t.includes(',')
    const temPonto = t.includes('.')
    if (temVirgula && temPonto) {
      // "1.234,56" → ponto é milhar. "1,234.56" → vírgula é milhar.
      t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
    } else if (temVirgula) {
      // Vírgula com 3 dígitos depois e nada antes de 4 = milhar ("1,500")
      const [ini, fim] = t.split(',')
      t = fim?.length === 3 && ini.length <= 3 ? `${ini}${fim}` : t.replace(',', '.')
    } else if (temPonto) {
      const [ini, fim] = t.split('.')
      if (fim?.length === 3 && ini.length <= 3) t = `${ini}${fim}` // "1.500" = mil e quinhentos
    }
    const n = Number(t)
    return Number.isFinite(n) ? n : null
  }

  // 2) Por extenso, somando as partes ("vinte e cinco", "cento e dez").
  const palavras = bruto.split(/[\s-]+|\be\b/).map((p) => p.trim()).filter(Boolean)
  let total = 0
  let achou = false
  for (const p of palavras) {
    const v = POR_EXTENSO[p]
    if (v == null) continue
    achou = true
    total = v === 1000 && total > 0 ? total * 1000 : total + v
  }
  return achou ? total : null
}

// ═══════════════════════════════════════════════════════════════════════════
// MEDIDAS
// ═══════════════════════════════════════════════════════════════════════════

export type Confianca = 'CERTA' | 'INTERPRETADA'

export interface Medida {
  metros: number
  confianca: Confianca
  /** Explicação para mostrar na tela quando foi interpretado. */
  aviso?: string
}

/** Telha fora desta faixa não existe — é o que permite corrigir o ditado. */
const MIN_TELHA_M = 0.3
const MAX_TELHA_M = 14

/**
 * Comprimento de telha dito por gente → metros.
 *
 * ⚠️ O CASO QUE MOTIVOU ISTO (exemplo do próprio Rodrigo): "10 telhas de 2.23 cm".
 * Telha de 2,23 cm não existe — ele quis dizer 2,23 m. Se gravasse 2,23 cm, viraria
 * pedido, produção e frete errados.
 *
 * Regras, nesta ordem:
 *  - "2,23 m"   → 2,23 m, CERTA
 *  - "223 cm"   → 2,23 m, CERTA (cm plausível)
 *  - "2,23 cm"  → 2,23 m, INTERPRETADA (cm absurdo para telha; assume metros)
 *  - "2,23"     → 2,23 m, CERTA (sem unidade, valor cabe em metros)
 *  - "223"      → 2,23 m, INTERPRETADA (sem unidade, valor só cabe em cm)
 * Fora de qualquer faixa plausível → null. Não inventa.
 */
export function interpretarComprimento(entrada: unknown): Medida | null {
  const texto = semAcento(String(entrada ?? ''))
  const valor = interpretarNumero(texto)
  if (valor == null || valor <= 0) return null

  // Sem \b antes da unidade: "550cm" não tem fronteira de palavra entre o dígito
  // e o "c" — o \b fazia a unidade passar batido e o valor virar metros.
  const temMm = /\d\s*mm\b|\bmm\b|milimetro/.test(texto)
  const temCm = /\d\s*cm\b|\bcm\b|centimetro/.test(texto)
  const temM = (/\d\s*m\b|\bmts?\b|metro/.test(texto)) && !temCm && !temMm

  if (temMm) {
    const m = valor / 1000
    return dentro(m) ? { metros: round2(m), confianca: 'CERTA' } : null
  }

  if (temCm) {
    const emCm = valor / 100
    if (dentro(emCm)) return { metros: round2(emCm), confianca: 'CERTA' }
    // "2,23 cm": absurdo para telha. Quem falou quis dizer metros.
    if (dentro(valor)) {
      return {
        metros: round2(valor),
        confianca: 'INTERPRETADA',
        aviso: `Você disse "${valor} cm", mas telha desse tamanho não existe — entendi ${fmt(valor)} m. Confere?`,
      }
    }
    return null
  }

  if (temM) return dentro(valor) ? { metros: round2(valor), confianca: 'CERTA' } : null

  // Sem unidade: decide pela ordem de grandeza.
  if (dentro(valor)) return { metros: round2(valor), confianca: 'CERTA' }
  const comoCm = valor / 100
  if (dentro(comoCm)) {
    return {
      metros: round2(comoCm),
      confianca: 'INTERPRETADA',
      aviso: `Entendi ${valor} como ${fmt(comoCm)} m (centímetros). Confere?`,
    }
  }
  return null
}

function dentro(m: number): boolean {
  return m >= MIN_TELHA_M && m <= MAX_TELHA_M
}
function round2(n: number): number {
  return Math.round(n * 100) / 100
}
function fmt(n: number): string {
  return round2(n).toFixed(2).replace('.', ',')
}

/** Quantidade de peças: inteiro positivo. "dez telhas", "10 un", "10 peças". */
export function interpretarQuantidade(entrada: unknown): number | null {
  const n = interpretarNumero(entrada)
  if (n == null || n <= 0) return null
  const inteiro = Math.round(n)
  return Math.abs(n - inteiro) < 0.01 ? inteiro : null
}

/** Dinheiro: "R$ 1.234,56", "1234,56", "mil e duzentos". */
export function interpretarDinheiro(entrada: unknown): number | null {
  const n = interpretarNumero(String(entrada ?? '').replace(/r\$\s*/i, ''))
  return n != null && n >= 0 ? round2(n) : null
}

// ═══════════════════════════════════════════════════════════════════════════
// CONFIRMAR / NEGAR
// ═══════════════════════════════════════════════════════════════════════════

const SIM = [
  'sim', 's', 'isso', 'isso ai', 'isso mesmo', 'ok', 'okay', 'blz', 'beleza',
  'pode', 'pode ser', 'pode mandar', 'manda', 'manda ver', 'manda bala', 'bora',
  'confirma', 'confirmo', 'confirmado', 'certo', 'ta certo', 'esta certo',
  'correto', 'exato', 'exatamente', 'perfeito', 'fechou', 'fechado', 'positivo',
  'e isso', 'e isso ai', 'aham', 'uhum', 'claro', 'com certeza', 'valeu', 'vai',
  'segue', 'prossegue', 'ta bom', 'esta bom', 'tudo certo', 'ok pode', 'salvar',
  'cria', 'criar', 'gera', 'gerar',
]

const NAO = [
  'nao', 'n', 'negativo', 'errado', 'ta errado', 'esta errado', 'nao e isso',
  'nao esta certo', 'cancela', 'cancelar', 'para', 'espera', 'perai', 'pera',
  'calma', 'muda', 'mudar', 'troca', 'trocar', 'corrige', 'corrigir', 'refaz',
  'refazer', 'deixa', 'deixa pra la', 'esquece', 'nada disso', 'nem',
]

export type Intencao = 'CONFIRMA' | 'NEGA' | 'INDEFINIDO'

/**
 * A pessoa confirmou ou não?
 *
 * Só decide quando a mensagem é CURTA e claramente uma resposta. Frase longa
 * volta INDEFINIDO de propósito: "não, muda o comprimento para 3 metros" não é
 * uma negação simples, é uma correção — e quem trata isso é o modelo, não este
 * casador de palavras.
 */
export function interpretarIntencao(entrada: unknown): Intencao {
  const t = semAcento(String(entrada ?? '')).replace(/[!.?,;]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t) return 'INDEFINIDO'
  if (t.split(' ').length > 4) return 'INDEFINIDO'
  if (SIM.includes(t)) return 'CONFIRMA'
  if (NAO.includes(t)) return 'NEGA'
  // Começa com negação clara ("nao pode", "nao confirma")
  if (/^(nao|nunca)\b/.test(t)) return 'NEGA'
  if (SIM.some((p) => t === `${p} sim` || t === `sim ${p}`)) return 'CONFIRMA'
  return 'INDEFINIDO'
}

// ═══════════════════════════════════════════════════════════════════════════
// PERÍODO
// ═══════════════════════════════════════════════════════════════════════════

export interface Periodo {
  dias: number
  rotulo: string
}

/**
 * "semana que vem", "hoje", "amanhã", "este mês" → janela em dias.
 * Padrão 7, que é como a fábrica pensa (a programação fecha toda quarta).
 */
export function interpretarPeriodo(entrada: unknown, padrao = 7): Periodo {
  const t = semAcento(String(entrada ?? ''))
  if (/\bhoje\b/.test(t)) return { dias: 1, rotulo: 'hoje' }
  if (/\bamanha\b/.test(t)) return { dias: 2, rotulo: 'até amanhã' }
  if (/quinzena|15 dias|quinze dias/.test(t)) return { dias: 15, rotulo: 'próximos 15 dias' }
  if (/\bmes\b|30 dias|trinta dias/.test(t)) return { dias: 30, rotulo: 'próximos 30 dias' }
  if (/semana que vem|proxima semana|semana seguinte|7 dias|sete dias|\bsemana\b/.test(t)) {
    return { dias: 7, rotulo: 'semana que vem' }
  }
  const n = interpretarNumero(t)
  if (n != null && n > 0 && n <= 365 && /\bdias?\b/.test(t)) {
    return { dias: Math.round(n), rotulo: `próximos ${Math.round(n)} dias` }
  }
  return { dias: padrao, rotulo: 'semana que vem' }
}

// ═══════════════════════════════════════════════════════════════════════════
// TELEFONE
// ═══════════════════════════════════════════════════════════════════════════

/** Só os dígitos do telefone; devolve null se não parecer telefone brasileiro. */
export function interpretarTelefone(entrada: unknown): string | null {
  const d = String(entrada ?? '').replace(/\D+/g, '')
  const sem55 = d.startsWith('55') && d.length > 11 ? d.slice(2) : d
  return sem55.length === 10 || sem55.length === 11 ? sem55 : null
}
