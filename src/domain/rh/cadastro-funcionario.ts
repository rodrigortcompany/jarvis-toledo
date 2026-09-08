/**
 * CADASTRO DE FUNCIONÁRIO — validação pura do que vai para
 * `toledo_rh_funcionarios`.
 *
 * 🔴 O CPF É O CAMPO MAIS SILENCIOSO DESTE CADASTRO. O casamento do AFD
 * (`casar-funcionarios.ts`) identifica cada marcação pelo CPF; um CPF digitado
 * errado não dá erro nenhum aqui nem lá — ele só nunca casa com ninguém, e o
 * ponto da pessoa desaparece do espelho sem nenhum aviso. Por isso o dígito
 * verificador é conferido de verdade, e não só "parece um CPF" (11 dígitos).
 *
 * 🔴 CARGO TEM DUAS FONTES E ELAS NUNCA COEXISTEM: `cargo_id` (do cadastro
 * `toledo_cargos`) ou `cargo_texto` (livre, para função de fábrica que não
 * existe como perfil de acesso). Gravar os dois criaria duas fontes pro
 * mesmo campo, e a tela teria que escolher qual mostrar — foi assim que o
 * preço do sistema já divergiu da planilha uma vez (ver
 * `project_toledo_custo_bobina_divergente` no histórico do projeto).
 *
 * ⚠️ SEM I/O. Não sabe de banco nem de índice único — checar se o CPF já
 * pertence a outro funcionário é responsabilidade da action, porque só o
 * banco sabe quem mais existe.
 */

import { somenteDigitos } from '@/domain/rh/afd'

export interface PayloadFuncionario {
  nome: string
  /** Como veio da tela — com ou sem máscara. */
  cpf: string | null
  matricula: string | null
  /** Preenchido quando o cargo veio do cadastro `toledo_cargos`. */
  cargoId: string | null
  /** Preenchido quando o cargo foi digitado livre. */
  cargoTexto: string | null
  setor: string | null
  /** `AAAA-MM-DD`. */
  admissao: string
  /** `AAAA-MM-DD`, ou vazio/null quando ainda ativo. */
  demissao: string | null
  /** Como veio da tela — aceita vírgula (formato BR) ou ponto. */
  salario: string | null
  jornadaId: string | null
  /** `AAAA-MM-DD`. Vazio: o cálculo de férias usa a admissão (ver `rh/page.tsx`). */
  feriasInicioAquisitivo: string | null
  telefone: string | null
  observacao: string | null
  /** Liga este funcionário a um login (`toledo_profiles`), quando a mesma pessoa é as duas coisas. */
  profileId: string | null
}

export interface FuncionarioValidado {
  nome: string
  /** Só dígitos, ou `null`. */
  cpf: string | null
  matricula: string | null
  cargoId: string | null
  cargoTexto: string | null
  setor: string | null
  admissao: string
  demissao: string | null
  salario: number | null
  jornadaId: string | null
  feriasInicioAquisitivo: string | null
  telefone: string | null
  observacao: string | null
  profileId: string | null
}

export type ResultadoValidacaoFuncionario = { ok: true; dados: FuncionarioValidado } | { ok: false; erro: string }

const vazio = (s: string | null | undefined): string | null => {
  const t = String(s ?? '').trim()
  return t || null
}

/** `AAAA-MM-DD` só é aceito se o `Date` conseguir interpretar — barra "31/02/2026" e lixo digitado. */
function dataValida(iso: string): boolean {
  return !Number.isNaN(new Date(`${iso}T12:00:00`).getTime())
}

/** O dígito verificador do CPF: soma ponderada dos dígitos anteriores, resto da divisão por 11. */
function digitoVerificadorCpf(base: string): number {
  let soma = 0
  let peso = base.length + 1
  for (const c of base) {
    soma += Number(c) * peso
    peso -= 1
  }
  const resto = soma % 11
  return resto < 2 ? 0 : 11 - resto
}

/**
 * O CPF (11 dígitos, sem máscara) é válido?
 *
 * 🔴 NÃO BASTA A CONTA. `11111111111` satisfaz a fórmula do dígito
 * verificador (é aritmética, não identidade) mas nunca foi emitido pela
 * Receita — todo gerador de CPF de teste "por preguiça" cai nessa sequência,
 * e aceitá-la deixaria passar um CPF que com certeza não existe.
 */
export function cpfValido(cpfSomenteDigitos: string): boolean {
  if (!/^\d{11}$/.test(cpfSomenteDigitos)) return false
  if (/^(\d)\1{10}$/.test(cpfSomenteDigitos)) return false

  const d1 = digitoVerificadorCpf(cpfSomenteDigitos.slice(0, 9))
  const d2 = digitoVerificadorCpf(cpfSomenteDigitos.slice(0, 9) + String(d1))
  return cpfSomenteDigitos === cpfSomenteDigitos.slice(0, 9) + String(d1) + String(d2)
}

/** `111.444.777-35` para exibir — só quando os 11 dígitos estão completos. */
export function formatarCpf(cpfSomenteDigitos: string | null): string | null {
  if (!cpfSomenteDigitos) return null
  if (cpfSomenteDigitos.length !== 11) return cpfSomenteDigitos
  return `${cpfSomenteDigitos.slice(0, 3)}.${cpfSomenteDigitos.slice(3, 6)}.${cpfSomenteDigitos.slice(6, 9)}-${cpfSomenteDigitos.slice(9)}`
}

/** Número do formulário: aceita vírgula (BR) e ponto (US); `null` só quando o texto é vazio. */
function numeroDoFormulario(texto: string): number | null {
  const norm = texto.includes(',') ? texto.replace(/\./g, '').replace(',', '.') : texto
  const n = Number(norm)
  return Number.isFinite(n) ? n : null
}

export function validarFuncionario(p: PayloadFuncionario): ResultadoValidacaoFuncionario {
  const nome = vazio(p.nome)
  if (!nome) return { ok: false, erro: 'Informe o nome do funcionário.' }

  const admissao = vazio(p.admissao)
  if (!admissao) return { ok: false, erro: 'Informe a data de admissão.' }
  if (!dataValida(admissao)) return { ok: false, erro: 'Data de admissão inválida.' }

  const demissao = vazio(p.demissao)
  if (demissao) {
    if (!dataValida(demissao)) return { ok: false, erro: 'Data de demissão inválida.' }
    // Comparação lexical: os dois campos são `AAAA-MM-DD`, e ISO 8601 ordena
    // certo como string — mesma convenção usada em `beneficiosPorFuncionario`.
    if (demissao < admissao) return { ok: false, erro: 'A demissão não pode ser antes da admissão.' }
  }

  // CPF: guarda só dígitos. Índice único é responsabilidade do banco — quem
  // já tem este CPF é a action que sabe dizer (ela enxerga a tabela).
  let cpf: string | null = null
  const cpfBruto = vazio(p.cpf)
  if (cpfBruto) {
    const digitos = somenteDigitos(cpfBruto, 11)
    if (!cpfValido(digitos)) return { ok: false, erro: 'CPF inválido — confira o dígito verificador.' }
    cpf = digitos
  }

  // Cargo: cargoId (cadastro) tem prioridade; texto livre só sobrevive quando
  // não há cargoId. Isto vale mesmo que o payload traga os dois — a tela
  // normal nunca preenche ambos, mas a validação não confia nisso.
  const cargoId = vazio(p.cargoId)
  const cargoTexto = cargoId ? null : vazio(p.cargoTexto)

  const salarioTexto = vazio(p.salario)
  const salario = salarioTexto ? numeroDoFormulario(salarioTexto) : null
  if (salarioTexto && salario == null) return { ok: false, erro: 'Salário inválido — use só números.' }
  if (salario != null && salario < 0) return { ok: false, erro: 'Salário não pode ser negativo.' }

  const feriasInicioAquisitivo = vazio(p.feriasInicioAquisitivo)
  if (feriasInicioAquisitivo && !dataValida(feriasInicioAquisitivo)) {
    return { ok: false, erro: 'Data de início do período aquisitivo de férias inválida.' }
  }

  return {
    ok: true,
    dados: {
      nome,
      cpf,
      matricula: vazio(p.matricula),
      cargoId,
      cargoTexto,
      setor: vazio(p.setor),
      admissao,
      demissao,
      salario,
      jornadaId: vazio(p.jornadaId),
      feriasInicioAquisitivo,
      telefone: vazio(p.telefone),
      observacao: vazio(p.observacao),
      profileId: vazio(p.profileId),
    },
  }
}
