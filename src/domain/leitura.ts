/**
 * LEITURA QUE TEM QUE TER DADO CERTO.
 *
 * O PostgREST não lança quando a consulta falha: devolve `{ data: null, error }`.
 * O padrão da casa nas telas logadas é `data ?? []`, e lá ele é tolerável —
 * alguém está olhando e recarrega. Numa tela que ninguém opera (a parede da
 * fábrica), a mesma linha transforma "o banco não respondeu" em "zero ordens,
 * nenhuma máquina parada", e o número errado fica no ar com cara de certo.
 *
 * Puro de propósito: recebe o formato `{ data, error }` e não sabe de Supabase.
 */

/** Uma consulta como ela volta do banco: as linhas, ou o erro. */
export interface Leitura<T> {
  data: T[] | null
  error: { message: string } | null
}

/**
 * 🔴 Erro LANÇA — nunca vira lista vazia. Lista vazia continua valendo quando a
 * consulta deu certo e não achou nada, que é outra afirmação.
 *
 * `oQue` entra na mensagem para o log dizer QUAL das consultas caiu.
 */
export function linhasOuFalha<T>(leitura: Leitura<T>, oQue: string): T[] {
  if (leitura.error) throw new Error(`Não consegui ler ${oQue}: ${leitura.error.message}`)
  return leitura.data ?? []
}
