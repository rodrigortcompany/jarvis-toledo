/**
 * O RAMAL DE CADA VENDEDORA.
 *
 * Rodrigo, 21/08/2026: "cada vendedor tem que ter o próprio ramal, para não
 * misturar — depois fica tudo agrupado, todas as ligações por vendedor, um
 * painel por vendedor. Então cada vendedor tem que ter um ramal mesmo,
 * obrigatório."
 *
 * O requisito é de RELATÓRIO, não de conforto: ligação sem ramal próprio cai num
 * balde só, e o painel por vendedora deixa de existir. Não dá para separar
 * depois — o dado nasce misturado.
 *
 * ⚠️ RAMAL CUSTA DINHEIRO. Desde agosto de 2025 a API4COM cobra mensalidade por
 * ramal/usuário (o modelo pré-pago por minuto foi descontinuado). Por isso o
 * sistema SUGERE o número e deixa a criação a um clique consciente, em vez de
 * criar sozinho ao salvar o cadastro: usuário criado por engano, ou vendedora
 * que sai da empresa, deixaria assento pago para trás — e nada aqui apaga ramal
 * sozinho.
 */

/** Onde a numeração da Toledo começa. O 1000 é o Kaique. */
export const PRIMEIRO_RAMAL = 1000

/** Teto de sanidade: acima disso é erro de dado, não crescimento de equipe. */
const ULTIMO_RAMAL = 1999

/**
 * O próximo número livre, a partir do 1000.
 *
 * ⚠️ PREENCHE BURACO. Se a equipe usa 1000, 1001 e 1003, o próximo é **1002**,
 * não 1004. Numeração de ramal é telefone interno: quem saiu liberou o número, e
 * deixar buracos crescendo espalha a equipe por uma faixa cada vez maior sem
 * motivo. Também evita colidir com um ramal criado à mão pelo painel da
 * API4COM — o que existe é o que manda, não um contador nosso.
 */
export function proximoRamalLivre(ocupados: (string | number | null | undefined)[]): string | null {
  const usados = new Set<number>()
  for (const r of ocupados) {
    const n = Number(String(r ?? '').trim())
    if (Number.isInteger(n) && n > 0) usados.add(n)
  }
  for (let n = PRIMEIRO_RAMAL; n <= ULTIMO_RAMAL; n++) {
    if (!usados.has(n)) return String(n)
  }
  return null
}

/**
 * A senha do ramal. Ela vive na central, não no nosso banco — mas quem CRIA
 * precisa mandar uma.
 *
 * ⚠️ SEM CARACTERE AMBÍGUO (0/O, 1/l/I). Esta senha é lida em voz alta e
 * digitada à mão quando alguém configura um softphone no celular, e um zero
 * confundido com "ó" vira chamado de suporte.
 */
export function senhaDeRamal(aleatorio: () => number = Math.random): string {
  const alfabeto = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  let s = ''
  for (let i = 0; i < 12; i++) s += alfabeto[Math.floor(aleatorio() * alfabeto.length)]
  return s
}

/** Divide "Maria Aparecida Souza" em first/last como a API4COM espera. */
export function nomeParaApi4com(nome: string): { first_name: string; last_name: string } {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return { first_name: 'Usuario', last_name: '' }
  return { first_name: partes[0], last_name: partes.slice(1).join(' ') }
}
