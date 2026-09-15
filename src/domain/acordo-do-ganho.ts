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
import { contarLetras, temCaractereEstranho, textoSemSentido } from '@/domain/texto-sem-sentido'
import { diasEntre, ehDataISO } from '@/domain/entrega'

export type ResultadoAcordo = { ok: true } | { ok: false; motivo: string }

export const UFS = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA',
  'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
] as const

/** O endereço do cadastro do cliente (o da nota): tudo menos a referência. */
export interface EnderecoDoCadastro {
  cep: string
  logradouro: string
  numero: string
  complemento?: string | null
  bairro: string
  cidade: string
  uf: string
}

export interface EnderecoDeEntrega extends EnderecoDoCadastro {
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

const resumo = (s: string) => (s.length > 24 ? `${s.slice(0, 24)}…` : s)

/** "s/n", "S/N", "sn", "s.n.", "sem número". */
const SEM_NUMERO = /^(s\s*[./]?\s*n\.?|sem\s+n[uú]mero)$/i

/** Um campo de texto do endereço: presente, sem símbolo estranho, com cara de nome. */
function conferirTexto(valor: string, rotulo: string, minimoDeLetras: number): ResultadoAcordo | null {
  if (temCaractereEstranho(valor)) return { ok: false, motivo: `Confira ${rotulo}: tem símbolo que não existe em endereço.` }
  if (contarLetras(valor) < minimoDeLetras || textoSemSentido(valor)) {
    return { ok: false, motivo: `Confira ${rotulo}: "${resumo(valor)}" não parece um endereço de verdade.` }
  }
  return null
}

/**
 * Os campos de um endereço — o da entrega e o do cadastro usam a mesma régua.
 *
 * 🔴 CEP SÓ OBRIGATÓRIO COM PAPEL (Rodrigo, 15/09/2026: "Tirar CEP obrigatório,
 * tornar obrigatório se for com NF"). Sem papel ele pode faltar — mas, se veio,
 * tem que ser um CEP: 8 números, e não "00000-000".
 *
 * 🔴 NADA DE "auahushsauhasuuhasua" (mesmo dia): rua, bairro, cidade,
 * complemento e referência passam por `textoSemSentido`.
 */
export function validarCamposDoEndereco(
  e: EnderecoDoCadastro & { referencia?: string | null },
  opcoes: { exigeCep: boolean; onde: 'da entrega' | 'do cliente' },
): ResultadoAcordo {
  const n = normalizarEndereco({ ...e, referencia: e.referencia ?? '' })
  const { onde } = opcoes
  if (!n.cep && opcoes.exigeCep) return { ok: false, motivo: `Informe o CEP ${onde} — venda com papel precisa dele na nota.` }
  if (n.cep && n.cep.length !== 8) return { ok: false, motivo: `CEP ${onde} com 8 números.` }
  if (n.cep && /^(\d)\1{7}$/.test(n.cep)) return { ok: false, motivo: `CEP ${onde} inválido — confira os números.` }
  if (!n.logradouro) return { ok: false, motivo: `Informe a rua ${onde}.` }
  const rua = conferirTexto(n.logradouro, `a rua ${onde}`, 3)
  if (rua) return rua
  if (!n.numero) return { ok: false, motivo: `Informe o número ${onde} (ou "s/n").` }
  if (!SEM_NUMERO.test(n.numero) && (!/\d/.test(n.numero) || n.numero.length > 20 || textoSemSentido(n.numero) || temCaractereEstranho(n.numero))) {
    return { ok: false, motivo: `Número ${onde}: use os números da placa (ex.: 120, 45-B, km 12) ou "s/n".` }
  }
  if (n.complemento) {
    const comp = conferirTexto(n.complemento, `o complemento ${onde}`, 0)
    if (comp) return comp
  }
  if (!n.bairro) return { ok: false, motivo: `Informe o bairro ${onde}.` }
  const bairro = conferirTexto(n.bairro, `o bairro ${onde}`, 2)
  if (bairro) return bairro
  if (!n.cidade) return { ok: false, motivo: `Informe a cidade ${onde}.` }
  const cidade = conferirTexto(n.cidade, `a cidade ${onde}`, 3)
  if (cidade) return cidade
  if (!(UFS as readonly string[]).includes(n.uf)) return { ok: false, motivo: `Escolha o estado ${onde}.` }
  return { ok: true }
}

/**
 * A entrega pode fechar o Ganho?
 *
 * ⚠️ A REFERÊNCIA É OBRIGATÓRIA. Foi o pedido ("com referência"), e é o que o
 * motorista usa quando o número da obra não existe na placa.
 */
export function validarEntregaDoGanho(e: EntregaDoGanho | null | undefined, opcoes: { exigeCep: boolean } = { exigeCep: true }): ResultadoAcordo {
  if (!e) return { ok: false, motivo: 'Informe o endereço de entrega ou se o cliente retira na fábrica.' }
  if (e.retira) return { ok: true }
  const campos = validarCamposDoEndereco(e.endereco, { exigeCep: opcoes.exigeCep, onde: 'da entrega' })
  if (!campos.ok) return campos
  const referencia = txt(e.endereco.referencia)
  if (!referencia) return { ok: false, motivo: 'Informe um ponto de referência — é o que o motorista usa para achar a obra.' }
  const ref = conferirTexto(referencia, 'o ponto de referência', 4)
  if (ref) return ref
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

/** Um ano: data prevista além disso é ano digitado errado, não prazo. */
export const DATA_PREVISTA_MAX_DIAS = 365

/**
 * A data prevista de entrega (ou de retirada) — o PRAZO combinado no Ganho.
 *
 * Rodrigo, 15/09/2026: "Adicionar PRAZO/PREVISÃO na tela de GANHO, esse prazo
 * deve sair na folha de Produção como Data Prevista". É a PROMESSA do comercial
 * (`data_maxima_entrega`, ver `domain/entrega`); a data real continua sendo a que
 * o PCP lança.
 *
 * `hoje` vem de quem chama (`hojeSP`): data em ISO, sem fuso no meio.
 */
export function validarDataPrevista(data: string | null | undefined, hoje: string): ResultadoAcordo {
  const d = txt(data)
  if (!d) return { ok: false, motivo: 'Informe a data prevista — o prazo que foi combinado com o cliente.' }
  if (!ehDataISO(d)) return { ok: false, motivo: 'Data prevista inválida — confira o dia.' }
  if (d < hoje) return { ok: false, motivo: 'A data prevista não pode ser antes de hoje.' }
  if (diasEntre(hoje, d) > DATA_PREVISTA_MAX_DIAS) return { ok: false, motivo: 'Data prevista a mais de um ano — confira o ano.' }
  return { ok: true }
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
