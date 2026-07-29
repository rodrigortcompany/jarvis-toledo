/**
 * RASCUNHO DE ORÇAMENTO — o ditado da vendedora virando campos de tela.
 *
 * ORIGEM (Rodrigo, 28/07/2026): "a vendedora fala com o Luisinho via áudio:
 * 'crie um orçamento para o lead xxxxx, whatsapp yyyy, 10 telhas de 2,23,
 * sanduíche termoacústica sem pintura, cidade Itapira' e a IA cria NA TELA
 * pra ela." E depois: "ir preenchendo na TELA após a pessoa confirmar".
 *
 * ⚠️ ISTO NÃO GRAVA NADA. Devolve um RASCUNHO que a tela usa para preencher o
 * formulário; quem cria é a pessoa, clicando. Assim o orçamento continua passando
 * por todas as travas já construídas (alçada, valor mínimo, cascata da matriz) —
 * se a IA gravasse direto, essas travas teriam que ser duplicadas num segundo
 * caminho, e trava duplicada é trava que um dia fica pra trás.
 *
 * Todo campo deduzido vem marcado, para a tela destacar e a pessoa conferir.
 */

import { interpretarComprimento, interpretarQuantidade, interpretarTelefone, semAcento } from './linguagem'

export interface MedidaRascunho {
  quantidade: number
  comprimento_m: number
  /** Texto original, para a tela mostrar "você disse X". */
  dito?: string
  interpretado?: boolean
  aviso?: string
}

export interface RascunhoOrcamento {
  cliente: {
    nome: string | null
    telefone: string | null
    cidade: string | null
    /** id quando casou com alguém já cadastrado. */
    cliente_id?: string | null
  }
  produto: {
    tipo: string | null
    maquina: string | null
    espessura_mm: number | null
    cor_interna: string | null
    cor_externa: string | null
    /** Cor de pintura eletrostática por face, quando pedida. */
    eletrostatica_superior?: string | null
    eletrostatica_inferior?: string | null
  }
  medidas: MedidaRascunho[]
  /** O que precisa de olho humano antes de confirmar. */
  avisos: string[]
  /** O que faltou e a tela vai pedir. */
  faltando: string[]
}

export interface ItemDitado {
  quantidade?: unknown
  comprimento?: unknown
}

/**
 * Converte os itens ditados em medidas, marcando o que foi interpretado.
 * Linha que não dá para ler NÃO entra — melhor faltar do que entrar errado.
 */
export function medidasDoDitado(itens: ItemDitado[]): { medidas: MedidaRascunho[]; avisos: string[] } {
  const medidas: MedidaRascunho[] = []
  const avisos: string[] = []
  for (const it of itens ?? []) {
    const qtd = interpretarQuantidade(it.quantidade)
    const comp = interpretarComprimento(it.comprimento)
    const dito = `${it.quantidade ?? '?'} × ${it.comprimento ?? '?'}`
    if (qtd == null || comp == null) {
      avisos.push(`Não consegui entender "${dito}" — confira essa medida na tela.`)
      continue
    }
    medidas.push({
      quantidade: qtd,
      comprimento_m: comp.metros,
      dito,
      ...(comp.confianca === 'INTERPRETADA' ? { interpretado: true, aviso: comp.aviso } : {}),
    })
    if (comp.aviso) avisos.push(comp.aviso)
  }
  return { medidas, avisos }
}

/** Vocabulário de chão de fábrica → tipo do catálogo. */
const APELIDOS_TIPO: { termos: string[]; tipo: string }[] = [
  { termos: ['termoacustica', 'termo acustica', 'sanduiche', 'sanduba', 'termica'], tipo: 'TELHA TERMO' },
  { termos: ['termoforro', 'termo forro', 'forro termico'], tipo: 'TELHA TERMOFORRO' },
  { termos: ['termopir', 'termo pir', 'pir'], tipo: 'TELHA TERMOPIR' },
  { termos: ['semi termo', 'semitermo', 'semi sanduiche'], tipo: 'TELHA SEMI TERMO' },
  { termos: ['simples', 'telha simples', 'galvalume simples', 'sem isolante'], tipo: 'TELHA SIMPLES' },
]

/**
 * "sanduíche termoacústica" → TELHA TERMO. Devolve null quando não reconhece —
 * a tela pergunta em vez de o sistema escolher um tipo por conta própria.
 */
export function tipoDoApelido(texto: unknown): string | null {
  const t = semAcento(String(texto ?? ''))
  if (!t) return null
  // Ganha o termo MAIS LONGO que casou, não o grupo com o maior termo: "semi
  // sanduíche" contém "sanduíche", e ordenar por grupo empatava e escolhia errado.
  let melhor: { tipo: string; tamanho: number } | null = null
  for (const a of APELIDOS_TIPO) {
    for (const termo of a.termos) {
      if (t.includes(termo) && (melhor == null || termo.length > melhor.tamanho)) {
        melhor = { tipo: a.tipo, tamanho: termo.length }
      }
    }
  }
  return melhor?.tipo ?? null
}

/** "sem pintura" / "sem pintar" → a pessoa disse explicitamente que não quer. */
export function pediuSemPintura(texto: unknown): boolean {
  const t = semAcento(String(texto ?? ''))
  return /\bsem pintura\b|\bsem pintar\b|\bnatural\b|\bsem cor\b/.test(t)
}

/**
 * Monta o rascunho e lista o que ficou faltando. O que falta NÃO é erro: é o que
 * a tela vai pedir. O ditado raramente traz tudo, e insistir em completude só
 * empurraria a IA a inventar.
 */
export function montarRascunho(args: {
  nome?: unknown
  telefone?: unknown
  cidade?: unknown
  cliente_id?: string | null
  descricaoProduto?: unknown
  tipo?: string | null
  maquina?: string | null
  espessura_mm?: number | null
  cor_interna?: string | null
  cor_externa?: string | null
  eletrostatica_superior?: string | null
  eletrostatica_inferior?: string | null
  itens?: ItemDitado[]
}): RascunhoOrcamento {
  const { medidas, avisos } = medidasDoDitado(args.itens ?? [])

  const tipo = args.tipo ?? tipoDoApelido(args.descricaoProduto)
  const semPintura = pediuSemPintura(args.descricaoProduto)

  const nome = String(args.nome ?? '').trim() || null
  const telefone = interpretarTelefone(args.telefone)
  if (args.telefone && !telefone) {
    avisos.push(`O telefone "${args.telefone}" não parece completo — confira na tela.`)
  }

  const faltando: string[] = []
  if (!nome && !args.cliente_id) faltando.push('nome do cliente')
  if (medidas.length === 0) faltando.push('medidas (quantidade × comprimento)')
  if (!tipo) faltando.push('modelo da telha')
  if (tipo && !args.maquina) faltando.push('máquina/perfil')
  if (!semPintura && !args.cor_interna && !args.cor_externa) faltando.push('cores das faces')

  return {
    cliente: {
      nome,
      telefone,
      cidade: String(args.cidade ?? '').trim() || null,
      cliente_id: args.cliente_id ?? null,
    },
    produto: {
      tipo,
      maquina: args.maquina ?? null,
      espessura_mm: args.espessura_mm ?? null,
      cor_interna: args.cor_interna ?? null,
      cor_externa: args.cor_externa ?? null,
      eletrostatica_superior: args.eletrostatica_superior ?? null,
      eletrostatica_inferior: args.eletrostatica_inferior ?? null,
    },
    medidas,
    avisos,
    faltando,
  }
}

/** Frase curta do que o rascunho tem — o Luís usa para confirmar em voz alta. */
export function resumoDoRascunho(r: RascunhoOrcamento): string {
  const partes: string[] = []
  if (r.cliente.nome) partes.push(r.cliente.nome)
  if (r.cliente.cidade) partes.push(r.cliente.cidade)
  if (r.produto.tipo) partes.push(r.produto.tipo)
  if (r.produto.espessura_mm) partes.push(`${r.produto.espessura_mm}mm`)
  const m = r.medidas.map((x) => `${x.quantidade}×${x.comprimento_m.toFixed(2).replace('.', ',')}m`).join(' · ')
  if (m) partes.push(m)
  return partes.join(' · ')
}
