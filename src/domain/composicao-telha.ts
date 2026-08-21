/**
 * COMPOSIÇÃO DA TELHA — o que entra em UM metro de cada tipo.
 *
 * ORIGEM: calculadora do Kaique (07/08/2026). O rodapé dela resume a regra
 * inteira, e é ela que este arquivo implementa:
 *
 *   "Simples = 1 face · Termoacústica = 2 faces + cola + EPS · Termoforro
 *    (só TM40/980) = 2 faces + cola + EPS Forro · Semitermo = 1 face + cola + EPS"
 *
 * Os NOMES dos tipos são os da planilha (TELHA SIMPLES, TELHA TERMO…), não os da
 * calculadora (simples, termo…). Isso é decisão do Kaique registrada em
 * `precificacao.rotuloTipoTelha`: "o pessoal da fábrica conhece os nomes da
 * planilha, e ver um nome na planilha e outro na tela é o tipo de diferença que
 * faz alguém orçar a telha errada". A calculadora é um rascunho; a planilha é o
 * vocabulário da casa.
 */

import {
  arredondar,
  custoDoInsumo,
  somarComposicao,
  type CustoComposicao,
  type Insumo,
  type ItemComposicao,
} from '@/domain/custo-insumo'
import type { MaterialExplodido } from '@/domain/receita'

// ─── Os tipos ───────────────────────────────────────────────────────────────

export type GrupoIsolante = 'ISOLANTE' | 'ISOLANTE_FORRO'

export interface TipoTelha {
  /** O nome da planilha — o mesmo que já está gravado em pedidos e na matriz. */
  id: string
  /** Como aparece no botão. */
  nome: string
  /** "1ª opção", "2ª opção"… a ordem de venda que o Kaique usa. */
  ordem: string
  /** A composição em uma linha, para o vendedor não precisar decorar. */
  descricao: string
  faces: 1 | 2
  isolante: GrupoIsolante | null
  /** `null` = roda em qualquer máquina. Lista = só nessas. */
  maquinas: string[] | null
}

/**
 * ⚠️ TELHA TERMOPIR não está aqui porque a Toledo PAROU DE FAZER.
 *
 * "eles nao fazem mais PIR por enquanto" (Rodrigo, 07/08/2026). As 84 linhas
 * saíram da venda na migration 048 — desativadas, não apagadas, porque "por
 * enquanto" quer dizer que volta.
 *
 * Quando voltar, são dois passos: cadastrar o insumo PIR com os dados fiscais
 * (custo, ICMS, IPI, PIS/COFINS, frete) e acrescentar o tipo aqui com
 * `isolante: 'ISOLANTE_PIR'`. Sem o insumo, o tipo calcularia preço ZERO — e
 * zero passa em toda validação, que foi como a trava do mínimo ficou muda uma
 * semana em julho. Constitution Art. IV: não inventar imposto para fechar conta.
 */
export const TIPOS_TELHA: TipoTelha[] = [
  {
    id: 'TELHA SIMPLES',
    nome: 'Simples',
    ordem: '1ª opção',
    descricao: '1 face de telha · único material',
    faces: 1,
    isolante: null,
    maquinas: null,
  },
  {
    id: 'TELHA TERMO',
    nome: 'Termoacústica',
    ordem: '2ª opção',
    descricao: '2 faces + cola + EPS',
    faces: 2,
    isolante: 'ISOLANTE',
    maquinas: null,
  },
  {
    id: 'TELHA TERMOFORRO',
    nome: 'Termoforro',
    ordem: '3ª opção',
    descricao: '2 faces + cola + EPS Forro',
    faces: 2,
    isolante: 'ISOLANTE_FORRO',
    // Restrição da calculadora: `MODELOS_POR_TIPO.termoforro = ["TM40/980"]`.
    maquinas: ['TM40/980'],
  },
  {
    id: 'TELHA SEMI TERMO',
    nome: 'Semitermo',
    ordem: '4ª opção',
    descricao: '1 face + cola + EPS',
    faces: 1,
    isolante: 'ISOLANTE',
    maquinas: null,
  },
]

/**
 * O tipo da composição a partir do NOME COMERCIAL do produto.
 *
 * 🔴 A conferência de preço (botão do admin, pedido do Kaique em 18/08/2026)
 * recalcula o custo a partir do item do pedido — e o item guarda o produto, não
 * o tipo. Esta é a ponte.
 *
 * ⚠️ MOSTRAR O INSUMO ERRADO É PIOR QUE NÃO MOSTRAR: a tela existe para conferir
 * antes de liberar o time, e uma tradução errada viraria fonte de erro. Por isso
 * nome desconhecido devolve `null` e a tela diz que não deu, em vez de chutar.
 *
 * ⚠️ A ORDEM IMPORTA e não é alfabética: "Termoforro" e "Semi Termo" CONTÊM
 * "Termo". Casar por ordem de declaração pegaria TELHA TERMO nos três. Os mais
 * específicos vêm primeiro, e o teste fixa isso.
 */
export function tipoDoNomeDoProduto(nome: string | null | undefined): TipoTelha | null {
  const n = String(nome ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
  if (!n.trim()) return null

  // Do mais específico para o mais genérico.
  const REGRAS: [RegExp, string][] = [
    [/TERMOFORRO/, 'TELHA TERMOFORRO'],
    [/SEMI\s*TERMO/, 'TELHA SEMI TERMO'],
    [/TERMO/, 'TELHA TERMO'],
    // Nome comercial da telha de face única: "Trapézio Galvalume".
    [/SIMPLES|TRAPEZIO/, 'TELHA SIMPLES'],
  ]
  for (const [re, id] of REGRAS) if (re.test(n)) return tipoPorId(id)
  return null
}

export function tipoPorId(id: string | null | undefined): TipoTelha | null {
  const k = String(id ?? '').trim().toUpperCase()
  return TIPOS_TELHA.find((t) => t.id === k) ?? null
}

/** Máquinas que o tipo aceita, respeitando o que existe cadastrado. */
/**
 * As máquinas que PERFILAM TRAPÉZIO — as únicas que respondem "qual o modelo da
 * telha" na venda.
 *
 * 🔴 Rodrigo (13/08/2026): "não era pra ter esse modelo LINHA SANDUÍCHE/FORRO.
 * Aqui é somente o MODELO DO TRAPÉZIO da telha."
 *
 * A `Linha Sanduíche/Forro` é a linha de COLAGEM: ela monta o sanduíche depois
 * que as chapas já foram perfiladas, e não define perfil nenhum. Ela aparecia no
 * seletor porque `maquinasDoTipo` devolve TODAS as máquinas ativas quando o tipo
 * não declara as suas — e quase nenhum tipo declara, porque o perfil é escolha
 * da venda, não do cadastro.
 *
 * ⚠️ Máquina sem `tipos_produto` fica de fora: não dá para afirmar que ela
 * perfila trapézio, e chutar traz de volta o problema pela outra ponta.
 */
export function perfisDeTrapezio(maquinas: { nome: string; tipos_produto: string[] | null }[]): string[] {
  return maquinas.filter((m) => (m.tipos_produto ?? []).some((t) => t.startsWith('TRAPEZIO'))).map((m) => m.nome)
}

export function maquinasDoTipo(tipo: TipoTelha | null, todas: string[]): string[] {
  if (!tipo) return todas
  if (!tipo.maquinas) return todas
  return todas.filter((m) => tipo.maquinas!.includes(m))
}

// ─── Insumo como ele chega do cadastro ──────────────────────────────────────

export type GrupoInsumo = 'BOBINA' | 'COLA' | GrupoIsolante

export interface InsumoCadastrado extends Insumo {
  grupo: GrupoInsumo
  /**
   * Quilos deste insumo em UM metro de telha.
   *
   * Na bobina é o peso por metro da chapa; no EPS é o peso da peça (uma por
   * metro). Não é o mesmo que `peso_kg_por_metro`, que só existe em insumo
   * comprado por quilo e serve para o CUSTO — este serve para a CARGA.
   */
  peso_unitario_kg?: number | null
  /** Nome que a vendedora vê — "Natural 0,50", "Cola Flexx", "28 mm". */
  nome: string
  codigo: string
  /**
   * Como o item é escolhido na tela. Nas bobinas é o próprio nome da cor; nos
   * isolantes é a espessura ("28", "48"), que se repete entre EPS e EPS Forro.
   */
  chave: string
  /** Só bobina: chapa nua aceita pintura eletrostática. */
  natural?: boolean
  /**
   * A PONTE PARA O ESTOQUE (migration 050). Bobina: `toledo_cores.material_id`
   * (nulo quando a cor não tem material correspondente — Grafite, Amadeirado).
   * Cola/EPS: o próprio `toledo_materiais.id`, porque esse insumo JÁ É a linha
   * que a receita referencia — não existe segunda tabela para ele.
   */
  material_id?: string | null
}

// ─── A troca silenciosa do TM100 ────────────────────────────────────────────

/**
 * O TM100/952 é trapezoidal e leva um EPS diferente do de 28 mm comum — mais
 * caro (R$ 11,21 contra R$ 8,73). Na calculadora isso é uma linha escondida:
 *
 *   `else if(state.modelo === "TM100/952" && epsKey === "28"){ epsKey = "28T100" }`
 *
 * Se a troca não acontecer, toda telha termo de TM100 sai subfaturada em uns
 * R$ 2 por metro — some no meio do orçamento e ninguém percebe. Por isso ela é
 * função nomeada e testada, não um `if` dentro do cálculo.
 *
 * Vale só para o EPS comum: o EPS Forro não tem versão trapezoidal, e o
 * Termoforro nem roda em TM100.
 */
export const CHAVE_EPS_TRAPEZOIDAL_TM100 = '28T100'
export const MAQUINA_TRAPEZOIDAL = 'TM100/952'

export function chaveIsolanteEfetiva(
  grupo: GrupoIsolante | null,
  chaveEscolhida: string | null | undefined,
  maquina: string | null | undefined,
): string | null {
  const k = String(chaveEscolhida ?? '').trim()
  if (!grupo || !k) return null
  if (grupo === 'ISOLANTE' && String(maquina ?? '').trim() === MAQUINA_TRAPEZOIDAL && k === '28') {
    return CHAVE_EPS_TRAPEZOIDAL_TM100
  }
  return k
}

// ─── O que dá para vender ───────────────────────────────────────────────────

/**
 * AS OPÇÕES DA VENDA SAEM DOS INSUMOS, NÃO DE UM CATÁLOGO.
 *
 * DECISÃO (Rodrigo, 08/08/2026): "não é pra ter 98 produtos, é pra ter somente
 * os insumos e o sistema cria o produto + descrição de acordo com os itens
 * selecionados no orçamento".
 *
 * Antes a cascata era dirigida por `toledo_precos_matriz` — 371 linhas que
 * diziam ao mesmo tempo *o que existe* e *quanto custa*. Desde que o preço
 * passou a nascer do custo (migration 047), a matriz só respondia a primeira
 * pergunta, e mal: uma cor nova cadastrada em Insumos não aparecia para vender
 * até alguém regerar 371 linhas.
 *
 * Agora o que existe de INSUMO define o que dá para vender, e o nome do produto
 * é montado a partir da escolha (`nomeDoProduto`). Cadastrar uma bobina passa a
 * ser o ato completo: ela aparece na venda, tem preço e tem descrição.
 *
 * ⚠️ ISSO AMPLIA O CATÁLOGO. As 371 combinações da matriz viram ~888 — toda
 * cor passa a valer para todo perfil. É o efeito pretendido, mas é bom saber que
 * a vendedora vai enxergar combinação que antes não existia.
 */
export interface OpcaoRotulada {
  valor: string
  rotulo: string
}

export interface OpcoesDaVenda {
  tipos: TipoTelha[]
  maquinas: string[]
  espessuras: OpcaoRotulada[]
  cores: string[]
  /** O tipo leva isolante? Decide se a tela pergunta a espessura. */
  exigeEspessura: boolean
  /**
   * Quantos campos de COR a tela mostra.
   *
   * 🔴 É AQUI QUE MORRE UM BUG DE R$ 16,59/m. Com a cascata vindo da matriz, a
   * telha de uma face mostrava DOIS campos de cor e o preço saía do interno —
   * auto-preenchido com "Natural" mesmo quando a vendedora escolhia pré-pintada
   * no externo, que era o único campo à vista no Semitermo. A fábrica produzia a
   * telha certa e o preço era o da chapa nua.
   *
   * Uma face = UM campo. Sem campo escondido, não há o que divergir.
   */
  faces: 1 | 2
}

/**
 * O que oferecer, dado o que já foi escolhido.
 *
 * `maquinasAtivas` vem do cadastro de máquinas; o resto sai dos insumos. Cada
 * passo só oferece o que tem insumo cadastrado — sem insumo, a opção não
 * aparece, em vez de aparecer e falhar no preço.
 */
export function opcoesDaVenda(
  sel: { tipo?: string | null },
  insumos: InsumoCadastrado[],
  maquinasAtivas: string[],
): OpcoesDaVenda {
  const tipo = tipoPorId(sel.tipo)

  // Só oferece o tipo cuja composição tem TODOS os insumos cadastrados. Tipo
  // que precisa de cola e não tem cola some da lista em vez de dar erro depois.
  const temGrupo = (g: GrupoInsumo) => insumos.some((i) => i.grupo === g)
  const tipos = TIPOS_TELHA.filter(
    (t) => temGrupo('BOBINA') && (!t.isolante || (temGrupo(t.isolante) && temGrupo('COLA'))),
  )

  const grupoIsolante = tipo?.isolante ?? null
  const espessuras = grupoIsolante
    ? insumos
        .filter((i) => i.grupo === grupoIsolante)
        // O EPS trapezoidal do TM100 é uma TROCA automática, não uma escolha.
        // Oferecê-lo faria a vendedora decidir uma coisa que a máquina decide.
        .filter((i) => i.chave !== CHAVE_EPS_TRAPEZOIDAL_TM100)
        // ⚠️ VALOR E RÓTULO SÃO A ESPESSURA NOMINAL (30/50 mm).
        //
        // O `valor` sempre foi nominal, porque é o que o item grava e o que
        // receita, matriz e estoque entendem. O RÓTULO mostrava o nome do
        // insumo — a medida real da placa, 28/48 mm — e isso confundia:
        // Rodrigo (13/08/2026) "tem que aparecer para as VENDEDORAS 30mm ou
        // 50mm, não puxar exatamente o do cadastro de insumos". A vendedora e o
        // cliente falam 30 e 50; 28 e 48 é conversa de quem compra a placa.
        .map((i) => {
          const nominal = espessuraNominalDaChave(i.chave)
          return {
            valor: String(nominal ?? i.chave),
            rotulo: nominal != null ? `${nominal} mm` : i.nome,
          }
        })
        .sort((a, b) => Number(a.valor) - Number(b.valor) || a.valor.localeCompare(b.valor))
    : []

  return {
    tipos,
    maquinas: maquinasDoTipo(tipo, maquinasAtivas),
    espessuras,
    cores: insumos.filter((i) => i.grupo === 'BOBINA').map((i) => i.chave),
    exigeEspessura: grupoIsolante != null,
    faces: tipo?.faces ?? 1,
  }
}

/**
 * ESPESSURA NOMINAL → CHAVE DO INSUMO.
 *
 * A tabela da planilha fala em 30 e 50 mm; a calculadora do Kaique fala em 28 e
 * 48, que é a medida real da mesma bandeja ("Trapézio de 30" no estoque é o
 * "28 mm" da calculadora). Enquanto as duas origens de preço convivem, alguém
 * precisa traduzir.
 *
 * ⚠️ Mora aqui, e não na tela, porque as duas pontas precisam da MESMA
 * tradução: o orçamento (que precifica) e a comparação da tela de Margens (que
 * mostra o antes × depois). Duas cópias deste mapa dariam dois preços para a
 * mesma telha — e o número que aparece na comparação não seria o que a
 * vendedora veria.
 *
 * Espessura que não estiver no mapa passa direto: se o Kaique cadastrar um EPS
 * de 35, ele vale pelo próprio número.
 */
const ESPESSURA_NOMINAL_PARA_CHAVE: Record<number, string> = { 30: '28', 50: '48' }

/**
 * O CAMINHO DE VOLTA: chave do insumo → espessura nominal.
 *
 * O item continua GRAVANDO 30/50, e não 28/48. Não é teimosia: as receitas, a
 * matriz e os materiais do estoque ("EPS Trapézio de 30") todos falam nominal.
 * Gravar 28 quebraria a busca de variante de receita e deixaria os itens antigos
 * num vocabulário e os novos em outro.
 *
 * O 28/48 aparece só no RÓTULO do botão, que é a medida de verdade. Este par de
 * funções é a ponte entre os dois mundos e morre no dia em que as receitas
 * passarem a ser derivadas da composição.
 */
export function espessuraNominalDaChave(chave: string | null | undefined): number | null {
  const k = String(chave ?? '').trim()
  if (!k) return null
  const achado = Object.entries(ESPESSURA_NOMINAL_PARA_CHAVE).find(([, v]) => v === k)
  if (achado) return Number(achado[0])
  const n = Number(k)
  return Number.isFinite(n) ? n : null
}

export function chaveDaEspessuraNominal(mm: number | null | undefined): string | null {
  if (mm == null || !Number.isFinite(Number(mm))) return null
  const n = Number(mm)
  return ESPESSURA_NOMINAL_PARA_CHAVE[n] ?? String(n)
}

// ─── Pintura eletrostática ──────────────────────────────────────────────────

export interface SelecaoTelha {
  tipo: string
  maquina: string
  /** Espessura do isolante, como o Kaique cadastrou ("28", "48"). */
  espessura?: string | null
  /** Face única (Simples e Semitermo). */
  cor_unica?: string | null
  /** Face de baixo (Termo e Termoforro). */
  cor_interna?: string | null
  /** Face de cima (Termo e Termoforro). */
  cor_externa?: string | null
  pintura_superior?: string | null
  pintura_inferior?: string | null
}

export interface FacesPintaveis {
  superior: boolean
  inferior: boolean
}

/**
 * Quais faces aceitam pintura, por tipo.
 *
 * Duas regras se somam:
 *   1. a chapa daquela face tem que ser NATURAL (já era regra do sistema, em
 *      `domain/eletrostatica`) — pré-pintada não recebe eletrostática;
 *   2. o tipo tem que ter aquela face exposta. É aqui que o Termoforro se
 *      distingue: ele tem duas chapas, mas a de baixo é o forro acabado, então a
 *      calculadora libera só a de cima (`pinturaElegivelInferior` devolve false).
 *
 * Semitermo tem uma chapa só e o EPS colado embaixo: pinta em cima apenas.
 */
export function facesPintaveisDoTipo(
  tipo: TipoTelha | null,
  sel: SelecaoTelha,
  ehNatural: (cor: string | null | undefined) => boolean,
): FacesPintaveis {
  if (!tipo) return { superior: false, inferior: false }

  if (tipo.faces === 1) {
    const ok = ehNatural(sel.cor_unica)
    // Simples é chapa nua dos dois lados: pinta em cima, embaixo, ou nos dois.
    if (tipo.isolante === null) return { superior: ok, inferior: ok }
    // Semitermo tem EPS colado embaixo — só a face de cima existe para pintar.
    return { superior: ok, inferior: false }
  }

  const superior = ehNatural(sel.cor_externa)
  if (tipo.id === 'TELHA TERMOFORRO') return { superior, inferior: false }
  return { superior, inferior: ehNatural(sel.cor_interna) }
}

/**
 * Rótulo da face, que muda com o tipo.
 *
 * Na Termoacústica a fábrica fala "interna/externa" (é uma sanduíche); na
 * Simples fala "superior/inferior" (é uma chapa com dois lados). Usar a palavra
 * errada na folha de produção é o jeito mais rápido de a telha voltar pintada do
 * lado errado.
 */
export function rotuloFace(tipo: TipoTelha | null, face: 'superior' | 'inferior'): string {
  if (tipo?.faces === 2 && tipo.id !== 'TELHA TERMOFORRO') {
    return face === 'superior' ? 'Face externa' : 'Face interna'
  }
  return face === 'superior' ? 'Face superior' : 'Face inferior'
}

/**
 * Pintar os DOIS lados de uma Simples cobra limpeza extra.
 *
 * A chapa precisa ser desengraxada e virada entre as demãos — é mão de obra, não
 * tinta, por isso é um valor fixo por metro e não entra por face. Só na Simples:
 * a calculadora não cobra isso na Termoacústica, que já passa pela linha de
 * colagem de qualquer jeito.
 */
export function cobraAdicionalLimpeza(tipo: TipoTelha | null, sel: SelecaoTelha): boolean {
  return tipo?.id === 'TELHA SIMPLES' && !!sel.pintura_superior && !!sel.pintura_inferior
}

// ─── A composição ───────────────────────────────────────────────────────────

export interface CoresPintura {
  /** Nome da cor de eletrostática. */
  nome: string
  /** Adicional em R$ por METRO LINEAR — ver `precificacao.adicionalEletrostaticoPorMetro`. */
  valor: number
}

export interface ContextoComposicao {
  insumos: InsumoCadastrado[]
  pinturas: CoresPintura[]
  adicionalLimpeza: number
}

export type ResultadoComposicao =
  | { ok: true; custo: CustoComposicao }
  | { ok: false; faltando: string[] }

function acharInsumo(
  insumos: InsumoCadastrado[],
  grupo: GrupoInsumo,
  chave: string | null | undefined,
): InsumoCadastrado | null {
  const k = String(chave ?? '').trim().toUpperCase()
  if (!k) return null
  return insumos.find((i) => i.grupo === grupo && i.chave.trim().toUpperCase() === k) ?? null
}

function linha(nome: string, insumo: InsumoCadastrado): ItemComposicao {
  const c = custoDoInsumo(insumo)
  // Insumo comprado por quilo já diz quantos quilos entram no metro; o comprado
  // por peça pesa o que a peça pesa, e entra uma por metro.
  const peso =
    insumo.unidade === 'kg'
      ? Number(insumo.peso_kg_por_metro) || 0
      : Number(insumo.peso_unitario_kg) || 0
  return {
    descricao: nome,
    codigo: insumo.codigo,
    liquido: c.porMetroLiquido,
    bruto: c.porMetroBruto,
    pesoKg: peso,
    // NA UNIDADE DE ESTOQUE do insumo: kg pro que é comprado a quilo (mesmo
    // número do peso), 1 peça por metro pro que é comprado por peça — igual a
    // receita grava `qtd_por_metro: 1` nos itens de EPS (nunca o peso dele).
    qtdPorMetro: insumo.unidade === 'kg' ? peso : 1,
    // `?? undefined` (não `?? null`): mantém os testes existentes que comparam
    // ItemComposicao por igualdade — campo ausente e `undefined` são a mesma
    // coisa para `toEqual`, `null` explícito não seria.
    material_id: insumo.material_id ?? undefined,
  }
}

/**
 * Monta o custo de UM metro da telha escolhida.
 *
 * Devolve a LISTA do que faltou em vez de calcular com o que tem. Composição
 * incompleta que soma mesmo assim é preço mentiroso: some uma bobina e a telha
 * fica 40% mais barata sem nenhum aviso na tela.
 *
 * A pintura entra na composição junto com o material porque é isso que a
 * calculadora faz — o adicional já vem pronto em R$/m e recebe o mesmo markup do
 * resto. (Difere de `precificacao.precoComPintura`, que soma o adicional DEPOIS
 * do preço; ver a nota de migração na tela de Margens.)
 */
export function composicaoDaTelha(sel: SelecaoTelha, ctx: ContextoComposicao): ResultadoComposicao {
  const tipo = tipoPorId(sel.tipo)
  if (!tipo) return { ok: false, faltando: ['Tipo de telha não reconhecido.'] }

  const faltando: string[] = []
  const itens: ItemComposicao[] = []

  // ── Chapas ──
  if (tipo.faces === 1) {
    const b = acharInsumo(ctx.insumos, 'BOBINA', sel.cor_unica)
    if (!b) faltando.push('Cor da telha')
    else itens.push(linha(`Bobina — ${b.nome}`, b))
  } else {
    const bi = acharInsumo(ctx.insumos, 'BOBINA', sel.cor_interna)
    const be = acharInsumo(ctx.insumos, 'BOBINA', sel.cor_externa)
    if (!bi) faltando.push('Cor interna')
    else itens.push(linha(`Bobina interna — ${bi.nome}`, bi))
    if (!be) faltando.push('Cor externa')
    else itens.push(linha(`Bobina externa — ${be.nome}`, be))
  }

  // ── Isolante e cola ──
  if (tipo.isolante) {
    const chave = chaveIsolanteEfetiva(tipo.isolante, sel.espessura, sel.maquina)
    const iso = acharInsumo(ctx.insumos, tipo.isolante, chave)
    if (!iso) faltando.push('Espessura do isolamento')
    else itens.push(linha(`${tipo.isolante === 'ISOLANTE_FORRO' ? 'EPS Forro' : 'EPS'} — ${iso.nome}`, iso))

    const cola = ctx.insumos.find((i) => i.grupo === 'COLA')
    if (!cola) faltando.push('Cola')
    else itens.push(linha(`Cola — ${cola.nome}`, cola))
  }

  if (faltando.length > 0) return { ok: false, faltando }

  // ── Pintura ──
  itens.push(...itensDePintura(tipo, sel, ctx))

  return { ok: true, custo: somarComposicao(itens) }
}

/**
 * Linhas de pintura, uma por face pintada, mais a limpeza quando for o caso.
 *
 * ⚠️ NÃO revalida se a face é natural — quem chama já filtrou por
 * `facesPintaveisDoTipo` na hora de montar a tela, e o valor só chega aqui se a
 * vendedora escolheu uma cor. Revalidar aqui exigiria a lista de cores de bobina,
 * que esta função não tem.
 */
function itensDePintura(tipo: TipoTelha, sel: SelecaoTelha, ctx: ContextoComposicao): ItemComposicao[] {
  const itens: ItemComposicao[] = []
  const acha = (nome: string | null | undefined) => {
    const k = String(nome ?? '').trim().toUpperCase()
    return k ? (ctx.pinturas.find((p) => p.nome.trim().toUpperCase() === k) ?? null) : null
  }

  // 🔴 A ELEGIBILIDADE É CONFERIDA AQUI, NÃO CONFIADA A QUEM CHAMA.
  //
  // Até 19/08/2026 esta função cobrava a tinta que recebesse, sem perguntar se a
  // face existe. A tela filtrava antes de chamar — mas ela é só UM dos caminhos:
  // `sincronizar-orcamento` e a tela do pedido remontam a composição a partir do
  // item SALVO, e item que foi Termoacústica e virou Termoforro carrega uma
  // `pintura_inferior` que a nova telha não tem onde aplicar.
  //
  // O estrago é cobrar R$ 12 a R$ 17 por metro de pintura numa face que o EPS
  // forro cobre: o cliente paga por tinta que não existe, e a fábrica não tem
  // como aplicar nem se quisesse. Num galpão de 800 m são R$ 9.600.
  //
  // Foi encontrado comparando 18.432 combinações de pintura com a calculadora do
  // Kaique, que gateia por `pinturaElegivelSuperior/Inferior`. Agora as duas
  // pontas concordam por construção.
  const ehNatural = (cor: string | null | undefined) => {
    const k = String(cor ?? '').trim().toUpperCase()
    if (!k) return false
    const b = ctx.insumos.find((i) => i.grupo === 'BOBINA' && i.nome.trim().toUpperCase() === k)
    return b?.natural === true
  }
  const pintavel = facesPintaveisDoTipo(tipo, sel, ehNatural)

  const sup = pintavel.superior ? acha(sel.pintura_superior) : null
  if (sup) {
    itens.push({
      descricao: `Pintura eletrostática — ${rotuloFace(tipo, 'superior').toLowerCase()} (${sup.nome})`,
      codigo: 'PINTURA',
      liquido: sup.valor,
      bruto: sup.valor,
    })
  }

  const inf = pintavel.inferior ? acha(sel.pintura_inferior) : null
  if (inf) {
    itens.push({
      descricao: `Pintura eletrostática — ${rotuloFace(tipo, 'inferior').toLowerCase()} (${inf.nome})`,
      codigo: 'PINTURA',
      liquido: inf.valor,
      bruto: inf.valor,
    })
  }

  // A limpeza segue as tintas que EFETIVAMENTE entraram: sem as duas faces
  // pintadas de verdade não há chapa para desengraxar nem virar.
  if (sup && inf && cobraAdicionalLimpeza(tipo, sel) && ctx.adicionalLimpeza > 0) {
    itens.push({
      descricao: 'Adicional de limpeza (pintura nas 2 faces)',
      codigo: 'LIMPEZA',
      liquido: arredondar(ctx.adicionalLimpeza),
      bruto: arredondar(ctx.adicionalLimpeza),
    })
  }

  return itens
}

// ─── Nome do produto ────────────────────────────────────────────────────────

/**
 * O nome que vai para o orçamento, a folha de produção e o PDF.
 *
 * PEDIDO (Rodrigo, 05/08/2026): "precisa ficar o MODELO da telha, na frente do
 * tipo do produto". Por isso a ordem é TIPO → MODELO → resto, e não o contrário.
 */
export function nomeDoProduto(sel: SelecaoTelha, ctx: ContextoComposicao): string {
  const tipo = tipoPorId(sel.tipo)
  if (!tipo) return ''

  const partes: string[] = ['TELHA', tipo.nome.toUpperCase(), sel.maquina]

  if (tipo.isolante) {
    const chave = chaveIsolanteEfetiva(tipo.isolante, sel.espessura, sel.maquina)
    const iso = acharInsumo(ctx.insumos, tipo.isolante, chave)
    // Do rótulo "28 mm (trapezoidal TM100)" sai só o número — o nome do produto
    // não é lugar para explicar qual bandeja a fábrica usa.
    const mm = iso ? (iso.nome.match(/\d+/)?.[0] ?? null) : null
    if (mm) partes.push(`EPS${mm}MM`)
  }

  if (tipo.faces === 1) {
    if (sel.cor_unica) partes.push(sel.cor_unica.toUpperCase())
  } else {
    const int = sel.cor_interna ? `INT. ${sel.cor_interna.toUpperCase()}` : ''
    const ext = sel.cor_externa ? `EXT. ${sel.cor_externa.toUpperCase()}` : ''
    const juntas = [int, ext].filter(Boolean).join(' ')
    if (juntas) partes.push(juntas)
  }

  if (sel.pintura_superior) partes.push(`PINT.SUP. ${sel.pintura_superior.toUpperCase()}`)
  if (sel.pintura_inferior) partes.push(`PINT.INF. ${sel.pintura_inferior.toUpperCase()}`)

  return partes.filter(Boolean).join(' ')
}

// ─── Consumo derivado da composição ─────────────────────────────────────────

export type ResultadoConsumoComposicao =
  | { ok: true; consumo: MaterialExplodido[] }
  | { ok: false; faltando: string[] }

/**
 * DERIVA O CONSUMO A PARTIR DA COMPOSIÇÃO — para o produto que ainda não tem
 * RECEITA (BOM) cadastrada, mas já tem preço e peso pela composição dos insumos.
 *
 * O sistema descreve a telha duas vezes: a COMPOSIÇÃO (`composicaoDaTelha`),
 * que faz o preço e o peso, e a RECEITA (`domain/receita.ts`), que faz o
 * consumo. As duas falam do MESMO metro de telha — `ItemComposicao.pesoKg` já
 * é "quantos quilos deste insumo entram em um metro" (ver custo-insumo.ts), que
 * é exatamente o que `MaterialExplodido.qtd_por_metro` representa do lado da
 * receita. Só faltava a ponte `codigo → material_id` (migration 050,
 * `InsumoCadastrado.material_id`) para os dois formatos virarem um só.
 *
 * Por isso o retorno é o MESMO formato que `explodirReceita` devolve: quem
 * chama passa direto para `consumoTeorico` para escalar pelos metros vendidos,
 * sem nenhum adaptador no meio. A quantidade somada é `qtdPorMetro` — a
 * unidade de ESTOQUE do insumo (kg ou peça) — nunca `pesoKg`: os dois só
 * coincidem quando o insumo é comprado a quilo (bobina, cola). No EPS,
 * comprado por peça, `pesoKg` é o peso da peça e `qtdPorMetro` é 1 (a peça em
 * si) — é a mesma distinção que `domain/peso.ts` já faz entre quantidade e
 * peso. Usar `pesoKg` aqui daria um EPS "consumindo" 0,4 quando a baixa de
 * estoque devia ser 1 peça.
 *
 * DUAS REGRAS DE EXCLUSÃO/FALHA, nenhuma delas calada:
 *
 * 1. Item sem `qtdPorMetro` (PINTURA, LIMPEZA — ver `itensDePintura`) não é
 *    insumo de estoque, é valor agregado. Fica de fora de propósito — mesma
 *    regra que `explodirReceita` usa para ignorar ELETROSTATICA.
 * 2. Item COM `qtdPorMetro` mas SEM `material_id` (bobina sem a ponte da
 *    migration 050 — Grafite, Amadeirado) FALHA a função inteira em vez de
 *    somar sem ele. Consumo que finge que aquele insumo não existe é estoque
 *    que não baixa e ninguém percebe — pior que não calcular consumo nenhum.
 */
export function consumoDaComposicao(custo: CustoComposicao): ResultadoConsumoComposicao {
  const faltando: string[] = []
  const mapa = new Map<string, number>()
  for (const item of custo.itens) {
    if (item.qtdPorMetro == null) continue // PINTURA/LIMPEZA: valor agregado, não insumo de estoque.
    if (!item.material_id) {
      faltando.push(item.descricao)
      continue
    }
    mapa.set(item.material_id, (mapa.get(item.material_id) ?? 0) + item.qtdPorMetro)
  }
  if (faltando.length > 0) return { ok: false, faltando }
  return { ok: true, consumo: [...mapa.entries()].map(([material_id, qtd_por_metro]) => ({ material_id, qtd_por_metro })) }
}

/**
 * A COR QUE O ORÇAMENTO ABRE: "Natural 0,40".
 *
 * (Rodrigo, 18/08/2026: "a cor interna deve vir natural e a cor externa vir
 * natural zero ponto quarenta como padrão... é bom até tirar aquele escrito
 * natural ali porque não tem sentido".)
 *
 * ⚠️ NÃO É "a primeira que contém natural". A matriz tem TRÊS naturais — 0,40,
 * 0,50 e 0,65 — com preço de chapa diferente. Escolher pela ordem da lista faz
 * o padrão depender do campo `ordem` do cadastro: basta alguém repriorizar a
 * 0,50 para o orçamento passar a abrir na chapa mais cara sem aviso nenhum.
 * Aqui a 0,40 é procurada pelo nome, e a busca genérica é só a rede de baixo
 * para tipo que não tenha 0,40 na matriz.
 *
 * Devolve `null` quando o tipo não tem nenhuma natural — aí a tela mantém o
 * "Escolha…", porque não existe padrão a oferecer.
 */
export function corNaturalPadrao(cores: string[]): string | null {
  const natural = (c: string) => /natural/i.test(c)
  return cores.find((c) => natural(c) && /0[,.]40/.test(c)) ?? cores.find(natural) ?? null
}
