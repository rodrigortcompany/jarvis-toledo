/**
 * O CADASTRO DO CLIENTE PARA A NOTA — cobrado no Ganho de venda com papel.
 *
 * Rodrigo, 15/09/2026: "Cadastro do CLIENTE (NOME, endereço, CPF ou CNPJ,
 * Inscrição Estadual (se CNPJ e se tiver), e-mail não é obrigado) se tiver COM
 * PAPEL (NF) aí é obrigatório esses dados. Todos são obrigatórios, menos email."
 *
 * ─── AS DECISÕES ────────────────────────────────────────────────────────────
 *
 * PF ou PJ SAI DO DOCUMENTO: 11 dígitos é CPF, 14 é CNPJ. Perguntar o tipo em
 * separado seria uma segunda resposta que pode contradizer a primeira.
 *
 * INSCRIÇÃO ESTADUAL "SE TIVER" VIRA ESCOLHA EXPLÍCITA: ou o número, ou a marca
 * "não tem". Campo vazio não diz se a empresa não tem ou se a vendedora não
 * perguntou — e é essa diferença que a nota precisa.
 *
 * ⚠️ CNPJ COM LETRAS. Desde julho de 2026 a Receita emite CNPJ alfanumérico
 * (IN RFB 2.229/2024): as 12 primeiras posições aceitam A–Z, os 2 dígitos
 * verificadores continuam números, e a conta é a mesma com cada caractere
 * valendo (código ASCII − 48). O exemplo da própria Receita, 12.ABC.345/01DE-35,
 * está no teste.
 *
 * ⚠️ CPF NÃO VAI PARA A AUDITORIA (regra do projeto): quem grava registra QUE o
 * cadastro mudou, nunca o número.
 *
 * SEM I/O.
 */

import { cpfValido } from '@/domain/rh/cadastro-funcionario'
import { contarLetras, temCaractereEstranho, textoSemSentido } from '@/domain/texto-sem-sentido'
import {
  normalizarEndereco,
  validarCamposDoEndereco,
  type EnderecoDoCadastro,
  type EntregaDoGanho,
  type ResultadoAcordo,
} from '@/domain/acordo-do-ganho'

export type TipoCliente = 'PF' | 'PJ'

export interface CadastroParaNota {
  nome: string
  documento: string
  /** Só CNPJ. */
  inscricaoEstadual: string | null
  semInscricaoEstadual: boolean
  /** Opcional. */
  email: string | null
  /** `null` = o mesmo endereço da entrega. */
  endereco: EnderecoDoCadastro | null
}

const txt = (v: unknown) => String(v ?? '').trim()

/** CPF/CNPJ sem máscara: dígitos e (CNPJ novo) letras maiúsculas. */
export function limparDocumento(v: unknown): string {
  return txt(v).toUpperCase().replace(/[^0-9A-Z]/g, '')
}

export function tipoDoDocumento(documento: string): TipoCliente | null {
  const d = limparDocumento(documento)
  if (/^\d{11}$/.test(d)) return 'PF'
  if (/^[0-9A-Z]{12}\d{2}$/.test(d)) return 'PJ'
  return null
}

export function cnpjValido(cnpj: string): boolean {
  const c = limparDocumento(cnpj)
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c)) return false
  // Sequência igual passa na conta e nunca foi emitida (mesma nota do `cpfValido`).
  if (/^(.)\1{13}$/.test(c)) return false
  const dv = (base: string, pesos: number[]) => {
    const soma = [...base].reduce((a, ch, i) => a + (ch.charCodeAt(0) - 48) * pesos[i], 0)
    const r = soma % 11
    return r < 2 ? 0 : 11 - r
  }
  const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const d1 = dv(c.slice(0, 12), p1)
  const d2 = dv(c.slice(0, 12) + d1, [6, ...p1])
  return c.endsWith(`${d1}${d2}`)
}

/** "111.444.777-35" / "12.ABC.345/01DE-35" — cru quando não está completo. */
export function formatarDocumento(documento: string | null | undefined): string {
  const d = limparDocumento(documento)
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
  return txt(documento)
}

/**
 * Máscara ENQUANTO se digita: até 11 números é CPF; do 12º caractere em diante
 * (ou com letra, o CNPJ novo) vira CNPJ.
 */
export function mascararDocumento(v: unknown): string {
  const d = limparDocumento(v).slice(0, 14)
  const partes = (tamanhos: number[], seps: string[]) => {
    let saida = ''
    let i = 0
    tamanhos.forEach((t, k) => {
      const pedaco = d.slice(i, i + t)
      if (pedaco) saida += (k > 0 ? seps[k - 1] : '') + pedaco
      i += t
    })
    return saida
  }
  if (d.length <= 11 && /^\d*$/.test(d)) return partes([3, 3, 3, 2], ['.', '.', '-'])
  return partes([2, 3, 3, 4, 2], ['.', '.', '/', '-'])
}

/**
 * Inscrição estadual: 8 a 14 números conforme o estado (RJ tem 8, SP 12, MG
 * 13); produtor rural de SP começa com "P". A conta do dígito muda por estado e
 * fica com a SEFAZ — aqui só o formato, que é o que pega o erro de digitação
 * grosso.
 */
export function limparInscricaoEstadual(v: unknown): string {
  return txt(v).toUpperCase().replace(/[^0-9P]/g, '')
}

export function inscricaoEstadualValida(v: unknown): boolean {
  const ie = limparInscricaoEstadual(v)
  if (!/^P?\d{8,14}$/.test(ie)) return false
  return !/^P?(\d)\1+$/.test(ie)
}

export function emailValido(v: unknown): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(txt(v))
}

/** Nome como sai na nota: sem espaço sobrando. */
export function limparNome(v: unknown): string {
  return txt(v).replace(/\s+/g, ' ')
}

export function validarNomeParaNota(nome: string, tipo: TipoCliente | null): ResultadoAcordo {
  const n = limparNome(nome)
  const quem = tipo === 'PJ' ? 'a razão social' : 'o nome do cliente'
  if (!n) return { ok: false, motivo: `Informe ${quem}, como no documento.` }
  if (temCaractereEstranho(n)) return { ok: false, motivo: `Confira ${quem}: tem símbolo que não existe em nome.` }
  if (contarLetras(n) < 3 || textoSemSentido(n)) return { ok: false, motivo: `Confira ${quem}: "${resumo(n)}" não parece um nome.` }
  // Pessoa física na nota vai com nome e sobrenome.
  if (tipo === 'PF' && n.split(' ').filter((p) => contarLetras(p) >= 2).length < 2) {
    return { ok: false, motivo: 'Informe nome e sobrenome do cliente, como no documento.' }
  }
  return { ok: true }
}

const resumo = (s: string) => (s.length > 24 ? `${s.slice(0, 24)}…` : s)

/**
 * O cadastro fecha a nota?
 *
 * `entrega` é a do mesmo Ganho: "mesmo endereço da entrega" só existe quando
 * há entrega — quem retira na fábrica não deixou endereço para copiar.
 */
export function validarCadastroParaNota(c: CadastroParaNota | null | undefined, entrega: EntregaDoGanho | null | undefined): ResultadoAcordo {
  if (!c) return { ok: false, motivo: 'Venda com papel: preencha o cadastro do cliente para a nota.' }

  const documento = limparDocumento(c.documento)
  if (!documento) return { ok: false, motivo: 'Informe o CPF ou o CNPJ do cliente.' }
  const tipo = tipoDoDocumento(documento)
  if (!tipo) return { ok: false, motivo: 'CPF tem 11 números e CNPJ tem 14 — confira o documento.' }
  if (tipo === 'PF' && !cpfValido(documento)) return { ok: false, motivo: 'CPF inválido — confira os números.' }
  if (tipo === 'PJ' && !cnpjValido(documento)) return { ok: false, motivo: 'CNPJ inválido — confira os números.' }

  const nome = validarNomeParaNota(c.nome, tipo)
  if (!nome.ok) return nome

  if (tipo === 'PJ') {
    const ie = limparInscricaoEstadual(c.inscricaoEstadual)
    if (!ie && !c.semInscricaoEstadual) return { ok: false, motivo: 'Informe a inscrição estadual — ou marque que a empresa não tem.' }
    if (ie && !inscricaoEstadualValida(ie)) return { ok: false, motivo: 'Inscrição estadual com 8 a 14 números — confira.' }
  }

  if (txt(c.email) && !emailValido(c.email)) return { ok: false, motivo: 'E-mail inválido — confira, ou deixe em branco.' }

  if (c.endereco == null) {
    if (!entrega || entrega.retira) return { ok: false, motivo: 'Informe o endereço do cliente — quem retira na fábrica não tem entrega para copiar.' }
    return { ok: true }
  }
  return validarCamposDoEndereco(c.endereco, { exigeCep: true, onde: 'do cliente' })
}

export interface CadastroNormalizado {
  nome: string
  tipo: TipoCliente
  documento: string
  inscricaoEstadual: string | null
  semInscricaoEstadual: boolean
  email: string | null
  endereco: EnderecoDoCadastro | null
}

/** Só depois de `validarCadastroParaNota` dizer ok. */
export function normalizarCadastroParaNota(c: CadastroParaNota): CadastroNormalizado {
  const documento = limparDocumento(c.documento)
  const tipo = tipoDoDocumento(documento) ?? 'PF'
  const ie = tipo === 'PJ' ? limparInscricaoEstadual(c.inscricaoEstadual) : ''
  const email = txt(c.email).toLowerCase()
  return {
    nome: limparNome(c.nome),
    tipo,
    documento,
    inscricaoEstadual: ie || null,
    // PF não tem a pergunta; PJ com número digitado, o número vence a marca.
    semInscricaoEstadual: tipo === 'PJ' && !ie && c.semInscricaoEstadual,
    email: email || null,
    endereco: c.endereco ? normalizarEndereco({ ...c.endereco, referencia: '' }) : null,
  }
}
