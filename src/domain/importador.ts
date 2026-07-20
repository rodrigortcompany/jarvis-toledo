// Importador PONTE — parser PURO do texto do "Pedido de Venda" do ERP atual
// (Olist Tiny) → estrutura editável de pré-pedido. PLANO §3.8 (Fase 1, não opcional).
// SEM imports de Next/Supabase (CONVENTIONS). Testes: importador.test.ts.
//
// REGRA DE OURO (docs/specs/golden-pedidos.md): o bloco "Observações técnicas"
// é a fonte estruturada das medidas (`Produto N` / `Tipo de telha:` / `EPS:` /
// `Medidas:` / `- QQ x C,CC - sem|com Pingadeira` / `Total:`). A tabela de itens
// do pedido de venda serve de conferência cruzada do total (aviso, não bloqueio).
//
// Palavras-chave herdadas do parser do original (PLANO §1.3):
//   PINTURA SUPERIOR <cor> · PINTURA INFERIOR <cor> · PINTURA ELETROSTÁTICA · FILME
//
// Golden 13338: quando existe "Endereço de entrega", ELE manda (fazenda, não o
// apartamento do cadastro) — inclusive o telefone do endereço de entrega.

import { round2 } from './area'

// ── Tipos de saída ──────────────────────────────────────────────────────────

export interface EnderecoExtraido {
  logradouro: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  cep: string | null
  /** "— Fone: (34) 9103-9476" no fim da linha de endereço de entrega (golden 13338). */
  telefone: string | null
}

export interface MedidaExtraida {
  quantidade: number
  comprimento_m: number
  /** "de 5 cm" na linha de medida (golden 13348 → toledo_medidas.largura_especial_cm). */
  largura_especial_cm: number | null
  pingadeira: boolean
}

export interface ItemExtraido {
  produto_nome: string
  cor: string | null
  isolante: { tipo: string; espessura_mm: number } | null
  pintura: { face: 'SUPERIOR' | 'INFERIOR' | 'ELETROSTATICA'; cor: string | null } | null
  com_filme: boolean
  medidas: MedidaExtraida[]
  /** "Total: 29,10" do bloco técnico (ou Qtd da tabela no fallback) — conferência cruzada. */
  total_m2_informado: number | null
}

export interface ComplementoExtraido {
  nome: string
  quantidade: number | null
  unidade: string
}

export interface ImportacaoExtraida {
  numero_erp: string | null
  cliente: { nome: string | null; cpf_cnpj: string | null }
  /** Telefone efetivo: fone do endereço de entrega > Celular > Fone (golden 13338). */
  telefone: string | null
  vendedor: string | null
  /** dd/mm/aaaa, como no ERP. */
  data_venda: string | null
  /** dd/mm/aaaa, como no ERP. */
  data_prevista: string | null
  /** Endereço efetivo do pedido: entrega quando existir, senão cadastro. */
  endereco: EnderecoExtraido | null
  endereco_cadastro: EnderecoExtraido | null
  endereco_entrega: EnderecoExtraido | null
  cliente_retira: boolean
  itens: ItemExtraido[]
  /** Linhas da tabela de venda com unidade ≠ metro (parafuso etc.) — golden 13338. */
  complementos: ComplementoExtraido[]
  /** Divergências e lacunas em português — exibir no preview, nunca bloquear. */
  avisos: string[]
}

// ── Helpers puros ───────────────────────────────────────────────────────────

/** Número pt-BR: "4,85" → 4.85 · "19.170,60" → 19170.6 · "30" → 30. */
export function numBR(s: string | null | undefined): number | null {
  const t = String(s ?? '').trim()
  if (!t) return null
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  const n = Number(norm)
  return Number.isFinite(n) ? n : null
}

/** MAIÚSCULA sem acento — chave de comparação de palavras-chave. */
export function normalizarTexto(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
}

const RE_DOC = /(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/
const RE_TELEFONE = /\(?\d{2}\)?\s*\d{4,5}-?\d{4}/

/**
 * Endereço em uma linha do ERP:
 * `<logradouro>, Nº <numero>[, complemento]. Bairro: <bairro>. <cep> - <cidade>, <UF>[ — Fone: ...]`
 * Tolerante a `Nº 525 , casa 479` [sic] e `Nº s/n` (goldens 13268/13338).
 */
export function parsearEndereco(linha: string): EnderecoExtraido | null {
  let s = linha.trim()
  if (!s) return null

  let telefone: string | null = null
  const mFone = s.match(/[—–-]?\s*Fone:\s*(\(?\d{2}\)?\s*\d{4,5}-?\d{4})\s*$/i)
  if (mFone) {
    telefone = mFone[1].trim()
    s = s.slice(0, mFone.index).trim()
  }

  let cep: string | null = null
  let cidade: string | null = null
  let uf: string | null = null
  const mCep = s.match(/(\d{2}\.?\d{3}-\d{3})\s*-\s*([^,]+?),\s*([A-Z]{2})\s*\.?\s*$/)
  if (mCep) {
    cep = mCep[1]
    cidade = mCep[2].trim()
    uf = mCep[3]
    s = s.slice(0, mCep.index).trim()
  }

  let bairro: string | null = null
  const mBairro = s.match(/Bairro:\s*([^.]+?)\.?\s*$/i)
  if (mBairro) {
    bairro = mBairro[1].trim()
    s = s.slice(0, mBairro.index).trim()
  }

  s = s.replace(/\.\s*$/, '').trim()

  let logradouro: string | null = s || null
  let numero: string | null = null
  const mNum = s.match(/,\s*N[ºo°.]?\s*(.+)$/i)
  if (mNum) {
    numero = mNum[1].replace(/\.\s*$/, '').trim() || null
    logradouro = s.slice(0, mNum.index).trim() || null
  }

  if (!logradouro && !cidade && !cep) return null
  return { logradouro, numero, bairro, cidade, uf, cep, telefone }
}

// `- 06 x 4,85 - sem Pingadeira` · `- 02 x 1,20 - de 5 cm - com Pingadeira`
const RE_MEDIDA =
  /^[-•*]?\s*(\d{1,4})\s*[xX×]\s*(\d+(?:[.,]\d+)?)(?:\s*[-–—]?\s*de\s*(\d+(?:[.,]\d+)?)\s*cm)?\s*[-–—]?\s*(com|sem)\s+pingadeira\b/i

// Linha da tabela de itens do pedido de venda (após extração de texto):
// `<nome ...> [NCM] <qtd> <unidade> <preço un> <total>`
const RE_ITEM_TABELA =
  /^(.+?)\s+(?:NCM:?\s*)?(?:\d{4}\.\d{2}\.\d{2}\s+)?([\d.,]+)\s+(metros?|unidad\w*|un|pe[cç]as?|p[cç]s?)\b\.?\s+[\d.,]+\s+[\d.,]+\s*$/i

/** Remove códigos fiscais residuais do nome (NCM/SKU não entram no pedido — spec PDF §3). */
function limparNomeTabela(nome: string): string {
  return nome
    .replace(/\s*(?:NCM:?\s*)?\d{4}\.\d{2}\.\d{2}\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Palavras-chave PINTURA do original, aplicadas linha a linha (cor = resto da linha). */
function extrairPinturaDaLinha(linha: string): { face: 'SUPERIOR' | 'INFERIOR' | 'ELETROSTATICA'; cor: string | null } | null {
  const t = normalizarTexto(linha)
  const m = t.match(/PINTURA\s+(SUPERIOR|INFERIOR)\s+([A-Z0-9][A-Z0-9 ]*)/)
  if (m) {
    // Cor = resto da linha após a face, sem palavras-chave residuais (FILME etc.)
    const cor = m[2].replace(/\b(COM\s+)?FILME\b.*$/, '').trim()
    return { face: m[1] as 'SUPERIOR' | 'INFERIOR', cor: cor || null }
  }
  const mE = t.match(/PINTURA\s+ELETROSTATICA(?:\s+([A-Z0-9]+))?/)
  if (mE) return { face: 'ELETROSTATICA', cor: mE[1] ?? null }
  return null
}

/** Tira do nome do produto as palavras-chave já estruturadas (pintura/filme). */
function limparNomeProduto(nome: string): string {
  return nome
    .replace(/\s*PINTURA\s+ELETROST[ÁA]TICA(\s+\S+)?/gi, '')
    .replace(/\s*PINTURA\s+(SUPERIOR|INFERIOR)(\s+\S+)?/gi, '')
    .replace(/\s*\bCOM\s+FILME\b/gi, '')
    .replace(/\s*\bFILME\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Isolante embutido no nome da tabela: "... (TN+EPS +TN) 30mm" → EPS 30 (fallback 13338). */
function isolanteDoNome(nome: string): { tipo: string; espessura_mm: number } | null {
  const t = normalizarTexto(nome)
  const tipo = /\bEPS\b/.test(t) ? 'EPS' : /\bPIR\b/.test(t) ? 'PIR' : null
  if (!tipo) return null
  const mEsp = t.match(/(\d+(?:[.,]\d+)?)\s*MM\b/)
  if (!mEsp) return null
  const esp = numBR(mEsp[1])
  return esp != null ? { tipo, espessura_mm: esp } : null
}

// ── Bloco "Observações técnicas" ────────────────────────────────────────────

function parsearBlocoProduto(bloco: string[], numeroProduto: number, avisos: string[]): ItemExtraido {
  let produto_nome: string | null = null
  let cor: string | null = null
  let isolante: ItemExtraido['isolante'] = null
  let pintura: ItemExtraido['pintura'] = null
  let total_m2_informado: number | null = null
  const medidas: MedidaExtraida[] = []
  let com_filme = false

  for (const bruta of bloco) {
    const l = bruta.trim()
    if (!l) continue
    let m: RegExpMatchArray | null

    if ((m = l.match(/^Tipo de telha\s*:\s*(.+)$/i))) {
      produto_nome = m[1].trim()
    } else if ((m = l.match(/^Cor\s*:\s*(.+)$/i))) {
      cor = m[1].trim()
    } else if ((m = l.match(/^(EPS|PIR)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?$/i))) {
      isolante = { tipo: m[1].toUpperCase(), espessura_mm: numBR(m[2])! }
    } else if ((m = l.match(RE_MEDIDA))) {
      medidas.push({
        quantidade: Number(m[1]),
        comprimento_m: numBR(m[2])!,
        largura_especial_cm: m[3] != null ? numBR(m[3]) : null,
        pingadeira: m[4].toLowerCase() === 'com',
      })
    } else if ((m = l.match(/^Total\s*:\s*([\d.,]+)/i))) {
      total_m2_informado = numBR(m[1])
    }

    if (!pintura) pintura = extrairPinturaDaLinha(l)
    if (/\bFILME\b/.test(normalizarTexto(l))) com_filme = true
  }

  if (!produto_nome) {
    // Fallback: primeira linha de conteúdo do bloco
    produto_nome = bloco.map((l) => l.trim()).find((l) => l && !/^Medidas\s*:/i.test(l)) ?? `Produto ${numeroProduto}`
    avisos.push(`Produto ${numeroProduto}: linha "Tipo de telha:" não encontrada — confira o nome no preview.`)
  }
  produto_nome = limparNomeProduto(produto_nome) || produto_nome

  if (medidas.length === 0) {
    avisos.push(`Produto ${numeroProduto} (${produto_nome}): nenhuma medida encontrada — preencha no preview.`)
  }

  // Conferência cruzada da REGRA DE OURO: Total do bloco vs Σ quantidade × comprimento
  // (semântica do ERP: Qtd em "metro" = q × c; o "de N cm" não entra nessa conta — golden 13348).
  if (total_m2_informado != null && medidas.length > 0) {
    const soma = round2(medidas.reduce((acc, md) => acc + md.quantidade * md.comprimento_m, 0))
    if (Math.abs(soma - total_m2_informado) > 0.01) {
      avisos.push(
        `Produto ${numeroProduto} (${produto_nome}): Total informado (${total_m2_informado.toFixed(2)}) difere da soma das medidas (${soma.toFixed(2)}) — confira antes de confirmar.`,
      )
    }
  }

  return { produto_nome, cor, isolante, pintura, com_filme, medidas, total_m2_informado }
}

// ── Parser principal ────────────────────────────────────────────────────────

export function parsearPedidoVenda(texto: string): ImportacaoExtraida {
  const avisos: string[] = []
  const linhas = texto.split(/\r?\n/)

  const acha = (re: RegExp): RegExpMatchArray | null => {
    for (const l of linhas) {
      const m = l.trim().match(re)
      if (m) return m
    }
    return null
  }

  // Nº do pedido do ERP
  const numero_erp =
    acha(/^Pedido de Venda\s*N[ºo°.]?\s*(\d+)/i)?.[1] ?? acha(/^N[úu]mero do pedido\s*:?\s*(\d+)/i)?.[1] ?? null

  // Cliente + CPF/CNPJ (linha "Cliente: Nome — 000.000.000-00[, IE: ...]")
  let clienteNome: string | null = null
  let cpf_cnpj: string | null = null
  const mCliente = acha(/^Cliente\s*:?\s+(.+)$/i)
  if (mCliente) {
    let valor = mCliente[1].trim()
    const mDoc = valor.match(RE_DOC)
    if (mDoc) {
      cpf_cnpj = mDoc[1]
      valor = valor.slice(0, mDoc.index).trim()
    }
    clienteNome = valor.replace(/,?\s*IE:.*$/i, '').replace(/[—–-]\s*$/, '').trim() || null
  }

  // Vendedor / datas (dd/mm/aaaa como no ERP — a conversão de fuso é do app, não do parser)
  const vendedor = acha(/^Vendedor(?:\s*\(a\))?\s*:?\s+(.+)$/i)?.[1]?.trim() ?? null
  const data_venda = acha(/^Data\s*:?\s*(\d{2}\/\d{2}\/\d{4})\s*$/i)?.[1] ?? null
  const data_prevista = acha(/^Data prevista\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1] ?? null

  // Endereços — o de ENTREGA manda quando existe (golden 13338)
  const endereco_cadastro = parsearEndereco(acha(/^Endere[cç]o\s*:?\s+(?!de entrega)(.+)$/i)?.[1] ?? '')
  const endereco_entrega = parsearEndereco(acha(/^Endere[cç]o de entrega\s*:?\s+(.+)$/i)?.[1] ?? '')
  const endereco = endereco_entrega ?? endereco_cadastro

  // Telefone: fone do endereço de entrega > Celular > Fone
  const telefone =
    endereco_entrega?.telefone ??
    acha(new RegExp(`Celular:\\s*(${RE_TELEFONE.source})`, 'i'))?.[1]?.trim() ??
    acha(new RegExp(`Fone:\\s*(${RE_TELEFONE.source})`, 'i'))?.[1]?.trim() ??
    null

  const cliente_retira = normalizarTexto(texto).includes('CLIENTE RETIRA')

  // Região "Observações técnicas" → blocos "Produto N" (fonte estruturada das medidas)
  const tecIdx = linhas.findIndex((l) => /Observa[cç][õo]es t[ée]cnicas/i.test(l))
  const itens: ItemExtraido[] = []
  if (tecIdx >= 0) {
    const regiao = linhas.slice(tecIdx + 1)
    let blocoAtual: string[] | null = null
    let numeroProduto = 0
    const fecharBloco = () => {
      if (blocoAtual) itens.push(parsearBlocoProduto(blocoAtual, numeroProduto, avisos))
      blocoAtual = null
    }
    for (const l of regiao) {
      const m = l.trim().match(/^Produto\s+(\d+)\s*:?\s*$/i)
      if (m) {
        fecharBloco()
        numeroProduto = Number(m[1])
        blocoAtual = []
      } else if (blocoAtual) {
        blocoAtual.push(l)
      }
    }
    fecharBloco()
  }

  // Tabela de itens do pedido de venda (fora da região técnica):
  // metro → telha (fallback quando não há bloco técnico) · outras unidades → COMPLEMENTO
  const fimTabela = tecIdx >= 0 ? tecIdx : linhas.length
  const complementos: ComplementoExtraido[] = []
  const telhasTabela: { nome: string; qtd: number | null }[] = []
  for (const bruta of linhas.slice(0, fimTabela)) {
    const m = bruta.trim().match(RE_ITEM_TABELA)
    if (!m) continue
    const nome = limparNomeTabela(m[1])
    if (!nome) continue
    const qtd = numBR(m[2])
    if (/^metros?$/i.test(m[3])) telhasTabela.push({ nome, qtd })
    else complementos.push({ nome, quantidade: qtd, unidade: m[3].toLowerCase() })
  }

  if (itens.length === 0 && telhasTabela.length > 0) {
    avisos.push(
      'Bloco "Observações técnicas" não encontrado — itens montados pela tabela de venda, SEM medidas. Preencha as medidas no preview.',
    )
    for (const t of telhasTabela) {
      itens.push({
        produto_nome: limparNomeProduto(t.nome) || t.nome,
        cor: null,
        isolante: isolanteDoNome(t.nome),
        pintura: extrairPinturaDaLinha(t.nome),
        com_filme: /\bFILME\b/.test(normalizarTexto(t.nome)),
        medidas: [],
        total_m2_informado: t.qtd,
      })
    }
  }

  if (itens.length === 0) avisos.push('Nenhum item de telha encontrado no texto — confira se o PDF é um Pedido de Venda do ERP.')
  if (!clienteNome) avisos.push('Nome do cliente não encontrado — preencha no preview.')

  return {
    numero_erp,
    cliente: { nome: clienteNome, cpf_cnpj },
    telefone,
    vendedor,
    data_venda,
    data_prevista,
    endereco,
    endereco_cadastro,
    endereco_entrega,
    cliente_retira,
    itens,
    complementos,
    avisos,
  }
}
