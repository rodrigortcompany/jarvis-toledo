/**
 * BUSCA DE CLIENTE EXISTENTE — regra pura.
 *
 * ORIGEM (mapa mental 1.1): "Campo de Busca por cliente existente → Celular, Nome".
 * Kaique: "ela digita o celular e vai filtrando na hora".
 *
 * Antes o CRM tinha um <select> com a lista inteira ("Escolha o cliente…") —
 * impraticável com a base real. Aqui fica só a regra de casamento; a tela é o
 * componente @/components/busca-cliente.
 */

export interface ClienteBuscavel {
  id: string
  nome: string
  /** A busca também casa por telefone, ignorando máscara. */
  telefones?: string[] | null
}

/** Texto comparável: sem acento, minúsculo, sem espaço nas pontas. */
function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

/** Só os dígitos — casa "(19) 99909-0592" com "999090592". */
function digitos(s: string): string {
  return s.replace(/\D+/g, '')
}

/**
 * Mínimo de dígitos para a busca por telefone valer. Com 1–2 dígitos quase todo
 * telefone casaria (todo mundo tem "19"), o que atrapalharia em vez de ajudar.
 */
const MIN_DIGITOS = 3

/** Casa por NOME (texto) ou por TELEFONE (dígitos). Busca vazia = lista inteira. */
export function filtrarClientes<T extends ClienteBuscavel>(clientes: T[], busca: string): T[] {
  const termo = normalizar(busca)
  if (termo === '') return clientes
  const num = digitos(busca)
  return clientes.filter((c) => {
    if (normalizar(c.nome).includes(termo)) return true
    if (num.length >= MIN_DIGITOS) return (c.telefones ?? []).some((t) => digitos(String(t)).includes(num))
    return false
  })
}

/**
 * Casa um termo contra um texto livre OU um telefone, ignorando máscara.
 *
 * É a MESMA regra do campo do modal, extraída porque a busca do funil fazia
 * `"nome telefone".includes(termo)` na string crua: o telefone está gravado
 * como "34 99933-0003", então digitar "999330003" (do jeito que a pessoa copia
 * do WhatsApp) não casava com nada. Duas caixas de busca na mesma tela com
 * comportamentos diferentes é pior que uma busca ruim.
 */
export function casaBusca(texto: string, telefone: string | null | undefined, busca: string): boolean {
  const termo = normalizar(busca)
  if (termo === '') return true
  if (normalizar(texto).includes(termo)) return true
  const num = digitos(busca)
  if (num.length < MIN_DIGITOS) return false
  return digitos(String(telefone ?? '')).includes(num)
}

/** Primeiro telefone não vazio do cliente (mostrado abaixo do nome na lista). */
export function telefonePrincipal(c: ClienteBuscavel): string | null {
  const t = (c.telefones ?? []).find((x) => String(x).trim() !== '')
  return t ? String(t) : null
}
