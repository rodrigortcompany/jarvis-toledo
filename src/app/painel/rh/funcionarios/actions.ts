'use server'

// FUNCIONÁRIOS — server actions. Cadastra quem trabalha na Toledo
// (`toledo_rh_funcionarios`), a tabela que o Espelho de Ponto e o custo
// mensal (rh/page.tsx) já leem e ninguém ainda gravava — sem funcionário
// cadastrado a importação de ponto casa zero documentos (ver task-2-brief.md).
//
// PADRÃO DA CASA (jornadas/actions.ts): guardaRh() no topo de toda action;
// auditar() em toda mutação; quem valida de verdade é o SERVIDOR
// (validarFuncionario), a tela só usa o mesmo domínio para o preview.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { guardaRh } from '@/app/painel/rh/shared'
import { validarFuncionario, type PayloadFuncionario, type FuncionarioValidado } from '@/domain/rh/cadastro-funcionario'

const ROTA = '/painel/rh'

type ResultadoFuncionario = { ok: true; id: string } | { ok: false; erro: string }

/** Os campos da linha, no formato que `toledo_rh_funcionarios` espera. */
function paraLinha(d: FuncionarioValidado) {
  return {
    nome: d.nome,
    cpf: d.cpf,
    matricula: d.matricula,
    cargo_id: d.cargoId,
    cargo_texto: d.cargoTexto,
    setor: d.setor,
    admissao: d.admissao,
    demissao: d.demissao,
    salario: d.salario,
    jornada_id: d.jornadaId,
    ferias_inicio_aquisitivo: d.feriasInicioAquisitivo,
    telefone: d.telefone,
    observacao: d.observacao,
    profile_id: d.profileId,
  }
}

/**
 * As mesmas colunas que `paraLinha` grava — nunca `select('*')` para ler o
 * "antes" da auditoria: `*` também traria `id`, `ativo`, `criado_em`..., que
 * ninguém compara nem lê no log.
 */
const COLUNAS_AUDITADAS =
  'nome, cpf, matricula, cargo_id, cargo_texto, setor, admissao, demissao, salario, jornada_id, ferias_inicio_aquisitivo, telefone, observacao, profile_id'

interface LinhaFuncionarioAuditavel {
  salario?: unknown
  cpf?: unknown
  [k: string]: unknown
}

function numeroOuNulo(v: unknown): number | null {
  return v == null ? null : Number(v)
}

/**
 * 🔴 SALÁRIO E CPF NUNCA GRAVAM O VALOR EM `toledo_auditoria` (achado da
 * revisão final, 08/09/2026). `guardaRh()` garante que só admin executa ESTA
 * action — mas quem LÊ o log depois é outra guarda: a tela /painel/log chama
 * `exigirTelaDaRota('admin')` (lib/data.ts), e essa função deixa um cargo
 * NÃO-admin abrir uma tela do catálogo quando o dono concede (o mesmo
 * mecanismo que dá "Orçamentos" para uma vendedora). Sem isto, conceder o Log
 * a alguém passaria, sem ninguém decidir isso, a mostrar a folha inteira.
 * Registra QUE o campo mudou — o número e o CPF em si não saem desta função.
 */
function semSalarioECpf(depois: FuncionarioValidado, antes: LinhaFuncionarioAuditavel | null): Record<string, unknown> {
  const { salario, cpf, ...resto } = depois
  const salarioMudou = numeroOuNulo(salario) !== numeroOuNulo(antes ? antes.salario : null)
  const cpfMudou = (cpf ?? null) !== (antes ? (antes.cpf ?? null) : null)
  const marcador = antes == null ? '(definido)' : '(alterado)'

  const resultado: Record<string, unknown> = { ...resto }
  if (salarioMudou) resultado.salario = marcador
  if (cpfMudou) resultado.cpf = marcador
  return resultado
}

/** Mesmo corte do lado "antes" — sem isto o `select` explícito acima (em vez
 * de `*`) não adiantaria nada: salário e CPF crus continuariam indo para
 * `toledo_auditoria.antes`. */
function antesSemSalarioECpf(antes: LinhaFuncionarioAuditavel): Record<string, unknown> {
  const copia: Record<string, unknown> = { ...antes }
  delete copia.salario
  delete copia.cpf
  return copia
}

/**
 * Quem já tem este CPF, se alguém tiver.
 *
 * 🔴 SEM ISTO A MENSAGEM SERIA "erro ao salvar". O índice único da migration
 * 071 barra o INSERT/UPDATE, e a pessoa que cadastra não tem como saber SE o
 * CPF já existe porque digitou errado o próprio ou porque o funcionário já
 * está no sistema sob outro nome — a pergunta certa é sempre "de quem é esse
 * CPF", não "o que deu errado".
 */
async function quemTemEsteCpf(cpf: string, excluirId?: string): Promise<string | null> {
  let q = db().from('toledo_rh_funcionarios').select('nome').eq('cpf', cpf)
  if (excluirId) q = q.neq('id', excluirId)
  const { data } = await q.maybeSingle()
  return (data as { nome?: string } | null)?.nome ?? null
}

function mensagemDeCpfDuplicado(dono: string | null): string {
  return dono ? `Este CPF já está cadastrado para ${dono}.` : 'Este CPF já está cadastrado para outro funcionário.'
}

export async function criarFuncionario(payload: PayloadFuncionario): Promise<ResultadoFuncionario> {
  try {
    const { perfil } = await guardaRh()
    const v = validarFuncionario(payload)
    if (!v.ok) return { ok: false, erro: v.erro }
    const dados = v.dados

    // Checagem prévia: cobre o caminho comum com uma mensagem boa. O índice
    // único (abaixo) é quem garante a regra de verdade — esta consulta só
    // existe para não deixar a pessoa descobrir o duplicado só no erro cru.
    if (dados.cpf) {
      const dono = await quemTemEsteCpf(dados.cpf)
      if (dono) return { ok: false, erro: mensagemDeCpfDuplicado(dono) }
    }

    const { data, error } = await db().from('toledo_rh_funcionarios').insert(paraLinha(dados)).select('id').single()
    if (error) {
      if (error.code === '23505') {
        return { ok: false, erro: mensagemDeCpfDuplicado(dados.cpf ? await quemTemEsteCpf(dados.cpf) : null) }
      }
      return { ok: false, erro: `Erro ao salvar: ${error.message}` }
    }

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'rh.funcionario.criar',
      entidade: 'toledo_rh_funcionarios',
      entidade_id: data.id,
      depois: semSalarioECpf(dados, null),
    })
    revalidatePath(ROTA)
    return { ok: true, id: data.id }
  } catch (e) {
    return { ok: false, erro: `Falha ao criar funcionário: ${e instanceof Error ? e.message : 'erro'}` }
  }
}

export async function atualizarFuncionario(id: string, payload: PayloadFuncionario): Promise<ResultadoFuncionario> {
  try {
    const { perfil } = await guardaRh()
    if (!id) return { ok: false, erro: 'Funcionário não informado.' }
    const v = validarFuncionario(payload)
    if (!v.ok) return { ok: false, erro: v.erro }
    const dados = v.dados

    const svc = db()
    const { data: antesRaw } = await svc.from('toledo_rh_funcionarios').select(COLUNAS_AUDITADAS).eq('id', id).maybeSingle()
    if (!antesRaw) return { ok: false, erro: 'Funcionário não encontrado.' }
    const antes = antesRaw as unknown as LinhaFuncionarioAuditavel

    if (dados.cpf) {
      const dono = await quemTemEsteCpf(dados.cpf, id)
      if (dono) return { ok: false, erro: mensagemDeCpfDuplicado(dono) }
    }

    const { error } = await svc
      .from('toledo_rh_funcionarios')
      .update({ ...paraLinha(dados), atualizado_em: new Date().toISOString() })
      .eq('id', id)
    if (error) {
      if (error.code === '23505') {
        return { ok: false, erro: mensagemDeCpfDuplicado(dados.cpf ? await quemTemEsteCpf(dados.cpf, id) : null) }
      }
      return { ok: false, erro: `Erro ao salvar: ${error.message}` }
    }

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'rh.funcionario.atualizar',
      entidade: 'toledo_rh_funcionarios',
      entidade_id: id,
      antes: antesSemSalarioECpf(antes),
      depois: semSalarioECpf(dados, antes),
    })
    revalidatePath(ROTA)
    revalidatePath(`${ROTA}/funcionarios/${id}`)
    return { ok: true, id }
  } catch (e) {
    return { ok: false, erro: `Falha ao salvar funcionário: ${e instanceof Error ? e.message : 'erro'}` }
  }
}

/**
 * Desativa (ou reativa) — NUNCA apaga.
 *
 * Funcionário com marcação de ponto não pode sumir: o espelho do mês passado
 * deixaria de existir (`toledo_rh_marcacoes.funcionario_id` é `on delete
 * cascade` — apagar o funcionário apagaria o histórico de ponto dele junto).
 * Desativar só tira a pessoa da lista padrão e das opções de cadastro novo.
 */
export async function alternarAtivoFuncionario(fd: FormData): Promise<void> {
  const { perfil } = await guardaRh()
  const id = String(fd.get('id') ?? '')
  const ativo = String(fd.get('ativo') ?? '') === '1'
  if (!id) redirect(`${ROTA}?erro=${encodeURIComponent('Funcionário não informado.')}`)

  const svc = db()
  const { data: antes } = await svc.from('toledo_rh_funcionarios').select('id, nome, ativo').eq('id', id).maybeSingle()
  if (!antes) redirect(`${ROTA}?erro=${encodeURIComponent('Funcionário não encontrado.')}`)
  if (antes!.ativo === ativo) redirect(ROTA) // nada a fazer

  const { error } = await svc.from('toledo_rh_funcionarios').update({ ativo }).eq('id', id)
  if (error) redirect(`${ROTA}?erro=${encodeURIComponent(`Erro: ${error.message}`)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: ativo ? 'rh.funcionario.reativar' : 'rh.funcionario.desativar',
    entidade: 'toledo_rh_funcionarios',
    entidade_id: id,
    antes,
    depois: { ativo },
  })
  revalidatePath(ROTA)
  redirect(`${ROTA}?ok=${encodeURIComponent(`Funcionário "${antes!.nome}" ${ativo ? 'reativado' : 'desativado'}.`)}`)
}
