/**
 * O ACORDO DO GANHO — como o cliente vai pagar e onde a mercadoria vai.
 *
 * Rodrigo, 15/09/2026, com o print de um pedido impresso: "No pedido, precisa
 * estar como ficou acordado o pagamento, endereço completo da entrega (com
 * referência), e valor total, meios de pagamentos... assim que arrastar pra
 * dentro da etapa GANHO, precisa solicitar todas essas informações, pq dali pra
 * frente já tem que ter todos os dados."
 *
 * Decisões dele no mesmo dia: entrada e saldo com meios SEPARADOS, mais uma
 * observação do combinado; entrega com endereço completo e ponto de
 * referência, OU cliente retira na fábrica.
 *
 * SEM I/O. As duas telas de Ganho (quadro e negócio), o servidor e os papéis
 * (pedido, romaneio, folha de produção) leem daqui — uma frase só por coisa.
 */

import type { FormaPagamento } from '@/domain/forma-pagamento'

export type ResultadoAcordo = { ok: true } | { ok: false; motivo: string }

export const UFS = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA',
  'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
] as const

export interface EnderecoDeEntrega {
  cep: string
  logradouro: string
  numero: string
  complemento?: string | null
  bairro: string
  cidade: string
  uf: string
  /** "Endereço completo da entrega (com referência)": obrigatória. */
  referencia: string
}

export type EntregaDoGanho = { retira: true } | { retira: false; endereco: EnderecoDeEntrega }

const txt = (v: unknown) => String(v ?? '').trim()

/** CEP só com números, estado em maiúscula, complemento vazio vira null. */
export function normalizarEndereco(e: EnderecoDeEntrega): EnderecoDeEntrega {
  const complemento = txt(e.complemento)
  return {
    cep: txt(e.cep).replace(/\D/g, ''),
    logradouro: txt(e.logradouro),
    numero: txt(e.numero),
    complemento: complemento || null,
    bairro: txt(e.bairro),
    cidade: txt(e.cidade),
    uf: txt(e.uf).toUpperCase(),
    referencia: txt(e.referencia),
  }
}

/**
 * A entrega pode fechar o Ganho?
 *
 * ⚠️ A REFERÊNCIA É OBRIGATÓRIA. Foi o pedido ("com referência"), e é o que o
 * motorista usa quando o número da obra não existe na placa.
 */
export function validarEntregaDoGanho(e: EntregaDoGanho | null | undefined): ResultadoAcordo {
  if (!e) return { ok: false, motivo: 'Informe o endereço de entrega ou se o cliente retira na fábrica.' }
  if (e.retira) return { ok: true }
  const n = normalizarEndereco(e.endereco)
  if (!n.cep) return { ok: false, motivo: 'Informe o CEP da entrega.' }
  if (n.cep.length !== 8) return { ok: false, motivo: 'CEP com 8 números.' }
  if (!n.logradouro) return { ok: false, motivo: 'Informe a rua da entrega.' }
  if (!n.numero) return { ok: false, motivo: 'Informe o número da entrega (ou "s/n").' }
  if (!n.bairro) return { ok: false, motivo: 'Informe o bairro da entrega.' }
  if (!n.cidade) return { ok: false, motivo: 'Informe a cidade da entrega.' }
  if (!(UFS as readonly string[]).includes(n.uf)) return { ok: false, motivo: 'Escolha o estado da entrega.' }
  if (!n.referencia) return { ok: false, motivo: 'Informe um ponto de referência — é o que o motorista usa para achar a obra.' }
  return { ok: true }
}

/** Endereço como os papéis imprimem: rua, bairro/cidade, referência. */
export function linhasDoEndereco(e: {
  logradouro?: string | null
  numero?: string | null
  complemento?: string | null
  bairro?: string | null
  cidade?: string | null
  uf?: string | null
  cep?: string | null
  referencia?: string | null
}): string[] {
  const rua = [txt(e.logradouro), txt(e.numero)].filter(Boolean).join(', ')
  const primeira = [rua, txt(e.complemento)].filter(Boolean).join(' — ')
  const cep = txt(e.cep).replace(/\D/g, '')
  const cidadeUf = [txt(e.cidade), txt(e.uf)].filter(Boolean).join('/')
  const segunda = [txt(e.bairro), cidadeUf, cep.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : txt(e.cep)].filter(Boolean).join(' · ')
  const ref = txt(e.referencia)
  return [primeira, segunda, ref ? `Referência: ${ref}` : ''].filter(Boolean)
}

const reais = (n: number) => `R$ ${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`
const r2 = (n: number) => Math.round(n * 100) / 100

/** "no PIX", "em dinheiro", "no cartão". */
function noMeio(f: string | null | undefined): string {
  if (f === 'DINHEIRO') return 'em dinheiro'
  if (f === 'CARTAO') return 'no cartão'
  if (f === 'PIX') return 'no PIX'
  return ''
}

/** Os meios combinados cobrem entrada e saldo? */
export function validarMeiosDoGanho(d: {
  total: number
  entrada: number
  entradaForma: FormaPagamento | string | null | undefined
  saldoForma: FormaPagamento | string | null | undefined
}): ResultadoAcordo {
  const saldo = r2(d.total - d.entrada)
  if (d.entrada > 0 && !txt(d.entradaForma)) return { ok: false, motivo: 'Informe como a entrada vai ser paga.' }
  if (saldo > 0 && !txt(d.saldoForma)) return { ok: false, motivo: 'Informe como o saldo vai ser pago.' }
  return { ok: true }
}

/**
 * O combinado em frases — no pedido impresso e no histórico do negócio.
 *
 * No cartão, a parcela é a do LINK (`saldoNoLink`, já com o juro que o comprador
 * paga): é o número que ele vai ver na fatura.
 */
export function linhasDoPagamentoAcordado(d: {
  total: number
  entrada: number
  entradaForma: string | null
  saldoForma: string | null
  parcelas: number | null
  saldoNoLink: number | null
  obs: string | null
}): string[] {
  const linhas: string[] = []
  const saldo = r2(d.total - d.entrada)
  if (saldo <= 0) {
    linhas.push(`Pagamento integral: ${reais(d.entrada)} ${noMeio(d.entradaForma)}`.trim())
  } else {
    linhas.push(d.entrada > 0 ? `Entrada: ${reais(d.entrada)} ${noMeio(d.entradaForma)}`.trim() : 'Sem entrada')
    if (d.saldoForma === 'CARTAO' && d.parcelas && d.parcelas > 0) {
      const parcela = r2((d.saldoNoLink ?? saldo) / d.parcelas)
      linhas.push(`Saldo: ${reais(saldo)} no cartão em ${d.parcelas}x de ${reais(parcela)}`)
    } else {
      linhas.push(`Saldo: ${reais(saldo)} ${noMeio(d.saldoForma)}`.trim())
    }
  }
  const obs = txt(d.obs)
  if (obs) linhas.push(`Combinado: ${obs}`)
  return linhas
}
