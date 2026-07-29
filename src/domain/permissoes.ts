/**
 * PERMISSÃO POR TELA — quem enxerga o quê, tela a tela.
 *
 * PEDIDO (Rodrigo, 29/07/2026): "deveríamos poder escolher CADA tela que os
 * funcionários terão acesso, e criar cargos para esses templates."
 *
 * Três fontes, nesta ordem de precedência:
 *
 *   1. ADMIN            → enxerga tudo, sempre. Não é configurável de propósito:
 *                         alguém precisa conseguir consertar a configuração
 *                         depois de um erro de configuração.
 *   2. TELAS DO USUÁRIO → ajuste fino de UMA pessoa ("a Vera também vê estoque").
 *                         Se estiver preenchido, manda — inclusive TIRANDO o que
 *                         o cargo dava.
 *   3. TELAS DO CARGO   → o template ("Gerente/Coordenador", "Vendedora").
 *   4. PADRÃO DO PAPEL  → o que o sistema sempre fez. É o fallback pra que,
 *                         no dia do deploy, ninguém perca acesso enquanto não
 *                         houver cargo nenhum cadastrado.
 *
 * A lista de telas em si mora em `app/painel/nav.ts` (é a mesma que desenha o
 * menu). Aqui só vive a REGRA, que precisa ser testável sem banco nem servidor.
 *
 * ⚠️ Lista VAZIA e AUSENTE são coisas diferentes:
 *    `[]`   = "configurado para não ver nada" (respeitado);
 *    `null` = "não configurado" (cai pra próxima fonte).
 * Confundir os dois é o jeito clássico de um cargo recém-criado, ainda sem
 * telas marcadas, liberar o sistema inteiro sem querer.
 */

export type OrigemPermissao = 'admin' | 'usuario' | 'cargo' | 'papel'

export interface FontesDePermissao {
  papel: string
  /** Override individual. `null` = não configurado. */
  telasUsuario: string[] | null
  /** Telas do cargo. `null` = pessoa sem cargo. */
  telasCargo: string[] | null
  /** O que este papel sempre viu (vem da nav). */
  padraoDoPapel: string[]
}

/** De onde a permissão desta pessoa está vindo — a tela de Equipe mostra isso. */
export function origemDaPermissao(f: FontesDePermissao): OrigemPermissao {
  if (f.papel === 'admin') return 'admin'
  if (f.telasUsuario !== null) return 'usuario'
  if (f.telasCargo !== null) return 'cargo'
  return 'papel'
}

/**
 * Telas que esta pessoa enxerga. Para admin devolve `todas` — por isso o
 * catálogo completo é parâmetro: o domínio não conhece a nav.
 */
export function telasPermitidas(f: FontesDePermissao, todas: string[]): string[] {
  switch (origemDaPermissao(f)) {
    case 'admin':
      return [...todas]
    case 'usuario':
      return [...(f.telasUsuario ?? [])]
    case 'cargo':
      return [...(f.telasCargo ?? [])]
    default:
      return [...f.padraoDoPapel]
  }
}

/**
 * Esta pessoa pode abrir esta tela?
 *
 * Fail-closed: tela que não está na lista é NEGADA. Não existe "não sei, deixa
 * passar" — foi assim que o `exigirPapel()` sem argumento virou bug em v3.5.
 */
export function podeVerTela(f: FontesDePermissao, tela: string, todas: string[]): boolean {
  if (f.papel === 'admin') return true
  return telasPermitidas(f, todas).includes(tela)
}

/**
 * Normaliza o que veio do banco (jsonb) numa lista de telas.
 *
 * Devolve `null` quando o campo não está configurado, e filtra qualquer chave
 * que não exista mais no catálogo — tela renomeada ou removida não pode virar
 * permissão fantasma pendurada no cargo.
 */
export function normalizarTelas(bruto: unknown, todas: string[]): string[] | null {
  if (bruto === null || bruto === undefined) return null
  if (!Array.isArray(bruto)) return null
  const validas = bruto.filter((t): t is string => typeof t === 'string' && todas.includes(t))
  // Dedup mantendo a ordem do catálogo, pra comparação e exibição estáveis.
  return todas.filter((t) => validas.includes(t))
}
