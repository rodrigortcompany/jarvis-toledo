// Camada de dados compartilhada — TODO acesso a banco passa por aqui (server-side).
// Padrões: exigirPapel() em toda server action; auditar() em toda mutação;
// registrarEventoStatus() em toda transição de status (PLANO 1.3).

// Defesa em profundidade: falha o build se este módulo (service-role) vazar para
// um Client Component por um import de VALOR. Next declara 'server-only' no
// compilador — não precisa da dependência instalada.
import 'server-only'
import { supabaseService, usuarioAtual, type Papel, type Perfil } from '@/lib/supabase/server'
import type { ContextoAlcada } from '@/domain/alcada'

export class AcessoNegado extends Error {
  constructor(msg = 'Acesso negado') {
    super(msg)
  }
}

/** Client de serviço (service role). NUNCA importar em Client Component. */
export function db() {
  return supabaseService()
}

/**
 * Garante usuário logado com um dos papéis. `admin` sempre passa.
 * Uso: const { perfil } = await exigirPapel('pcp', 'producao')
 */
export async function exigirPapel(...papeis: Papel[]): Promise<{ email: string; perfil: Perfil }> {
  const u = await usuarioAtual()
  if (!u) throw new AcessoNegado('Não autenticado')
  // FAIL-CLOSED: sem papel informado, só admin passa.
  // Antes a lista vazia DESLIGAVA a checagem, e chamadas como `exigirPapel()`
  // — escritas justamente com a intenção "só admin" — liberavam qualquer usuário
  // logado. Encontrado em 4 lugares, incluindo a criação de usuários. Nunca mais.
  const permitidos: Papel[] = papeis.length > 0 ? papeis : ['admin']
  if (u.perfil.papel !== 'admin' && !permitidos.includes(u.perfil.papel)) {
    throw new AcessoNegado(`Papel ${u.perfil.papel} sem acesso`)
  }
  return u
}

/**
 * Contexto de alçada de desconto de quem está lançando (domain/alcada).
 * Alçada não cadastrada → `null` = sem limite (ver a nota de segurança no domínio).
 */
export async function contextoAlcada(perfil: Perfil): Promise<ContextoAlcada> {
  if (perfil.papel === 'admin') return { alcada_pct: null, eh_admin: true }
  const { data } = await db()
    .from('toledo_vendedores')
    .select('alcada_desconto_pct')
    .eq('user_id', perfil.user_id)
    .maybeSingle()
  const bruto = data?.alcada_desconto_pct
  return { alcada_pct: bruto == null ? null : Number(bruto), eh_admin: false }
}

/** Auditoria de mutação (quem, o quê, antes/depois) — ADR-003 (app-level). */
export async function auditar(args: {
  usuario_id: string
  acao: string
  entidade: string
  entidade_id?: string | null
  antes?: unknown
  depois?: unknown
}) {
  await db().from('toledo_auditoria').insert({
    usuario_id: args.usuario_id,
    acao: args.acao,
    entidade: args.entidade,
    entidade_id: args.entidade_id ?? null,
    antes: args.antes ?? null,
    depois: args.depois ?? null,
  })
}

/** Histórico de transição de status + auditoria de overrides (EVENTO_STATUS). */
export async function registrarEventoStatus(args: {
  entidade: string
  entidade_id: string
  de: string | null
  para: string
  usuario_id: string
  motivo?: string | null
  override_validacao?: boolean
}) {
  await db().from('toledo_eventos_status').insert({
    entidade: args.entidade,
    entidade_id: args.entidade_id,
    de: args.de,
    para: args.para,
    usuario_id: args.usuario_id,
    motivo: args.motivo ?? null,
    override_validacao: args.override_validacao ?? false,
  })
}

/** Formata data/hora em pt-BR no fuso da fábrica (America/Sao_Paulo). */
export function fmtData(d: string | Date | null | undefined, comHora = false): string {
  if (!d) return '—'
  const date = typeof d === 'string' ? new Date(d) : d
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: comHora ? undefined : 'numeric',
    hour: comHora ? '2-digit' : undefined,
    minute: comHora ? '2-digit' : undefined,
  }).format(date)
}

/** Formata número BR (m², kg, R$ sem símbolo). */
export function fmtNum(n: number | null | undefined, casas = 2): string {
  if (n == null) return '—'
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(n)
}
