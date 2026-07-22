// Regras puras do PLANO DE CONTAS gerencial (árvore auto-relacionada) e dos
// agregadores que alimentam o DRE. SEM Next/Supabase.

export type GrupoConta = 'RECEITA' | 'DEDUCAO' | 'CMV' | 'DESP_OPERACIONAL' | 'DESP_FINANCEIRA'

export interface ContaPlano {
  id: string
  codigo: string | null
  nome: string
  grupo: GrupoConta
  parent_id: string | null
  tipo: 'SINTETICA' | 'ANALITICA'
  ordem: number
  ativo: boolean
}
export interface NoConta extends ContaPlano {
  filhos: NoConta[]
}

/** Grupos na ordem do DRE. `sinal` = +1 entra, −1 reduz o resultado. */
export const GRUPOS: { valor: GrupoConta; rotulo: string; sinal: 1 | -1 }[] = [
  { valor: 'RECEITA', rotulo: 'Receitas', sinal: 1 },
  { valor: 'DEDUCAO', rotulo: 'Deduções da Receita', sinal: -1 },
  { valor: 'CMV', rotulo: 'Custo dos Produtos Vendidos', sinal: -1 },
  { valor: 'DESP_OPERACIONAL', rotulo: 'Despesas Operacionais', sinal: -1 },
  { valor: 'DESP_FINANCEIRA', rotulo: 'Despesas Financeiras', sinal: -1 },
]

export function rotuloGrupo(g: GrupoConta): string {
  return GRUPOS.find((x) => x.valor === g)?.rotulo ?? g
}
export function sinalGrupo(g: GrupoConta): 1 | -1 {
  return GRUPOS.find((x) => x.valor === g)?.sinal ?? -1
}

/** Monta a árvore (raízes = parent_id nulo/ausente), ordenada por (ordem, nome). */
export function arvorePlanoContas(contas: ContaPlano[]): NoConta[] {
  const nos = new Map<string, NoConta>()
  for (const c of contas) nos.set(c.id, { ...c, filhos: [] })
  const raizes: NoConta[] = []
  for (const c of contas) {
    const no = nos.get(c.id)!
    if (c.parent_id && nos.has(c.parent_id)) nos.get(c.parent_id)!.filhos.push(no)
    else raizes.push(no)
  }
  const ord = (a: NoConta, b: NoConta) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR')
  const ordena = (lista: NoConta[]) => {
    lista.sort(ord)
    lista.forEach((n) => ordena(n.filhos))
  }
  ordena(raizes)
  return raizes
}

/** Só as contas ANALÍTICAS ativas (as que recebem lançamento). */
export function contasLancaveis(contas: ContaPlano[]): ContaPlano[] {
  return contas.filter((c) => c.ativo && c.tipo === 'ANALITICA')
}

/** Total por conta (conta_id → soma, 2 casas). Ignora lançamento sem conta. */
export function somarPorConta(lancamentos: { conta_id: string | null; valor: number }[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const l of lancamentos) {
    if (!l.conta_id) continue
    const v = Number.isFinite(l.valor) ? l.valor : 0
    m.set(l.conta_id, Math.round(((m.get(l.conta_id) ?? 0) + v) * 100) / 100)
  }
  return m
}

/** Total por grupo do DRE, dado o mapa conta_id → grupo. */
export function somarPorGrupo(
  lancamentos: { conta_id: string | null; valor: number }[],
  contaGrupo: Map<string, GrupoConta>,
): Record<GrupoConta, number> {
  const base: Record<GrupoConta, number> = {
    RECEITA: 0,
    DEDUCAO: 0,
    CMV: 0,
    DESP_OPERACIONAL: 0,
    DESP_FINANCEIRA: 0,
  }
  for (const l of lancamentos) {
    if (!l.conta_id) continue
    const g = contaGrupo.get(l.conta_id)
    if (!g) continue
    const v = Number.isFinite(l.valor) ? l.valor : 0
    base[g] = Math.round((base[g] + v) * 100) / 100
  }
  return base
}

/** Mapa conta_id → grupo (helper p/ os agregadores). */
export function mapaContaGrupo(contas: Pick<ContaPlano, 'id' | 'grupo'>[]): Map<string, GrupoConta> {
  return new Map(contas.map((c) => [c.id, c.grupo]))
}
