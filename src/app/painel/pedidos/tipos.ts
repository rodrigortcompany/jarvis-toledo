// Tipos compartilhados do módulo PEDIDOS (client ↔ server actions).
// Sem imports de Next/Supabase — pode ser importado por Client Components.

export interface MedidaPayload {
  quantidade: number
  comprimento_m: number
  largura_especial_cm: number | null
  pingadeira: boolean
  /** Tamanho da pingadeira em cm (só quando pingadeira = true). */
  pingadeira_tamanho_cm?: number | null
  /** REMONTE — dobra feita pelo desenho (domain/remonte). Cascata: sim/não →
   *  ponta → cm → pingadeira do remonte. Não entra no metro cobrado. */
  remonte?: boolean
  remonte_posicao?: 'SUPERIOR' | 'INFERIOR' | null
  remonte_tamanho_cm?: number | null
  remonte_pingadeira?: boolean
}

export interface ItemPayload {
  produto_id: string
  /** Legado (fica = cor_superior p/ telas que ainda leem um campo só). */
  cor: string | null
  cor_superior?: string | null
  cor_inferior?: string | null
  /** Perfil da telha (TM40/980…) — decide a perfiladeira da OP (migration 049). */
  maquina?: string | null
  acabamento_forro?: string | null
  isolante_tipo: string | null
  isolante_espessura_mm: number | null
  pintura_face: 'SUPERIOR' | 'INFERIOR' | 'ELETROSTATICA' | null
  pintura_cor: string | null
  /** Pintura eletrostática por face — vem do orçamento e vai pra folha. */
  eletrostatica_superior?: string | null
  eletrostatica_inferior?: string | null
  com_filme: boolean
  observacoes: string | null
  /** Se null, usa a tabela de preço vigente do produto. */
  preco_m2: number | null
  desconto_pct: number
  medidas: MedidaPayload[]
}

export interface EnderecoPayload {
  logradouro: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  cep: string | null
}

export interface NovoPedidoPayload {
  /** Se veio de um negócio VENDIDO (CRM), o pedido é vinculado e o funil fecha. */
  negocio_id?: string | null
  cliente: { id: string } | { novo: { nome: string; telefone: string | null } }
  cliente_retira: boolean
  endereco: EnderecoPayload | null
  /** yyyy-mm-dd (input date) */
  previsao_entrega: string | null
  /** yyyy-mm-dd — prazo prometido ao cliente pelo comercial (mapa mental 1.4) */
  data_maxima_entrega?: string | null
  valor_frete: number
  observacoes: string | null
  itens: ItemPayload[]
}

export interface ComplementoPayload {
  nome: string
  quantidade: number | null
  unidade: string
}

export interface ImportacaoPayload {
  numero_erp: string | null
  usar_numero_erp: boolean
  cliente: { nome: string; cpf_cnpj: string | null; telefone: string | null }
  vendedor_nome: string | null
  /** dd/mm/aaaa (como no ERP) */
  data_venda: string | null
  /** dd/mm/aaaa (como no ERP) */
  data_prevista: string | null
  cliente_retira: boolean
  endereco: EnderecoPayload | null
  observacoes: string | null
  itens: ItemPayload[]
  /** Itens da tabela do ERP com unidade ≠ metro (parafuso etc.) — vão no 1º item. */
  complementos: ComplementoPayload[]
}

export type ResultadoAcao = { ok: true; id: string } | { ok: false; erro: string }

/** Número pt-BR digitado em form ("4,85" ou "4.85"). Vazio/inválido → null. */
export function numForm(s: string | null | undefined): number | null {
  const t = String(s ?? '').trim()
  if (!t) return null
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  const n = Number(norm)
  return Number.isFinite(n) ? n : null
}

/** kg/m² por produto/variante pré-calculado no servidor (peso em tempo real no form). */
export interface PesoProdutoInfo {
  base_kg_m2: number | null
  variantes: { tipo: string; espessura_mm: number; kg_m2: number | null }[]
}

/** kg/m² para o isolante escolhido (fallback: receita base). */
export function pesoM2Escolhido(info: PesoProdutoInfo | undefined, isolante: { tipo: string; espessura_mm: number } | null): number | null {
  if (!info) return null
  if (isolante) {
    const v = info.variantes.find((x) => x.tipo === isolante.tipo && x.espessura_mm === isolante.espessura_mm)
    if (v) return v.kg_m2
  }
  return info.base_kg_m2
}

// ── Opções de produto para os forms (atributos jsonb normalizados) ──────────

export interface IsolanteOpcao {
  tipo: string
  espessuras_mm: number[]
}

export interface ProdutoOpcao {
  id: string
  nome: string
  tipo: string
  largura_util_m: number
  comprimento_max_m: number
  cores: string[]
  isolantes: IsolanteOpcao[]
}

/** Normaliza o jsonb `atributos` do produto (tolerante a formatos). */
export function normalizarProdutoOpcao(row: {
  id: string
  nome: string
  tipo: string
  largura_util_m: number | string
  comprimento_max_m: number | string
  atributos: unknown
}): ProdutoOpcao {
  const a = (row.atributos && typeof row.atributos === 'object' ? row.atributos : {}) as Record<string, unknown>

  const cores = Array.isArray(a.cores) ? a.cores.map(String).filter(Boolean) : []

  const espessurasSoltas = Array.isArray(a.espessuras_mm) ? a.espessuras_mm.map(Number).filter(Number.isFinite) : []

  let isolantes: IsolanteOpcao[] = []
  if (Array.isArray(a.isolantes)) {
    isolantes = a.isolantes
      .map((el): IsolanteOpcao | null => {
        if (typeof el === 'string') return { tipo: el, espessuras_mm: espessurasSoltas }
        if (el && typeof el === 'object') {
          const o = el as Record<string, unknown>
          const tipo = String(o.tipo ?? '')
          const esp = Array.isArray(o.espessuras_mm)
            ? o.espessuras_mm.map(Number).filter(Number.isFinite)
            : Array.isArray(o.espessuras)
              ? o.espessuras.map(Number).filter(Number.isFinite)
              : espessurasSoltas
          return tipo ? { tipo, espessuras_mm: esp } : null
        }
        return null
      })
      .filter((x): x is IsolanteOpcao => x != null)
  }

  return {
    id: row.id,
    nome: row.nome,
    tipo: row.tipo,
    largura_util_m: Number(row.largura_util_m),
    comprimento_max_m: Number(row.comprimento_max_m),
    cores,
    isolantes,
  }
}
