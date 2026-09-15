/**
 * TEXTO SEM SENTIDO — o "auahushsauhasuuhasua" que não pode virar endereço.
 *
 * Rodrigo, 15/09/2026, no Ganho: "Bloquear de digitar coisas NADA A VER (NO
 * ENDEREÇO, CEP, etc) evitar por exemplo 'auahushsauhasuuhasua' textos assim
 * nada a ver."
 *
 * ─── O LADO PARA ONDE ERRAR ─────────────────────────────────────────────────
 *
 * Um falso positivo TRAVA UMA VENDA DE VERDADE: a vendedora com o cliente na
 * linha e o sistema dizendo que "Kretzschmar" não é nome. Um falso negativo
 * deixa passar um lixo que a aprovação ainda lê antes de liberar. Por isso cada
 * regra aqui é de sinal FORTE, e todas foram passadas contra os 5.570
 * municípios e os 10.751 distritos do IBGE e contra ruas e bairros reais do
 * ViaCEP — nenhum nome real barrado (a amostra fica no teste).
 *
 * O que NÃO se tenta: saber se a rua existe. Isso é o CEP (`buscar-cep`), não
 * adivinhação sobre letras.
 *
 * SEM I/O.
 */

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** O valor inteiro é só um marcador de "qualquer coisa" — não um nome. */
const MARCADORES = new Set(['teste', 'testes', 'test', 'testando', 'asdf', 'qwerty', 'abc', 'abcd', 'nada', 'sei la', 'nao sei', 'null', 'undefined'])

const VOGAIS = new Set(['a', 'e', 'i', 'o', 'u', 'y'])

/** Linhas do teclado, nos dois sentidos: "asdf", "lkjh", "qwer". */
const LINHAS_TECLADO = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const SEQUENCIAS_DE_4 = new Set<string>()
for (const linha of LINHAS_TECLADO) {
  for (const l of [linha, [...linha].reverse().join('')]) {
    for (let i = 0; i + 4 <= l.length; i++) SEQUENCIAS_DE_4.add(l.slice(i, i + 4))
  }
}
// "Liberty", "Property": o único trecho de linha de teclado que é inglês de verdade.
SEQUENCIAS_DE_4.delete('erty')

/**
 * Pares de consoantes da fileira do meio do teclado ("sdfghjkl") que NÃO
 * aparecem em nenhum dos ~16 mil nomes de município, distrito, rua e bairro da
 * amostra. É o rastro do "ajsdhakjsdh": a mão batendo em a-s-d-j-k-h.
 *
 * ⚠️ UM SÓ NÃO BARRA: "Edson" tem "ds", "Khalil" tem "kh", "desde" tem "sd".
 * Barra a palavra com DOIS — isso nenhum nome da amostra tem.
 */
const PARES_DE_SOCO = new Set([
  'df', 'dk', 'dl', 'ds', 'fd', 'fg', 'fh', 'fj', 'fk', 'fs', 'gf', 'gj', 'gk', 'gs', 'hd', 'hf', 'hg', 'hj', 'hk',
  'hs', 'jf', 'jg', 'jh', 'jk', 'jl', 'js', 'kd', 'kf', 'kg', 'kh', 'kj', 'kl', 'ks', 'lj', 'sd', 'sf', 'sg', 'sj',
])

const ROMANO = /^m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/

/** Quantas vezes `pedaco` aparece em `palavra` sem sobrepor. */
function ocorrencias(palavra: string, pedaco: string): number {
  let n = 0
  for (let i = palavra.indexOf(pedaco); i !== -1; i = palavra.indexOf(pedaco, i + pedaco.length)) n++
  return n
}

function palavraSemSentido(p: string): boolean {
  if (p.length < 3) return false
  // "Pio XII", "Dom Pedro II": número romano não é repetição de letra.
  if (ROMANO.test(p)) return false

  // "kkkkk", "aaaa", "Brasiiil".
  if (/(.)\1\1/.test(p)) return true
  // "hahaha", "asdasdasd", "jsjsjs".
  if (/(.{2,4})\1\1/.test(p)) return true
  // "hasuhasuhas": o mesmo trecho de 3 letras três vezes na palavra.
  for (let i = 0; i + 3 <= p.length; i++) if (ocorrencias(p, p.slice(i, i + 3)) >= 3) return true

  // "asdf", "qwer", "lkjh".
  for (let i = 0; i + 4 <= p.length; i++) if (SEQUENCIAS_DE_4.has(p.slice(i, i + 4))) return true
  // "ajsdhakjsdh", "asdasd": dois pares de soco no teclado na mesma palavra.
  let socos = 0
  for (let i = 0; i + 2 <= p.length; i++) if (PARES_DE_SOCO.has(p.slice(i, i + 2)) && ++socos >= 2) return true

  // "sdfghj": seis letras sem vogal nenhuma.
  if (p.length >= 6 && ![...p].some((c) => VOGAIS.has(c))) return true
  // Sete consoantes seguidas. ("Kretzschmar" tem seis, e é sobrenome.)
  if (/[^aeiouy]{7}/.test(p)) return true

  // 🔴 O CASO DO PEDIDO. "auahushsauhasuuhasua" são 20 letras com só 4
  // diferentes. Nome longo de verdade varia: Itaquaquecetuba tem 8 em 15.
  // (Araraquara, 4 em 10, fica abaixo das 12 letras de propósito.)
  if (p.length >= 12 && new Set(p).size / p.length <= 1 / 3) return true

  // Nenhum nome de rua, bairro ou cidade brasileira passa disso.
  if (p.length > 24) return true
  return false
}

/**
 * O texto tem cara de digitação aleatória?
 *
 * Vazio NÃO é sem sentido — obrigatoriedade é outra regra, de quem chama.
 */
export function textoSemSentido(texto: string | null | undefined): boolean {
  const t = semAcento(String(texto ?? '').trim()).replace(/\s+/g, ' ')
  if (!t) return false
  if (MARCADORES.has(t)) return true
  const palavras = t.split(/[^a-z]+/).filter(Boolean)
  // "bla bla bla": a mesma palavra três vezes seguidas.
  if (palavras.some((p, i) => i >= 2 && p === palavras[i - 1] && p === palavras[i - 2])) return true
  return palavras.some(palavraSemSentido)
}

/** Letras que o texto tem (com acento conta). */
export function contarLetras(texto: string | null | undefined): number {
  return (String(texto ?? '').match(/\p{L}/gu) ?? []).length
}

/**
 * Só o que um nome ou endereço usa: letras, números, espaço e a pontuação de
 * endereço ("Av. Brasil, 120 — Galpão 2", "Rua 7 de Setembro, nº 45",
 * "D'Oeste", "Lote 3/Quadra B"). Emoji, "@", "$", "*" e companhia ficam fora.
 */
const CARACTERES_DE_ENDERECO = /^[\p{L}\p{M}\p{N}\s.,;:'’"()/\\&#ºª°+\-–—]*$/u

export function temCaractereEstranho(texto: string | null | undefined): boolean {
  return !CARACTERES_DE_ENDERECO.test(String(texto ?? ''))
}

/** Tira, enquanto se digita, o que nunca pertence a nome ou endereço. */
export function limparDigitacao(texto: string): string {
  return [...texto].filter((c) => CARACTERES_DE_ENDERECO.test(c)).join('')
}
