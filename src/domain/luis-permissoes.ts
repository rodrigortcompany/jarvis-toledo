/**
 * PERMISSÕES DO LUÍS — o que cada papel pode perguntar.
 *
 * REGRA (Rodrigo, 28/07/2026): "o Luisinho só pode funcionar na tela que o
 * funcionário tem acesso, ou ADM que é completão."
 *
 * O Luís não pode virar atalho para ver o que a pessoa não veria navegando.
 * Este mapa espelha `src/app/painel/nav.ts`: se a pessoa não vê a tela, também
 * não pode perguntar sobre aquele assunto.
 *
 * Mora no domínio (e não junto das ferramentas) porque é REGRA DE NEGÓCIO e
 * precisa ser testável sem subir banco nem servidor.
 */

export type PapelLuis = 'admin' | 'vendedor' | 'pcp' | 'producao' | 'logistica' | 'motorista' | 'financeiro'

/**
 * Ferramenta → papéis que podem usá-la. `admin` NÃO aparece aqui: ele passa em
 * tudo por regra, não por enumeração (senão um esquecimento vira bloqueio dele).
 */
export const ESCOPO_FERRAMENTAS: Record<string, PapelLuis[]> = {
  // Operação
  resumo_operacional: ['pcp'],
  producao_ops: ['pcp', 'producao'],
  maquinas: ['pcp', 'producao'],
  estoque_materiais: ['pcp'],
  necessidade_producao: ['pcp'],

  // Logística
  logistica_cargas: ['logistica', 'pcp', 'vendedor', 'financeiro'],

  // Comercial e pedidos
  buscar_pedidos: ['pcp', 'vendedor', 'financeiro'],
  detalhe_pedido: ['pcp', 'vendedor', 'financeiro'],
  catalogo_produtos: ['pcp', 'vendedor', 'financeiro'],
  cores_precos: ['pcp', 'vendedor', 'financeiro'],
  funil_crm: ['vendedor', 'pcp', 'financeiro'],
  preparar_orcamento: ['vendedor', 'pcp', 'financeiro'],

  // Só do dono
  equipe: ['admin'],
  buscar_log: ['admin'],
}

/** O papel pode usar esta ferramenta? Ferramenta sem escopo é NEGADA. */
export function papelPodeUsar(papel: string, ferramenta: string): boolean {
  const permitidos = ESCOPO_FERRAMENTAS[ferramenta]
  if (!permitidos) return false // fail-closed: sem regra declarada, ninguém entra
  if (papel === 'admin') return true
  return (permitidos as string[]).includes(papel)
}

/** Nomes das ferramentas que este papel pode usar. */
export function ferramentasPermitidas(papel: string): string[] {
  return Object.keys(ESCOPO_FERRAMENTAS).filter((f) => papelPodeUsar(papel, f))
}
