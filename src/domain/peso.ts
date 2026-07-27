// Peso da carga — PLANO 4.3.
// peso_kg = área_m2 × Σ(qtd_por_metro × peso_kg_por_unidade dos materiais da receita)
// Sem peso_kg_por_unidade no MATERIAL o peso da carga NÃO FECHA (revisão do agente 2).

import type { MaterialExplodido } from './receita'
import { round2 } from './area'

export interface PesoMaterial {
  material_id: string
  peso_kg_por_unidade: number
}

export class ErroPeso extends Error {
  constructor(public material_id: string) {
    super(`Material ${material_id} sem peso_kg_por_unidade cadastrado — peso da carga não fecha`)
  }
}

/** Peso de um item em kg. Lança erro se algum material não tem peso cadastrado. */
/** Peso do item: consumo por metro × metros lineares (mesma base do consumo). */
export function pesoItemKg(metros: number, explodido: MaterialExplodido[], pesos: Map<string, number>): number {
  let kgPorMetro = 0
  for (const m of explodido) {
    const peso = pesos.get(m.material_id)
    if (peso == null) throw new ErroPeso(m.material_id)
    kgPorMetro += m.qtd_por_metro * peso
  }
  return round2(metros * kgPorMetro)
}

export interface ValidacaoRomaneio {
  excede_peso: boolean
  peca_maior_que_carroceria: boolean
  excede_m2_pratico: boolean
}

/** Validador de romaneio — PLANO 4.3. Peça > carroceria é BLOQUEIO com override registrado. */
export function validarRomaneio(args: {
  total_kg: number
  capacidade_kg: number
  maior_peca_m: number
  comprimento_carroceria_m: number
  total_m2?: number | null
  capacidade_m2_pratica?: number | null
}): ValidacaoRomaneio {
  return {
    excede_peso: args.total_kg > args.capacidade_kg,
    peca_maior_que_carroceria: args.maior_peca_m > args.comprimento_carroceria_m,
    excede_m2_pratico:
      args.total_m2 != null && args.capacidade_m2_pratica != null && args.total_m2 > args.capacidade_m2_pratica,
  }
}
