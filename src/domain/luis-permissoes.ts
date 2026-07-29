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
  // Alinhado à nav (Romaneios e Frota são de logistica+pcp). Antes vendedor e
  // financeiro também tinham, e a ferramenta devolve a carga inteira: placa,
  // motorista e a lista de entregas com CLIENTE e CIDADE de cada pedido — ou
  // seja, o roteiro da empresa toda, incluindo clientes das colegas. Era porta
  // lateral pro escopo do CRM. Se o Kaique quiser que a vendedora acompanhe a
  // entrega DO CLIENTE DELA, o caminho é consulta por numero_pedido, não a
  // listagem aberta.
  logistica_cargas: ['logistica', 'pcp'],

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

/**
 * Id da vendedora quando quem pergunta É vendedora; `null` para quem enxerga a
 * empresa toda (pcp, financeiro, admin).
 *
 * Existe porque autorizar por PAPEL responde "esta pessoa pode ver funil?" mas
 * não responde "QUAL funil". Sem isto, a vendedora pedia "me mostra o funil da
 * Maria" — ou nem isso, bastava "quais tarefas pra hoje" — e recebia a carteira
 * e as anotações de negociação da equipe inteira. É a mesma regra de
 * `escopoVendedor` em painel/crm/shared.ts, só que aplicável às ferramentas.
 */
export function donoObrigatorio(papel: string, userId: string): string | null {
  return papel === 'vendedor' ? userId : null
}
