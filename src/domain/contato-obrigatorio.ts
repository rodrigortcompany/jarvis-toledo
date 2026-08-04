/**
 * CONTATO MÍNIMO — nome, WhatsApp e cidade são obrigatórios.
 *
 * REGRA (Rodrigo, 04/08/2026): "Campos NOME, TELEFONE (WHATSAPP), CIDADE são
 * obrigatórios! até mesmo para Orçamento/novo lead."
 *
 * POR QUÊ: sem telefone não existe follow-up — a cadência dispara tarefas para
 * alguém que ninguém consegue ligar. Sem cidade não se calcula frete nem se
 * agrupa carga. Eram os dois campos "(opcional)" do modal de lead, e é por isso
 * que metade do funil não podia ser trabalhada.
 *
 * ⚠️ Vale para o CADASTRO NOVO. Cliente já na carteira passa direto: o telefone
 * dele está no cadastro, e barrar aqui obrigaria a re-digitar o que o sistema já
 * sabe (ou pior, a inventar um número para poder salvar).
 */

export interface ContatoMinimo {
  nome?: string | null
  telefone?: string | null
  cidade?: string | null
}

export type ValidacaoContato = { ok: true; telefone: string } | { ok: false; erro: string; campo: 'nome' | 'telefone' | 'cidade' }

/** Só os dígitos do que foi digitado ("(19) 99909-0592" → "19999090592"). */
export function soDigitos(s: string | null | undefined): string {
  return String(s ?? '').replace(/\D+/g, '')
}

/**
 * Telefone brasileiro plausível: 10 dígitos (fixo com DDD) ou 11 (celular com
 * DDD e o 9). Aceita o 55 na frente e o descarta.
 *
 * Não valida operadora nem existência — só recusa o que claramente não dá para
 * discar, que é o caso do "0", do "999" e do campo preenchido no chute.
 */
export function telefoneValido(bruto: string | null | undefined): boolean {
  let d = soDigitos(bruto)
  if (d.length === 13 && d.startsWith('55')) d = d.slice(2)
  if (d.length === 12 && d.startsWith('55')) d = d.slice(2)
  if (d.length !== 10 && d.length !== 11) return false
  const ddd = Number(d.slice(0, 2))
  if (ddd < 11 || ddd > 99) return false
  // Celular de 11 dígitos começa com 9 depois do DDD.
  if (d.length === 11 && d[2] !== '9') return false
  return true
}

/** Normaliza para gravar: sempre DDD + número, sem máscara e sem o 55. */
export function normalizarTelefone(bruto: string | null | undefined): string {
  let d = soDigitos(bruto)
  if ((d.length === 13 || d.length === 12) && d.startsWith('55')) d = d.slice(2)
  return d
}

/** Valida os três campos na ordem em que aparecem no formulário. */
export function validarContatoMinimo(c: ContatoMinimo): ValidacaoContato {
  const nome = String(c.nome ?? '').trim()
  if (nome.length < 2) {
    return { ok: false, erro: 'Informe o nome do contato.', campo: 'nome' }
  }
  if (!telefoneValido(c.telefone)) {
    return {
      ok: false,
      erro: 'Informe o WhatsApp com DDD (ex.: 19 99909-0592). Sem telefone não há como fazer follow-up.',
      campo: 'telefone',
    }
  }
  const cidade = String(c.cidade ?? '').trim()
  if (cidade.length < 2) {
    return { ok: false, erro: 'Informe a cidade — é o que define frete e agrupamento de carga.', campo: 'cidade' }
  }
  return { ok: true, telefone: normalizarTelefone(c.telefone) }
}
