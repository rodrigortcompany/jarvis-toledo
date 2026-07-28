// Explosão de receita (BOM) — PLANO 1.3 (RECEITA) e 3.6.
// No original isso era parser de string do nome do produto; aqui é estruturado.
// Regras de substituição:
//   PINTURA SUPERIOR <cor>  → troca o material da FACE_SUPERIOR pelo material da cor
//   PINTURA INFERIOR <cor>  → idem FACE_INFERIOR
//   PINTURA ELETROSTÁTICA   → ignora (cor é do próprio aço, não troca bobina)
//   FILME                   → seleciona variante que contém material de categoria FILME

export type Face = 'FACE_SUPERIOR' | 'FACE_INFERIOR'

export interface ItemReceita {
  material_id: string
  qtd_por_metro: number
  papel?: Face | null
}

export interface VarianteReceita {
  nome: string
  tipo_isolante: string | null
  espessura_mm: number | null
  itens: ItemReceita[]
}

export interface Receita {
  produto_id: string
  base: ItemReceita[]
  variantes: VarianteReceita[]
}

export type TipoPintura = 'SUPERIOR' | 'INFERIOR' | 'ELETROSTATICA'

export interface OpcoesItem {
  isolante?: { tipo: string; espessura_mm: number } | null
  pintura?: { tipo: TipoPintura; cor: string } | null
  com_filme?: boolean
}

/** Resolve o material de pintura para uma face+cor. Vem do cadastro (categoria BOBINA pintada). */
export type ResolverMaterialPintura = (face: Face, cor: string) => string | null

export interface MaterialExplodido {
  material_id: string
  qtd_por_metro: number
}

export class ErroReceita extends Error {
  constructor(
    public codigo: 'VARIANTE_NAO_ENCONTRADA' | 'MATERIAL_PINTURA_NAO_ENCONTRADO' | 'VARIANTE_FILME_NAO_ENCONTRADA',
    msg: string,
  ) {
    super(msg)
  }
}

/**
 * Explode a receita de um item em materiais/m².
 * `materiaisFilme`: ids de materiais categoria FILME (p/ achar a variante com filme).
 */
/**
 * Peso de aço por metro da bobina escolhida em CADA FACE.
 *
 * ORIGEM (Rodrigo, 27/07/2026): "TR25 ou 40 tem 0,40 ou 0,50. Sanduíche também
 * 0,40 ou 0,50 — às vezes a pessoa coloca 0,50 na parte de cima do sanduíche."
 *
 * A espessura é ESCOLHA DO PEDIDO, e no sanduíche pode diferir entre as faces.
 * Por isso não cabe um valor fixo na receita do produto: o consumo de aço de cada
 * face sai da cor/bobina que foi escolhida para ela. Ausente = usa o da receita.
 */
export type PesoPorFace = Partial<Record<Face, number | null>>

export function explodirReceita(
  receita: Receita,
  opcoes: OpcoesItem,
  resolverPintura: ResolverMaterialPintura,
  materiaisFilme: Set<string> = new Set(),
  pesoPorFace: PesoPorFace = {},
): MaterialExplodido[] {
  // 1) Seleciona variante
  let variante: VarianteReceita | null = null

  if (opcoes.com_filme) {
    variante =
      receita.variantes.find(
        (v) =>
          v.itens.some((i) => materiaisFilme.has(i.material_id)) &&
          (opcoes.isolante == null ||
            (v.tipo_isolante === opcoes.isolante.tipo && v.espessura_mm === opcoes.isolante.espessura_mm)),
      ) ?? null
    if (!variante) throw new ErroReceita('VARIANTE_FILME_NAO_ENCONTRADA', 'Nenhuma variante com filme para este produto')
  } else if (opcoes.isolante) {
    variante =
      receita.variantes.find(
        (v) => v.tipo_isolante === opcoes.isolante!.tipo && v.espessura_mm === opcoes.isolante!.espessura_mm,
      ) ?? null
    if (!variante) {
      throw new ErroReceita(
        'VARIANTE_NAO_ENCONTRADA',
        `Variante ${opcoes.isolante.tipo} ${opcoes.isolante.espessura_mm}mm não cadastrada`,
      )
    }
  }

  // 2) Base + variante
  const itens: ItemReceita[] = [...receita.base.map((i) => ({ ...i })), ...(variante?.itens.map((i) => ({ ...i })) ?? [])]

  // 3) Substituição de pintura
  if (opcoes.pintura && opcoes.pintura.tipo !== 'ELETROSTATICA') {
    const face: Face = opcoes.pintura.tipo === 'SUPERIOR' ? 'FACE_SUPERIOR' : 'FACE_INFERIOR'
    const alvo = itens.find((i) => i.papel === face)
    if (alvo) {
      const novoMaterial = resolverPintura(face, opcoes.pintura.cor)
      if (!novoMaterial) {
        throw new ErroReceita(
          'MATERIAL_PINTURA_NAO_ENCONTRADO',
          `Material de pintura ${face} cor ${opcoes.pintura.cor} não cadastrado`,
        )
      }
      alvo.material_id = novoMaterial
    }
  }
  // ELETROSTATICA: ignora — a cor é do próprio aço.

  // 3.1) Peso da bobina de cada face: quem manda é a cor escolhida no pedido,
  // não o valor da receita (que vira só fallback quando a cor não foi informada).
  for (const i of itens) {
    if (!i.papel) continue
    const kgMetro = pesoPorFace[i.papel]
    if (kgMetro != null && Number.isFinite(kgMetro) && kgMetro > 0) i.qtd_por_metro = kgMetro
  }

  // 4) Consolida por material
  const mapa = new Map<string, number>()
  for (const i of itens) {
    mapa.set(i.material_id, (mapa.get(i.material_id) ?? 0) + i.qtd_por_metro)
  }
  return [...mapa.entries()].map(([material_id, qtd_por_metro]) => ({ material_id, qtd_por_metro }))
}

/**
 * Consumo teórico de um item: materiais × METROS LINEARES de telha.
 *
 * ORIGEM (Rodrigo, 27/07/2026): "largura útil não afeta consumo de material,
 * apenas a largura final da telha. Consumo sempre vai ser o mesmo, da chapa de
 * aço igual a volume."
 *
 * A chapa entra plana com largura fixa na perfiladeira — o perfil só decide
 * quanto daquele metro vira cobertura. Antes isto multiplicava pela ÁREA, então
 * o consumo mudava com a largura útil: subestimava o aço nos perfis mais estreitos.
 */
export function consumoTeorico(explodido: MaterialExplodido[], metros: number): MaterialExplodido[] {
  return explodido.map((m) => ({ material_id: m.material_id, qtd_por_metro: m.qtd_por_metro * metros }))
}
