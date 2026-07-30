/**
 * PERMISSÕES DO LUÍS — o que cada pessoa pode perguntar.
 *
 * REGRA (Rodrigo, 28/07/2026): "o Luisinho só pode funcionar na tela que o
 * funcionário tem acesso, ou ADM que é completão."
 * REFORÇADA (29/07/2026): "o Luís de cada usuário deve ver e responder somente
 * coisas a que o usuário TENHA acesso."
 *
 * Por isso a ferramenta declara A TELA de onde a informação vem — e não uma
 * lista de papéis. Antes existiam duas listas em paralelo (papéis na nav,
 * papéis aqui) e elas DIVERGIRAM na prática: `logistica_cargas` liberava a
 * rota de entrega inteira pra quem não tinha a tela de Romaneios. Com a tela
 * como chave, o Luís acompanha automaticamente qualquer cargo que o admin
 * criar, sem ninguém lembrar de vir aqui.
 *
 * Ferramenta que exige VÁRIAS telas exige TODAS elas: `resumo_operacional`
 * mistura produção com dinheiro em aberto, então só entra quem enxerga as duas
 * coisas. Cortar por "qualquer uma" transformaria o resumo num vazamento.
 *
 * Mora no domínio (e não junto das ferramentas) porque é REGRA DE NEGÓCIO e
 * precisa ser testável sem subir banco nem servidor.
 */

export type PapelLuis = 'admin' | 'vendedor' | 'pcp' | 'producao' | 'logistica' | 'motorista' | 'financeiro'

/**
 * Ferramenta → telas necessárias (TODAS). As chaves são os `href` da nav.
 *
 * `admin` não aparece: ele passa por regra, não por enumeração (senão um
 * esquecimento aqui vira bloqueio dele).
 */
export const TELAS_DA_FERRAMENTA: Record<string, string[]> = {
  // Operação
  // Panorama que junta produção, estoque, funil E valor em aberto — exige as
  // duas pontas justamente por misturar chão de fábrica com dinheiro.
  resumo_operacional: ['/painel/pcp', '/painel/relatorios'],
  producao_ops: ['/painel/pcp'],
  maquinas: ['/painel/pcp'],
  estoque_materiais: ['/painel/estoque'],
  necessidade_producao: ['/painel/producao-interna'],

  // Logística — devolve a carga com cliente e cidade de cada entrega, então
  // acompanha exatamente quem tem a tela de Romaneios.
  logistica_cargas: ['/painel/logistica/romaneios'],

  // Comercial e pedidos. Estas duas leem toledo_pedidos INTEIRA — orçamento e
  // pedido são a mesma tabela — então exigem as duas telas. É fail-closed de
  // propósito: quem não pode abrir a aba de orçamentos também não pode ouvir
  // deles pelo Luizinho.
  buscar_pedidos: ['/painel/orcamentos', '/painel/pedidos'],
  detalhe_pedido: ['/painel/orcamentos', '/painel/pedidos'],
  catalogo_produtos: ['/painel/crm/produtos'],
  cores_precos: ['/painel/crm/produtos'],
  funil_crm: ['/painel/crm'],
  // ÚNICA ferramenta de escrita: cria lead no funil. Mesma tela do funil.
  criar_lead: ['/painel/crm'],

  // Só do dono
  equipe: ['/painel/equipe'],
  buscar_log: ['/painel/log'],
}

/** Quem está perguntando, já com as telas resolvidas pela sessão. */
export interface QuemPergunta {
  papel: string
  telas: string[]
}

/**
 * Esta pessoa pode usar esta ferramenta?
 *
 * Fail-closed em dois pontos: ferramenta sem telas declaradas é NEGADA, e
 * ferramenta com lista vazia também — "não declarei nada" nunca pode virar
 * "libera pra todo mundo".
 */
export function podeUsarFerramenta(quem: QuemPergunta, ferramenta: string): boolean {
  if (quem.papel === 'admin') return true
  const exigidas = TELAS_DA_FERRAMENTA[ferramenta]
  if (!exigidas || exigidas.length === 0) return false
  return exigidas.every((t) => quem.telas.includes(t))
}

/** Nomes das ferramentas que esta pessoa pode usar. */
export function ferramentasPermitidas(quem: QuemPergunta): string[] {
  return Object.keys(TELAS_DA_FERRAMENTA).filter((f) => podeUsarFerramenta(quem, f))
}

/**
 * Id da vendedora quando quem pergunta É vendedora; `null` para quem enxerga a
 * empresa toda (pcp, financeiro, admin).
 *
 * Existe porque autorizar por TELA responde "esta pessoa pode ver funil?" mas
 * não responde "QUAL funil". Sem isto, a vendedora pedia "me mostra o funil da
 * Maria" — ou nem isso, bastava "quais tarefas pra hoje" — e recebia a carteira
 * e as anotações de negociação da equipe inteira. É a mesma regra de
 * `escopoVendedor` em painel/crm/shared.ts, só que aplicável às ferramentas.
 */
export function donoObrigatorio(papel: string, userId: string): string | null {
  return papel === 'vendedor' ? userId : null
}
