/**
 * PRODUÇÃO INTERNA — o que a fábrica precisa produzir PARA SI MESMA.
 *
 * ORIGEM (call, item §8 do MELHORIAS_MAPA_MENTAL). Não estava no mapa mental;
 * surgiu na conversa, e o Rodrigo reconheceu na hora que não tinha imaginado:
 *   "a gente tem um PCP que é produção pro cliente; seria legal ter também uma
 *    produção interna."
 *
 * O problema real, na fala do Kaique:
 *   "Toda semana tem que ir lá e fazer conferência de quantos blocos de EPS tem,
 *    fazer a soma pra passar pra mim quanto falta comprar pra semana que vem."
 *   "Semana que vem eu preciso de 2.600 placas; ela me passou que tem só 1.000 em
 *    estoque, então eu sei que tenho que comprar mais 2.000."
 *
 * Hoje isso é contagem manual. Aqui vira relatório a partir da programação.
 *
 * ⚠️ RESTRIÇÃO DE SETUP (é o que define o agrupamento):
 *   "Você regula a máquina, desmonta a linha de fios pra cortar. Se corta dois
 *    pedidos e volta, perde 40 minutos regulando de novo. Tem que cortar POR MODELO."
 * Por isso a ordem de corte agrupa por MODELO, nunca por pedido.
 */

export interface ConsumoDeOP {
  /** Modelo/tipo do produto da OP — é a chave do agrupamento de corte. */
  modelo: string
  material_id: string
  material: string
  /** Quantidade absoluta já calculada na geração da OP (consumo_calculado). */
  qtd: number
}

export interface SaldoMaterial {
  material_id: string
  saldo: number
}

export interface LinhaNecessidade {
  material_id: string
  material: string
  /** Total exigido pela programação do período. */
  necessario: number
  em_estoque: number
  /** Quanto falta produzir/comprar. Nunca negativo. */
  falta: number
  /** Sobra quando o estoque cobre — ajuda a decidir se nem precisa cortar. */
  sobra: number
}

export interface GrupoDeCorte {
  modelo: string
  itens: { material_id: string; material: string; qtd: number }[]
  total: number
}

export interface PlanoProducaoInterna {
  linhas: LinhaNecessidade[]
  grupos: GrupoDeCorte[]
  totalNecessario: number
  totalFalta: number
}

function arred(n: number): number {
  return Math.round(n * 1000) / 1000
}

/**
 * Monta o plano: quanto cada material é exigido pela programação, quanto tem em
 * estoque, e o que falta — mais a ordem de corte agrupada por modelo.
 *
 * `consumos` já vem filtrado pelos materiais que interessam (EPS) e pelo período.
 */
export function montarPlanoInterno(consumos: ConsumoDeOP[], saldos: SaldoMaterial[]): PlanoProducaoInterna {
  const saldoPor = new Map(saldos.map((s) => [s.material_id, Number(s.saldo) || 0]))

  // ── Necessidade por material ──
  const porMaterial = new Map<string, { material: string; necessario: number }>()
  for (const c of consumos) {
    const q = Number(c.qtd)
    if (!Number.isFinite(q) || q <= 0) continue
    const atual = porMaterial.get(c.material_id)
    if (atual) atual.necessario += q
    else porMaterial.set(c.material_id, { material: c.material, necessario: q })
  }

  const linhas: LinhaNecessidade[] = [...porMaterial.entries()]
    .map(([material_id, v]) => {
      const necessario = arred(v.necessario)
      const em_estoque = arred(saldoPor.get(material_id) ?? 0)
      const diff = arred(necessario - em_estoque)
      return {
        material_id,
        material: v.material,
        necessario,
        em_estoque,
        falta: diff > 0 ? diff : 0,
        sobra: diff < 0 ? arred(-diff) : 0,
      }
    })
    .sort((a, b) => b.falta - a.falta || a.material.localeCompare(b.material, 'pt-BR'))

  // ── Ordem de corte agrupada por MODELO (setup da máquina) ──
  const porModelo = new Map<string, Map<string, { material: string; qtd: number }>>()
  for (const c of consumos) {
    const q = Number(c.qtd)
    if (!Number.isFinite(q) || q <= 0) continue
    const mapa = porModelo.get(c.modelo) ?? new Map()
    const atual = mapa.get(c.material_id)
    if (atual) atual.qtd += q
    else mapa.set(c.material_id, { material: c.material, qtd: q })
    porModelo.set(c.modelo, mapa)
  }

  const grupos: GrupoDeCorte[] = [...porModelo.entries()]
    .map(([modelo, mapa]) => {
      const itens = [...mapa.entries()]
        .map(([material_id, v]) => ({ material_id, material: v.material, qtd: arred(v.qtd) }))
        .sort((a, b) => b.qtd - a.qtd)
      return { modelo, itens, total: arred(itens.reduce((s, i) => s + i.qtd, 0)) }
    })
    // Maior volume primeiro: começa pelo setup que rende mais antes de trocar.
    .sort((a, b) => b.total - a.total)

  return {
    linhas,
    grupos,
    totalNecessario: arred(linhas.reduce((s, l) => s + l.necessario, 0)),
    totalFalta: arred(linhas.reduce((s, l) => s + l.falta, 0)),
  }
}

/**
 * Blocos a comprar a partir das placas que faltam.
 * Kaique: "ela sabe quantos blocos ela tem, e cada bloco ela sabe quantas peças saem".
 * Arredonda para cima: meio bloco não se compra.
 */
export function blocosNecessarios(placasFaltando: number, placasPorBloco: number): number | null {
  if (!Number.isFinite(placasPorBloco) || placasPorBloco <= 0) return null
  if (!Number.isFinite(placasFaltando) || placasFaltando <= 0) return 0
  return Math.ceil(placasFaltando / placasPorBloco)
}

/**
 * O nome do material casa com o que a pessoa falou?
 *
 * ⚠️ NÃO pode ser `includes` de substring. Descoberto testando a pergunta real do
 * Rodrigo: ela pergunta "EPS 30" e o material se chama "EPS (isopor) Trapézio de
 * 30" — como substring não casa, e o Luís responderia com toda a confiança que
 * "não precisa de nada". Resposta errada e confiante é pior que não responder.
 *
 * Regra: quebra a busca em palavras e exige que TODAS apareçam, em qualquer
 * ordem. Ignora acento, caixa e pontuação.
 */
export function casaMaterial(nome: string, busca: string): boolean {
  const normalizar = (t: string) =>
    t
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  const alvo = normalizar(nome)
  const termos = normalizar(busca).split(/\s+/).filter(Boolean)
  if (termos.length === 0) return true
  return termos.every((t) => alvo.includes(t))
}
