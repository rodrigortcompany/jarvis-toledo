import 'server-only'
import { db } from '@/lib/data'
import { exigirTelaDaRota } from '@/lib/data'
import type { EncargosPct } from '@/domain/rh/custo-pessoal'

/**
 * DADOS DO RH — leitura compartilhada entre as três telas do setor.
 *
 * ⚠️ Tudo aqui passa por `exigirTelaDaRota`, que é a guarda de permissão do
 * sistema. RH mostra salário: é a tela mais sensível do painel depois do
 * financeiro, e não pode depender de a rota "não estar no menu" para proteger.
 */

export interface FuncionarioRow {
  id: string
  nome: string
  cpf: string | null
  matricula: string | null
  cargo: string | null
  setor: string | null
  admissao: string
  demissao: string | null
  salario: number | null
  jornadaId: string | null
  jornadaNome: string | null
  feriasInicioAquisitivo: string | null
  telefone: string | null
  ativo: boolean
}

export interface JornadaRow {
  id: string
  nome: string
  /** `{ "1": { entrada, saidaAlmoco, voltaAlmoco, saida }, ... }` — 0=dom..6=sáb. */
  horarios: Record<string, HorarioDoDia>
  cargaSemanalMin: number | null
  ativo: boolean
}

export interface HorarioDoDia {
  entrada?: string | null
  saidaAlmoco?: string | null
  voltaAlmoco?: string | null
  saida?: string | null
}

const num = (v: unknown): number | null => {
  if (v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * A guarda das telas de RH.
 *
 * ⚠️ `exigirTelaDaRota` recebe o PISO DE PAPEL, não a rota — o nome engana. A
 * rota real vem do header que o middleware põe; o argumento é o papel mínimo
 * para quando a checagem por tela não se aplica (server action, que é POST).
 *
 * `admin` como piso porque estas telas mostram SALÁRIO. Quem tem acesso a
 * cargo/permissão não deveria, por isso, ver a folha inteira.
 */
export async function guardaRh() {
  return exigirTelaDaRota('admin')
}

export async function funcionarios(incluirInativos = false): Promise<FuncionarioRow[]> {
  let q = db()
    .from('toledo_rh_funcionarios')
    .select(
      'id, nome, cpf, matricula, cargo_texto, setor, admissao, demissao, salario, jornada_id, ferias_inicio_aquisitivo, telefone, ativo, cargo:cargo_id(nome), jornada:jornada_id(nome)',
    )
    .order('nome')
  if (!incluirInativos) q = q.eq('ativo', true)
  const { data } = await q

  return ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    nome: String(r.nome),
    cpf: (r.cpf as string) ?? null,
    matricula: (r.matricula as string) ?? null,
    // O cargo pode vir do cadastro de cargos OU de texto livre — nem todo cargo
    // de fábrica existe como perfil de acesso do sistema.
    cargo: ((r.cargo as { nome?: string } | null)?.nome ?? (r.cargo_texto as string)) || null,
    setor: (r.setor as string) ?? null,
    admissao: String(r.admissao),
    demissao: (r.demissao as string) ?? null,
    salario: num(r.salario),
    jornadaId: (r.jornada_id as string) ?? null,
    jornadaNome: (r.jornada as { nome?: string } | null)?.nome ?? null,
    feriasInicioAquisitivo: (r.ferias_inicio_aquisitivo as string) ?? null,
    telefone: (r.telefone as string) ?? null,
    ativo: r.ativo !== false,
  }))
}

export async function jornadas(): Promise<JornadaRow[]> {
  const { data } = await db()
    .from('toledo_rh_jornadas')
    .select('id, nome, horarios, carga_semanal_min, ativo')
    .order('nome')
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    nome: String(r.nome),
    horarios: (r.horarios as Record<string, HorarioDoDia>) ?? {},
    cargaSemanalMin: num(r.carga_semanal_min),
    ativo: r.ativo !== false,
  }))
}

/**
 * Os encargos configurados.
 *
 * 🔴 DEVOLVE ZEROS quando ninguém configurou, e isso é a resposta certa — não um
 * default "de mercado". Ver a nota na migration 071: o regime tributário da
 * Toledo não está confirmado, e um percentual chutado entraria no DRE com cara
 * de apurado. A tela mostra que está zerado.
 */
export async function encargos(): Promise<EncargosPct> {
  const { data } = await db()
    .from('toledo_rh_config')
    .select('inss_patronal_pct, rat_pct, terceiros_pct, fgts_pct')
    .eq('id', 1)
    .maybeSingle()
  const r = (data ?? {}) as Record<string, unknown>
  return {
    inssPatronal: num(r.inss_patronal_pct) ?? 0,
    rat: num(r.rat_pct) ?? 0,
    terceiros: num(r.terceiros_pct) ?? 0,
    fgts: num(r.fgts_pct) ?? 0,
  }
}

export interface FuncionarioCompleto {
  id: string
  nome: string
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
  ativo: boolean
}

/**
 * UM funcionário, com os campos CRUS que a tela de edição precisa e a
 * listagem (`funcionarios()`) não traz.
 *
 * `funcionarios()` já resolve `cargo_id`/`cargo_texto` num único `cargo` de
 * exibição — ótimo para a tabela, mas a edição precisa saber QUAL das duas
 * fontes está preenchida para pré-marcar o campo certo do formulário. Por
 * isso este é um SELECT à parte, não um filtro sobre a lista.
 */
export async function funcionario(id: string): Promise<FuncionarioCompleto | null> {
  const { data } = await db()
    .from('toledo_rh_funcionarios')
    .select(
      'id, nome, cpf, matricula, cargo_id, cargo_texto, setor, admissao, demissao, salario, jornada_id, ferias_inicio_aquisitivo, telefone, observacao, profile_id, ativo',
    )
    .eq('id', id)
    .maybeSingle()
  if (!data) return null
  const r = data as unknown as Record<string, unknown>
  return {
    id: String(r.id),
    nome: String(r.nome),
    cpf: (r.cpf as string) ?? null,
    matricula: (r.matricula as string) ?? null,
    cargoId: (r.cargo_id as string) ?? null,
    cargoTexto: (r.cargo_texto as string) ?? null,
    setor: (r.setor as string) ?? null,
    admissao: String(r.admissao),
    demissao: (r.demissao as string) ?? null,
    salario: num(r.salario),
    jornadaId: (r.jornada_id as string) ?? null,
    feriasInicioAquisitivo: (r.ferias_inicio_aquisitivo as string) ?? null,
    telefone: (r.telefone as string) ?? null,
    observacao: (r.observacao as string) ?? null,
    profileId: (r.profile_id as string) ?? null,
    ativo: r.ativo !== false,
  }
}

export interface CargoOpcao {
  id: string
  nome: string
  ativo: boolean
}

/**
 * TODOS os cargos do cadastro `toledo_cargos` — a lista do seletor de cargo
 * do funcionário.
 *
 * ⚠️ INCLUI INATIVO, DE PROPÓSITO (mesma escolha de `jornadas()` acima).
 * Filtrar por ativo aqui faria o cargo de um funcionário já cadastrado
 * SUMIR do próprio formulário de edição dele quando alguém desativasse esse
 * cargo depois — a tela mostraria uma opção vazia sem explicar por quê. Quem
 * decide o que aparece marcado como inativo é a tela, não a consulta.
 */
export async function cargos(): Promise<CargoOpcao[]> {
  const { data } = await db().from('toledo_cargos').select('id, nome, ativo').order('nome')
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    nome: String(r.nome),
    ativo: r.ativo !== false,
  }))
}

export interface PerfilOpcao {
  id: string
  nome: string
}

/**
 * Usuários do sistema (login) para ligar a `profile_id`.
 *
 * ⚠️ SÓ ATIVO. Vincular um funcionário a um login já desativado não ajuda
 * ninguém a decidir nada — some da lista do jeito que a pessoa já sumiu do
 * acesso.
 */
export async function perfisParaVincular(): Promise<PerfilOpcao[]> {
  const { data } = await db().from('toledo_profiles').select('user_id, nome').eq('ativo', true).order('nome')
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
    id: String(r.user_id),
    nome: String(r.nome),
  }))
}

/** Benefícios de cada funcionário, somados — o que a empresa banca por pessoa. */
export async function beneficiosPorFuncionario(): Promise<Record<string, number>> {
  const { data } = await db()
    .from('toledo_rh_funcionario_beneficios')
    .select('funcionario_id, custo_empresa, ate, beneficio:beneficio_id(custo_empresa)')

  const soma: Record<string, number> = {}
  const hoje = new Date().toISOString().slice(0, 10)
  for (const r of (data ?? []) as unknown as Record<string, unknown>[]) {
    // Benefício encerrado não entra no custo de hoje.
    const ate = r.ate as string | null
    if (ate && ate < hoje) continue
    const id = String(r.funcionario_id)
    // O valor da pessoa sobrescreve o do catálogo — condição negociada
    // individualmente é o caso, não a exceção.
    const proprio = num(r.custo_empresa)
    const doCatalogo = num((r.beneficio as { custo_empresa?: unknown } | null)?.custo_empresa)
    soma[id] = (soma[id] ?? 0) + (proprio ?? doCatalogo ?? 0)
  }
  return soma
}
