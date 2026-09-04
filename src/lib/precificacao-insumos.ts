// Leitura do cadastro de INSUMOS e MARGENS — a ponte entre o banco e o domínio.
//
// Os insumos vivem em duas tabelas por decisão da migration 047: bobina em
// `toledo_cores` (que já tinha nome, NATURAL/PP e peso por metro) e cola/isolante
// em `toledo_materiais` (que já servia o estoque). Criar um cadastro paralelo
// daria duas verdades para o custo da mesma bobina.
//
// Este arquivo esconde essa divisão: quem chama recebe UMA lista de insumos, no
// formato que `domain/composicao-telha` consome.

import { db } from '@/lib/data'
import {
  chaveDaEspessuraNominal,
  composicaoDaTelha,
  tipoPorId,
  type CoresPintura,
  type InsumoCadastrado, perfisDeTrapezio } from '@/domain/composicao-telha'
import {
  compararComMatriz,
  MARGENS_DA_CALCULADORA,
  origemDe,
  margensDoTipo,
  type MarkupPorFaixa,
  precoCalculado,
  precosNaFaixa,
  type Margens,
  type MargensDoTipo,
  type OrigemPreco,
} from '@/domain/margem'
import type { PrecoItem } from '@/domain/precificacao'
import type { TabelaPreco } from '@/domain/tabela-preco'

export interface CatalogoInsumos {
  insumos: InsumoCadastrado[]
  pinturas: CoresPintura[]
  /** O PADRÃO. Vale para tipo que não tem margem própria em `margensPorTipo`. */
  margens: Margens
  /**
   * Margem por TIPO de telha (migration 058) — a planilha "Precificação 2026"
   * sempre teve, e o sistema tinha uma só. Use sempre via `margensDoTipo`,
   * nunca leia direto: é ela que garante o fallback para o padrão.
   */
  margensPorTipo: Record<string, MargensDoTipo>
  origem: OrigemPreco
  /** Cores de bobina com o `tipo` do cadastro — alimenta a regra da eletrostática. */
  coresBobina: { nome: string; tipo: string }[]
}

/** `numeric` do Postgres chega como string; nunca confiar no tipo do driver. */
function n(v: unknown): number {
  const x = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(x) ? x : 0
}

/**
 * Tudo que o orçamento precisa para calcular preço, numa consulta só.
 *
 * ⚠️ Bobina SEM custo cadastrado fica de fora da lista. Se entrasse com custo
 * zero, a telha daquela cor sairia por ~R$ 0 e a trava do mínimo aprovaria — foi
 * assim que a trava ficou muda em julho. Faltando o insumo, a composição devolve
 * "faltando" e a tela explica; nunca um preço errado.
 */
export async function carregarCatalogo(): Promise<CatalogoInsumos> {
  const svc = db()

  const [coresRes, matsRes, margensTipoRes, cfgRes] = await Promise.all([
    svc.from('toledo_cores').select('nome, tipo, custo_bruto, icms_pct, ipi_pct, pis_cofins_pct, frete, peso_kg_por_metro, preco_adicional_m2, codigo_bobina, ordem, ativo, material_id, codigo_bobina_sem_nf, custo_bruto_sem_nf, icms_pct_sem_nf, ipi_pct_sem_nf, pis_cofins_pct_sem_nf, frete_sem_nf'),
    svc.from('toledo_materiais').select('id, nome, unidade, custo_referencia, icms_pct, ipi_pct, pis_cofins_pct, frete, peso_kg_por_metro, peso_kg_por_unidade, grupo_preco, chave_preco, rotulo_preco, usa_no_preco, ativo').eq('usa_no_preco', true),
    // Margem POR TIPO de telha (migration 058) — a planilha sempre teve, o
    // sistema tinha uma só. Tipo sem linha aqui cai no padrão da config.
    svc.from('toledo_margens_tipo').select('*'),
    svc.from('toledo_precificacao_config').select('*').eq('id', 1).maybeSingle(),
  ])

  type LinhaCor = {
    nome: string; tipo: string; custo_bruto: unknown; icms_pct: unknown; ipi_pct: unknown
    pis_cofins_pct: unknown; frete: unknown; peso_kg_por_metro: unknown; preco_adicional_m2: unknown
    codigo_bobina: string | null; ordem: number | null; ativo: boolean | null
    /** A ponte para o estoque (migration 050) — nulo em Grafite/Amadeirado, de propósito. */
    material_id: string | null
    /** A bobina que vale SEM NOTA (migration 057) — nula em tudo que não troca. */
    codigo_bobina_sem_nf: string | null; custo_bruto_sem_nf: unknown; icms_pct_sem_nf: unknown
    ipi_pct_sem_nf: unknown; pis_cofins_pct_sem_nf: unknown; frete_sem_nf: unknown
  }
  const cores = (coresRes.data ?? []) as unknown as LinhaCor[]

  const bobinas = cores
    .filter((c) => (c.tipo === 'NATURAL' || c.tipo === 'PP') && c.ativo !== false)
    .filter((c) => n(c.custo_bruto) > 0)
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
    .map<InsumoCadastrado>((c) => ({
      grupo: 'BOBINA',
      nome: c.nome,
      // A cor é escolhida pelo NOME na tela — é o que já está gravado em
      // `toledo_negocio_produtos.cor_interna/externa` e na matriz antiga.
      chave: c.nome,
      codigo: c.codigo_bobina ?? c.nome,
      natural: c.tipo === 'NATURAL',
      custo_bruto: n(c.custo_bruto),
      icms_pct: n(c.icms_pct),
      ipi_pct: n(c.ipi_pct),
      pis_cofins_pct: n(c.pis_cofins_pct),
      frete: n(c.frete),
      unidade: 'kg',
      peso_kg_por_metro: n(c.peso_kg_por_metro),
      // Bobina: o peso por metro serve para o custo E para a carga.
      peso_unitario_kg: n(c.peso_kg_por_metro),
      // A ponte para o estoque (migration 050): `toledo_cores.material_id` →
      // `toledo_materiais.id`. Nula em cor sem material correspondente.
      material_id: c.material_id,
      // A bobina que vale SEM NOTA, quando é outra (migration 057). Só as
      // Natural trocam: sem nota a Toledo usa a importada. `undefined` em tudo
      // que não troca — aí o bruto sai do mesmo insumo, como sempre.
      sem_nf:
        n(c.custo_bruto_sem_nf) > 0
          ? {
              custo_bruto: n(c.custo_bruto_sem_nf),
              icms_pct: n(c.icms_pct_sem_nf),
              ipi_pct: n(c.ipi_pct_sem_nf),
              pis_cofins_pct: n(c.pis_cofins_pct_sem_nf),
              frete: n(c.frete_sem_nf),
            }
          : undefined,
    }))

  type LinhaMat = {
    id: string; nome: string; unidade: string; custo_referencia: unknown; icms_pct: unknown; ipi_pct: unknown
    pis_cofins_pct: unknown; frete: unknown; peso_kg_por_metro: unknown; peso_kg_por_unidade: unknown
    grupo_preco: string | null; chave_preco: string | null; rotulo_preco: string | null; ativo: boolean | null
  }
  const mats = ((matsRes.data ?? []) as unknown as LinhaMat[])
    .filter((m) => m.ativo !== false && m.grupo_preco && m.chave_preco)
    .map<InsumoCadastrado>((m) => ({
      grupo: m.grupo_preco as InsumoCadastrado['grupo'],
      // O estoque chama de "Trapézio de 30" o que a calculadora chama de "28 mm".
      // A vendedora vê o rótulo; o almoxarifado continua com o nome dele.
      nome: m.rotulo_preco ?? m.nome,
      chave: m.chave_preco!,
      codigo: m.nome,
      custo_bruto: n(m.custo_referencia),
      icms_pct: n(m.icms_pct),
      ipi_pct: n(m.ipi_pct),
      pis_cofins_pct: n(m.pis_cofins_pct),
      frete: n(m.frete),
      // `un`/`m2` do cadastro de estoque é peça para a precificação: cada peça
      // corresponde a um metro de telha. Só `kg` usa peso.
      unidade: m.unidade === 'kg' ? 'kg' : 'pc',
      peso_kg_por_metro: n(m.peso_kg_por_metro),
      // EPS é por peça: o que pesa é a peça, e entra uma por metro de telha.
      peso_unitario_kg: n(m.peso_kg_por_unidade) || n(m.peso_kg_por_metro),
      // Cola/EPS NÃO precisam de ponte: este insumo já É a linha de
      // `toledo_materiais` que a receita referencia por `material_id`.
      material_id: m.id,
    }))

  const pinturas = cores
    .filter((c) => c.tipo === 'ELETROSTATICA' && c.ativo !== false && n(c.preco_adicional_m2) > 0)
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
    .map<CoresPintura>((c) => ({ nome: c.nome, valor: n(c.preco_adicional_m2) }))

  const cfg = cfgRes.data as Record<string, unknown> | null

  // Margem por TIPO, indexada pelo nome do tipo como o cadastro escreve.
  const margensPorTipo: Record<string, MargensDoTipo> = {}
  for (const l of (margensTipoRes.data ?? []) as Record<string, unknown>[]) {
    const t = String(l.tipo ?? '').trim()
    if (!t) continue
    margensPorTipo[t] = {
      com_papel: {
        ACIMA_100: n(l.markup_com_papel_acima_100),
        ACIMA_50: n(l.markup_com_papel_acima_50),
        ABAIXO_50: n(l.markup_com_papel_abaixo_50),
      },
      sem_papel: {
        ACIMA_100: n(l.markup_sem_papel_acima_100),
        ACIMA_50: n(l.markup_sem_papel_acima_50),
        ABAIXO_50: n(l.markup_sem_papel_abaixo_50),
      },
      revenda: revendaDaLinha(l),
    }
  }

  return {
    insumos: [...bobinas, ...mats],
    pinturas,
    margens: cfg ? margensDaLinha(cfg) : MARGENS_DA_CALCULADORA,
    margensPorTipo,
    origem: origemDe(cfg?.origem_preco),
    coresBobina: cores.filter((c) => c.tipo === 'NATURAL' || c.tipo === 'PP').map((c) => ({ nome: c.nome, tipo: c.tipo })),
  }
}

/**
 * A revenda de uma linha de configuração — as três faixas, ou `null`.
 *
 * 🔴 `n()` NÃO SERVE AQUI. Ele transforma nulo em zero, e zero é um markup
 * válido que venderia a telha pelo custo. A revenda precisa distinguir "não
 * configurado" de "configurado como zero", então lê os três campos crus e só
 * devolve objeto quando os TRÊS existem. Meio preenchido é não preenchido.
 */
function revendaDaLinha(l: Record<string, unknown>): MarkupPorFaixa | null {
  const brutos = [l.markup_revenda_acima_100, l.markup_revenda_acima_50, l.markup_revenda_abaixo_50]
  if (brutos.some((v) => v == null || !Number.isFinite(Number(v)))) return null
  return {
    ACIMA_100: Number(brutos[0]),
    ACIMA_50: Number(brutos[1]),
    ABAIXO_50: Number(brutos[2]),
  }
}

export function margensDaLinha(cfg: Record<string, unknown>): Margens {
  return {
    com_papel: {
      ACIMA_100: n(cfg.markup_com_papel_acima_100),
      ACIMA_50: n(cfg.markup_com_papel_acima_50),
      ABAIXO_50: n(cfg.markup_com_papel_abaixo_50),
    },
    sem_papel: {
      ACIMA_100: n(cfg.markup_sem_papel_acima_100),
      ACIMA_50: n(cfg.markup_sem_papel_acima_50),
      ABAIXO_50: n(cfg.markup_sem_papel_abaixo_50),
    },
    revenda: revendaDaLinha(cfg),
    adicional_limpeza: n(cfg.adicional_limpeza),
  }
}

// ─── O preço vigente de um item ─────────────────────────────────────────────

/**
 * O PREÇO QUE VALE AGORA, pela origem configurada.
 *
 * 🔴 EXISTE POR UM BUG QUE FOI AO AR EM 07/08/2026 E DUROU UM DIA.
 *
 * A tela passou a calcular pelos insumos, mas a server action continuou
 * consultando `toledo_precos_matriz`. O resultado foi pior do que preço errado:
 * a vendedora via R$ 108,09 na tela, clicava em salvar, e o servidor recusava
 * dizendo que o mínimo era R$ 121,75 — o mínimo da tabela ANTIGA. Ninguém
 * conseguia lançar produto, e a mensagem de erro apontava para o lugar errado.
 *
 * A lição é a de sempre: quando existem DUAS origens de preço, as duas pontas
 * têm que perguntar para a mesma. Por isso esta função é a única resposta para
 * "quanto custa este item", e tanto a tela quanto a action passam por ela.
 */
export interface SelecaoDoItem {
  tipo_telha?: string | null
  maquina?: string | null
  espessura_mm?: number | null
  cor_interna?: string | null
  cor_externa?: string | null
  /** Cores de eletrostática — entram na composição e recebem margem. */
  eletrostatica_superior?: string | null
  eletrostatica_inferior?: string | null
}

/**
 * O preço, mais o CUSTO que o formou — R$/m de composição, líquido e bruto.
 *
 * Só o caminho dos insumos tem um custo pra devolver: a composição É a lista de
 * insumos que entra na telha. A matriz não tem — é tabela pronta, preço final
 * que o Kaique já calculou, sem os insumos que o formam. Por isso este campo
 * mora aqui, e não em `PrecoItem`: quem lê o preço da matriz não deve achar que
 * tem custo onde não há nenhum.
 */
export interface PrecoComCusto extends PrecoItem {
  /** R$/m, com crédito de ICMS e PIS/COFINS — o que entra na conta "com nota". */
  custoLiquido: number
  /** R$/m, sem o crédito — o que entra na conta "sem nota". */
  custoBruto: number
}

/**
 * Devolve `null` quando a composição não fecha (falta insumo), para quem chama
 * cair na matriz. Nunca soma pela metade.
 */
export function precoPorInsumos(
  sel: SelecaoDoItem,
  metros: number,
  tabela: TabelaPreco,
  cat: CatalogoInsumos,
): PrecoComCusto | null {
  if (cat.origem !== 'INSUMOS') return null
  const tipo = tipoPorId(sel.tipo_telha)
  if (!tipo || !sel.maquina) return null

  const r = composicaoDaTelha(
    {
      tipo: tipo.id,
      maquina: sel.maquina,
      espessura: chaveDaEspessuraNominal(sel.espessura_mm),
      // Chapa única guarda a cor ora em interna, ora em externa.
      cor_unica: sel.cor_interna ?? sel.cor_externa,
      cor_interna: sel.cor_interna,
      cor_externa: sel.cor_externa,
      // A pintura entra AQUI e recebe markup junto com o resto (Rodrigo,
      // 07/08/2026). Quem chamar esta função NÃO deve somar o adicional de novo
      // depois — seria cobrar a tinta duas vezes.
      pintura_superior: sel.eletrostatica_superior ?? null,
      pintura_inferior: sel.eletrostatica_inferior ?? null,
    },
    { insumos: cat.insumos, pinturas: cat.pinturas, adicionalLimpeza: cat.margens.adicional_limpeza },
  )
  if (!r.ok) return null
  // 🔴 A MARGEM É DO TIPO. Passar `cat.margens` aqui faria toda telha sair pelo
  // markup da Termo — que é exatamente o defeito que a conferência de 17/08
  // mediu: a Simples saía 7,4% abaixo da tabela da fábrica, R$ 4,32 por metro.
  const preco = precoCalculado(r.custo, margensDoTipo(cat.margens, cat.margensPorTipo, tipo.id), metros, tabela)
  // O custo é o de UM METRO da composição (`r.custo`), não recalculado — o
  // mesmo número que formou o preço acima. Ver `custo-historico.ts` para quem
  // lê isto depois de gravado.
  return { ...preco, custoLiquido: r.custo.totalLiquido, custoBruto: r.custo.totalBruto }
}

// ─── Comparação com a matriz ────────────────────────────────────────────────

export interface LinhaComparacao {
  tipo: string
  produto: string
  antesCheio: number
  antesPiso: number | null
  depoisCheio: number
  depoisPiso: number
  variacaoCheioPct: number
}

export interface ResumoPorTipo {
  tipo: string
  produtos: number
  variacaoMediaPct: number
  variacaoMinPct: number
  variacaoMaxPct: number
}

export interface Comparativo {
  linhas: LinhaComparacao[]
  resumo: ResumoPorTipo[]
  /** Produtos da matriz que o motor por insumo ainda não sabe calcular. */
  naoCobertos: { tipo: string; quantos: number; motivo: string }[]
  /**
   * Produtos em que o preço SEM papel sai MAIOR que o COM papel.
   *
   * Sintoma de margem mal casada: o par 50% (sobre o líquido) × 25% (sobre o
   * bruto) só mantém a ordem certa enquanto bruto/líquido fica abaixo de 1,20, e
   * em insumo com ICMS de 18% essa razão é 1,33. O sistema não quebra — o mínimo
   * é grampeado no preço de tabela — mas comercialmente está errado, e quem
   * decide a margem precisa ver quantos são.
   */
  invertidos: { produto: string; comPapel: number; semPapel: number }[]
}

/**
 * Roda as 455 linhas da matriz pelo motor novo e devolve o antes × depois.
 *
 * É a tela que impede a troca às cegas. Sem isto, virar a origem do preço seria
 * um clique cujo efeito só apareceria no primeiro orçamento da semana seguinte.
 */
export async function compararComMatrizInteira(cat: CatalogoInsumos): Promise<Comparativo> {
  const { data } = await db()
    .from('toledo_precos_matriz')
    .select('tipo, maquina, espessura_mm, cor_interna, cor_externa, produto_label, preco_cheio_base, preco_piso_base')
    .eq('ativo', true)

  type L = {
    tipo: string; maquina: string; espessura_mm: number | null
    cor_interna: string | null; cor_externa: string | null; produto_label: string | null
    preco_cheio_base: unknown; preco_piso_base: unknown
  }
  const linhasMatriz = (data ?? []) as unknown as L[]

  const linhas: LinhaComparacao[] = []
  const invertidos: Comparativo['invertidos'] = []
  const foraPorTipo = new Map<string, { quantos: number; motivo: string }>()
  const registrarFora = (tipo: string, motivo: string) => {
    const atual = foraPorTipo.get(tipo)
    foraPorTipo.set(tipo, { quantos: (atual?.quantos ?? 0) + 1, motivo: atual?.motivo ?? motivo })
  }

  for (const l of linhasMatriz) {
    const tipo = tipoPorId(l.tipo)
    if (!tipo) {
      registrarFora(l.tipo, 'Tipo ainda não calculado por insumo — falta o insumo cadastrado.')
      continue
    }

    const espessura = chaveDaEspessuraNominal(l.espessura_mm)
    const sel =
      tipo.faces === 1
        ? { tipo: tipo.id, maquina: l.maquina, espessura, cor_unica: l.cor_interna ?? l.cor_externa }
        : { tipo: tipo.id, maquina: l.maquina, espessura, cor_interna: l.cor_interna, cor_externa: l.cor_externa }

    const r = composicaoDaTelha(sel, { insumos: cat.insumos, pinturas: cat.pinturas, adicionalLimpeza: cat.margens.adicional_limpeza })
    if (!r.ok) {
      registrarFora(l.tipo, `Falta cadastro: ${r.faltando.join(', ')}.`)
      continue
    }

    // Comparação sempre na faixa cheia (acima de 100 m), que é a base da matriz.
    const novo = precosNaFaixa(r.custo, cat.margens, 'ACIMA_100')
    if (novo.semPapel > novo.comPapel) {
      invertidos.push({
        produto: l.produto_label ?? `${l.tipo} ${l.maquina}`,
        comPapel: novo.comPapel,
        semPapel: novo.semPapel,
      })
    }
    const c = compararComMatriz({ preco_cheio_base: n(l.preco_cheio_base), preco_piso_base: l.preco_piso_base == null ? null : n(l.preco_piso_base) }, novo)

    linhas.push({
      tipo: l.tipo,
      produto: l.produto_label ?? `${l.tipo} ${l.maquina}`,
      antesCheio: c.antesCheio,
      antesPiso: c.antesPiso,
      depoisCheio: c.depoisCheio,
      depoisPiso: c.depoisPiso,
      variacaoCheioPct: c.variacaoCheioPct,
    })
  }

  const porTipo = new Map<string, number[]>()
  for (const l of linhas) {
    const arr = porTipo.get(l.tipo) ?? []
    arr.push(l.variacaoCheioPct)
    porTipo.set(l.tipo, arr)
  }

  const resumo: ResumoPorTipo[] = [...porTipo.entries()]
    .map(([tipo, vs]) => ({
      tipo,
      produtos: vs.length,
      variacaoMediaPct: Math.round((vs.reduce((s, v) => s + v, 0) / vs.length) * 100) / 100,
      variacaoMinPct: Math.min(...vs),
      variacaoMaxPct: Math.max(...vs),
    }))
    .sort((a, b) => a.tipo.localeCompare(b.tipo))

  return {
    linhas,
    resumo,
    naoCobertos: [...foraPorTipo.entries()].map(([tipo, v]) => ({ tipo, quantos: v.quantos, motivo: v.motivo })),
    invertidos,
  }
}

/**
 * Os PERFIS que a venda pode escolher — máquinas ativas que perfilam trapézio.
 *
 * 🔴 Traz `tipos_produto` porque a `Linha Sanduíche/Forro` é linha de COLAGEM,
 * não perfiladeira: ela monta o sanduíche depois que as chapas já saíram
 * perfiladas, e não responde "qual o modelo da telha". Ela aparecia no seletor
 * do orçamento até 13/08/2026 (Rodrigo: "aqui é somente o MODELO DO TRAPÉZIO").
 */
export async function maquinasAtivas(): Promise<string[]> {
  const { data } = await db()
    .from('toledo_maquinas')
    .select('nome, ativo, tipos_produto')
    .eq('ativo', true)
    .order('nome')
  return perfisDeTrapezio((data ?? []) as { nome: string; tipos_produto: string[] | null }[])
}
