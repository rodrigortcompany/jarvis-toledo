// Camada de dados compartilhada — TODO acesso a banco passa por aqui (server-side).
// Padrões: exigirPapel() em toda server action; auditar() em toda mutação;
// registrarEventoStatus() em toda transição de status (PLANO 1.3).

// Defesa em profundidade: falha o build se este módulo (service-role) vazar para
// um Client Component por um import de VALOR. Next declara 'server-only' no
// compilador — não precisa da dependência instalada.
import 'server-only'
import { headers } from 'next/headers'
import { supabaseService, usuarioAtual, type Papel, type Perfil } from '@/lib/supabase/server'
import { telaDaRota } from '@/app/painel/nav'
import type { ContextoAlcada } from '@/domain/alcada'
import { linhaDeAuditoria } from '@/domain/auditoria'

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
 * Garante que a pessoa pode abrir ESTA TELA.
 *
 * É o gate que o Rodrigo pediu em 29/07/2026 ("escolher CADA tela que os
 * funcionários terão acesso"). Substitui o `exigirPapel` nas PÁGINAS — nas
 * server actions o gate de papel continua, porque ação não é tela: quem pode
 * ver Pedidos não necessariamente pode marcar PAGO.
 *
 * Quem não tem cargo nem override cai no padrão do papel, que é exatamente o
 * que o sistema fazia antes — por isso trocar `exigirPapel` por `exigirTela`
 * numa página não muda o acesso de ninguém enquanto o admin não configurar.
 *
 * `tela` é o href da nav (ver TODAS_AS_TELAS).
 */
export async function exigirTela(tela: string): Promise<{ email: string; perfil: Perfil }> {
  const u = await usuarioAtual()
  if (!u) throw new AcessoNegado('Não autenticado')
  if (u.perfil.papel === 'admin') return u
  if (!u.perfil.telas.includes(tela)) {
    throw new AcessoNegado(`Sem acesso à tela ${tela}`)
  }
  return u
}

/**
 * Telas que autorizam uma à outra. Não é atalho de permissão: são duas visões
 * da MESMA tabela (toledo_pedidos, cortada por `liberado_em`), e quem pode ver
 * um lado não descobre nada de novo ao abrir o outro.
 */
const EQUIVALENTES: Record<string, string> = {
  '/painel/pedidos': '/painel/orcamentos',
  '/painel/orcamentos': '/painel/pedidos',
}

/**
 * Igual a `exigirTela`, mas descobre a tela sozinho a partir da rota que está
 * sendo aberta (header carimbado pelo middleware + `telaDaRota`).
 *
 * É o que permite os guards de módulo (guardFinanceiro, guardCRM, …) passarem
 * a valer POR TELA sem que nenhuma das ~70 páginas precise ser editada: cada
 * uma já chama o guard do seu módulo, e o guard agora sabe onde está.
 *
 * `papeisMinimos` continua sendo checado: é o piso que existia antes. Assim,
 * enquanto ninguém configurar cargo, o comportamento é byte a byte o de hoje.
 * Quando o admin CONCEDE uma tela a alguém, o piso precisa deixar passar — por
 * isso quem tem a tela liberada explicitamente pula o piso.
 */
export async function exigirTelaDaRota(...papeisMinimos: Papel[]): Promise<{ email: string; perfil: Perfil }> {
  const u = await usuarioAtual()
  if (!u) throw new AcessoNegado('Não autenticado')
  if (u.perfil.papel === 'admin') return u

  const h = await headers()
  const rota = h.get('x-toledo-rota')
  // ⚠️ SÓ GET. Server action é POST e pode ser disparada de qualquer rota:
  // autorizar uma ação pelo caminho de onde ela foi chamada seria deixar o
  // atacante escolher o próprio gate. Em POST caímos no piso de papel, que é
  // exatamente o que valia antes desta feature.
  const ehRenderizacaoDePagina = (h.get('x-toledo-metodo') ?? 'GET') === 'GET'
  const tela = ehRenderizacaoDePagina && rota ? telaDaRota(rota) : null

  if (tela) {
    // A tela manda: se está na lista da pessoa, entra (mesmo que o papel dela
    // não fosse o padrão dessa tela — isso é a CONCESSÃO funcionando).
    if (u.perfil.telas.includes(tela)) return u
    // ORÇAMENTOS e PEDIDOS são a MESMA tabela vista dos dois lados, e o detalhe
    // (/painel/pedidos/[id]), o "novo" e o "importar" moram sob /painel/pedidos.
    // Sem esta equivalência, o cargo montado só com "Orçamentos" — que é a
    // escolha natural pra uma vendedora — dá lista funcionando e /sem-acesso
    // ao clicar em qualquer linha dela.
    const gemea = EQUIVALENTES[tela]
    if (gemea && u.perfil.telas.includes(gemea)) return u
    throw new AcessoNegado(`Sem acesso à tela ${tela}`)
  }

  // Rota sem tela no catálogo (sub-rota utilitária): cai no piso de papel.
  const permitidos: Papel[] = papeisMinimos.length > 0 ? papeisMinimos : ['admin']
  if (!permitidos.includes(u.perfil.papel)) throw new AcessoNegado(`Papel ${u.perfil.papel} sem acesso`)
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
  const { error } = await db().from('toledo_auditoria').insert(linhaDeAuditoria(args))
  // A auditoria não derruba a ação; mas falhar calada foi o que escondeu as
  // telas de configuração do log por semanas. Fica ao menos no log do servidor.
  if (error) console.error(`[auditoria] ${args.acao} não gravou: ${error.message}`)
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
