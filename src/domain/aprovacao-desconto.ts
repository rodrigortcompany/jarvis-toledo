/**
 * APROVAÇÃO DE DESCONTO — o que fazer quando a vendedora fura o mínimo.
 *
 * REGRA (Rodrigo, 31/07/2026): "quando a vendedora quiser dar desconto abaixo do
 * mínimo, tem que pedir aprovação do Kaique ou do Jefferson, e eles precisam ser
 * notificados."
 *
 * ANTES o sistema fazia BLOQUEIO DURO: estourou a alçada ou furou o piso, o
 * orçamento nem salvava. Na prática isso empurra a negociação para fora do
 * sistema — a vendedora liga, combina por WhatsApp e digita o valor "aprovado"
 * como se fosse normal. O registro do desconto some justamente no caso em que
 * ele importa.
 *
 * AGORA o orçamento SALVA e fica com pedido de aprovação pendurado. O que trava
 * não é o cadastro: é a LIBERAÇÃO, que é o ato que vira pedido e manda produzir.
 *
 * DOIS GATILHOS, um estado só:
 *   ALÇADA — desconto acima do teto da vendedora (domain/alcada)
 *   PISO   — preço praticado abaixo do mínimo do produto (domain/precificacao)
 * São perguntas diferentes ("ela pode dar tanto %?" × "o produto pode sair por
 * tanto?") e qualquer uma das duas manda para a mesma mesa.
 *
 * ⚠️ Quem PODE aprovar não gera pendência: o desconto dele já nasce aprovado,
 * com o nome registrado. Kaique parar o próprio orçamento para se auto-aprovar
 * seria burocracia sem leitor.
 */

export type EstadoAprovacao = 'NAO_REQUER' | 'PENDENTE' | 'APROVADO' | 'RECUSADO'

export interface EstouroPreco {
  /** Nome do produto, para a mensagem ("Telha Trapézio 25"). */
  item: string
  tipo: 'ALCADA' | 'PISO'
  desconto_pct: number
  /** Teto da vendedora quando o estouro é de ALÇADA. */
  teto_pct?: number | null
  /** Preço por metro praticado e mínimo do produto, quando o estouro é de PISO. */
  preco_praticado?: number
  piso?: number | null
}

export type Decisao =
  | { estado: 'NAO_REQUER' }
  | { estado: 'APROVADO'; motivo: string; desconto_pct: number; teto_pct: number | null }
  | { estado: 'PENDENTE'; motivo: string; desconto_pct: number; teto_pct: number | null }

/**
 * Papéis com poder de aprovar. Admin sempre; os demais pela flag do perfil.
 *
 * 🔴 VENDEDORA NUNCA APROVA, NEM COM A FLAG MARCADA (auditoria de 17/08/2026).
 *
 * Aprovar um desconto acima da alçada é destravar o próprio limite — o vendedor
 * conferindo o próprio teto. E não para no preço: `bloqueiaLiberacao` deixa de
 * barrar depois do APROVADO, então a mesma flag abriria caminho até a produção.
 *
 * A defesa é a MESMA de `podeLiberarProducao`, e pelo mesmo motivo escrito lá:
 * sem esta linha a proteção seria só a flag estar desmarcada hoje. Um clique
 * bem-intencionado na tela de permissões abriria o buraco, e ninguém ligaria
 * uma coisa à outra. Segurança por configuração ausente não é segurança.
 */
export function podeAprovarDesconto(quem: { papel: string; aprova_desconto?: boolean | null }): boolean {
  if (quem.papel === 'vendedor') return false
  return quem.papel === 'admin' || Boolean(quem.aprova_desconto)
}

/**
 * O que acontece com este orçamento. `podeAprovar` é quem está SALVANDO —
 * não quem vai decidir depois.
 */
export function decidirAprovacao(estouros: EstouroPreco[], podeAprovar: boolean): Decisao {
  if (estouros.length === 0) return { estado: 'NAO_REQUER' }

  // O maior desconto do orçamento é o que representa o pedido na fila: é o
  // número que a gestão olha para decidir, e o que aparece no aviso.
  const desconto_pct = Math.max(...estouros.map((e) => Number(e.desconto_pct) || 0))
  const tetos = estouros.map((e) => e.teto_pct).filter((t): t is number => typeof t === 'number' && Number.isFinite(t))
  const teto_pct = tetos.length > 0 ? Math.min(...tetos) : null
  const motivo = motivoDosEstouros(estouros)

  return podeAprovar
    ? { estado: 'APROVADO', motivo, desconto_pct, teto_pct }
    : { estado: 'PENDENTE', motivo, desconto_pct, teto_pct }
}

/** Frase única com tudo que estourou, para o card e para o aviso. */
export function motivoDosEstouros(estouros: EstouroPreco[]): string {
  return estouros
    .map((e) =>
      e.tipo === 'ALCADA'
        ? `${e.item}: ${fmtPct(e.desconto_pct)}% de desconto (alçada ${fmtPct(e.teto_pct ?? 0)}%)`
        : `${e.item}: R$ ${fmtBRL(e.preco_praticado ?? 0)}/m abaixo do mínimo de R$ ${fmtBRL(e.piso ?? 0)}/m`,
    )
    .join(' · ')
}

/**
 * A liberação para o PCP pode acontecer?
 *
 * Só PENDENTE trava. RECUSADO não trava a liberação de propósito: recusar o
 * desconto não é recusar a venda — o comercial corrige o preço e segue. Se
 * travasse, um "não" deixaria o orçamento em limbo permanente.
 */
export function bloqueiaLiberacao(estado: EstadoAprovacao | null | undefined): boolean {
  return estado === 'PENDENTE'
}

/** Texto do estado para a tela. */
export function rotuloAprovacao(estado: EstadoAprovacao | null | undefined): string | null {
  switch (estado) {
    case 'PENDENTE':
      return 'Desconto aguardando aprovação'
    case 'APROVADO':
      return 'Desconto aprovado'
    case 'RECUSADO':
      return 'Desconto recusado'
    default:
      return null
  }
}

function fmtPct(n: number): string {
  return (Math.round(n * 100) / 100).toString().replace('.', ',')
}

function fmtBRL(n: number): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
