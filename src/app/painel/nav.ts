// Navegação lateral (sidebar premium por setor, com cascata). Estrutura de dados
// PURA e client-safe: o layout (Server Component) filtra por papel e passa o
// resultado pro <Sidebar> (Client). Ícones = strings de path SVG (line icons),
// serializáveis. Permissões por usuário (Onda seguinte) plugam neste mesmo filtro.

export type PapelNav = 'admin' | 'vendedor' | 'pcp' | 'producao' | 'logistica' | 'financeiro'

export interface ItemNav {
  href: string
  label: string
  icon: string
  /** [] = todos os papéis. admin sempre enxerga tudo. */
  papeis: PapelNav[]
}
export interface SetorNav {
  key: string
  label: string
  icon: string
  itens: ItemNav[]
}

/** Line icons (viewBox 24, stroke). Um `d` por ícone (pode ter subpaths). */
export const IC = {
  inicio: 'M3 10.5 12 3l9 7.5M5 9.5V20a1 1 0 0 0 1 1h3v-6h6v6h3a1 1 0 0 0 1-1V9.5',
  funil: 'M3 5h18l-7 8v6l-4 2v-8L3 5z',
  produto: 'M21 8 12 3 3 8l9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8',
  tarefa: 'M9 11l3 3 8-8M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  grafico: 'M3 3v18h18M8 17V9m5 8V5m5 12v-6',
  fabrica: 'M2 20h20M4 20V10l5 3V10l5 3V6l5 3v11M8 20v-4h3v4',
  estoque: 'M12 2 2 7l10 5 10-5-10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
  caminhao: 'M1 4h13v10H1zM14 8h4l4 4v2h-8zM5.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  romaneio: 'M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2M9 4h6a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 12h8M8 16h5',
  pedido: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4H6zM3 6h18M16 10a4 4 0 0 1-8 0',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 8l5-5 5 5M12 3v12',
  doc: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2zM9 7h7M9 11h7',
  relatorio: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zM14 2v6h6M9 13h6M9 17h4',
  dinheiro: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  config:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13a1.65 1.65 0 0 0 .33 1.82l.05.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.1A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.1A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.1a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.1a1.65 1.65 0 0 0-1.5 1z',
  cadastro: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  sino: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  mapa: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  banco: 'M3 21h18M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8',
  receber: 'M12 2v9m0 0 3.5-3.5M12 11 8.5 7.5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3',
} as const

/**
 * A CHAVE de uma tela é o próprio `href`. É o que fica gravado no cargo e no
 * override da pessoa, então não pode mudar à toa: renomear href = quebrar a
 * permissão de quem já tinha (o `normalizarTelas` derruba a chave órfã, o que
 * é seguro, mas silencioso — se mexer, migrar os cargos junto).
 */
export const SETORES: SetorNav[] = [
  {
    key: 'inicio',
    label: 'Início',
    icon: IC.inicio,
    itens: [{ href: '/painel', label: 'Visão geral', icon: IC.inicio, papeis: [] }],
  },
  {
    key: 'comercial',
    label: 'Comercial',
    icon: IC.funil,
    itens: [
      { href: '/painel/crm', label: 'Funil de vendas', icon: IC.funil, papeis: ['vendedor', 'pcp', 'financeiro'] },
      { href: '/painel/orcamentos', label: 'Orçamentos', icon: IC.pedido, papeis: ['pcp', 'vendedor', 'financeiro'] },
      { href: '/painel/pedidos', label: 'Pedidos', icon: IC.pedido, papeis: ['pcp', 'vendedor', 'financeiro'] },
      // Clientes GANHOS, cada vendedora só os dela (Rodrigo, 15/09/2026).
      { href: '/painel/crm/clientes', label: 'Clientes', icon: IC.users, papeis: ['vendedor', 'pcp', 'financeiro'] },
      { href: '/painel/orcamentos/importar', label: 'Importar orçamento', icon: IC.upload, papeis: ['pcp', 'financeiro'] },
      { href: '/painel/crm/produtos', label: 'Produtos', icon: IC.produto, papeis: ['vendedor', 'pcp', 'financeiro'] },
      { href: '/painel/crm/tarefas', label: 'Tarefas', icon: IC.tarefa, papeis: ['vendedor', 'pcp', 'financeiro'] },
      { href: '/painel/comercial', label: 'Cadências & Vendedoras', icon: IC.users, papeis: ['pcp'] },
      // Tela ÚNICA da área desde 11/08/2026. Existiu por um dia um segundo
      // painel em `/painel/comercial/painel` — os dois mostravam funil,
      // conversão e avanço com contas diferentes, e o Kaique via dois números
      // para a mesma pergunta. Foram fundidos aqui; aquela rota redireciona.
      { href: '/painel/dashboards/comercial', label: 'Painel comercial', icon: IC.grafico, papeis: ['vendedor', 'pcp', 'financeiro'] },
    ],
  },
  {
    key: 'producao',
    label: 'Produção',
    icon: IC.fabrica,
    itens: [
      { href: '/painel/pcp', label: 'Kanban PCP', icon: IC.fabrica, papeis: ['pcp', 'producao'] },
      { href: '/painel/estoque', label: 'Estoque MP', icon: IC.estoque, papeis: ['pcp'] },
      { href: '/painel/producao-interna', label: 'Produção interna', icon: IC.fabrica, papeis: ['pcp'] },
      { href: '/painel/dashboards/producao', label: 'Painel produção', icon: IC.grafico, papeis: ['pcp', 'producao'] },
      { href: '/painel/dashboards/estoque', label: 'Painel estoque', icon: IC.grafico, papeis: ['pcp'] },
    ],
  },
  {
    key: 'logistica',
    label: 'Logística',
    icon: IC.caminhao,
    itens: [
      // Carregamento vem ANTES de Romaneios porque é a ordem do trabalho: o
      // pedido sai da produção, espera caminhão, e só então vira carga.
      { href: '/painel/logistica/carregamento', label: 'Carregamento', icon: IC.caminhao, papeis: ['logistica', 'pcp'] },
      { href: '/painel/logistica/romaneios', label: 'Romaneios', icon: IC.romaneio, papeis: ['logistica', 'pcp'] },
      { href: '/painel/logistica/veiculos', label: 'Frota', icon: IC.caminhao, papeis: ['logistica', 'pcp'] },
    ],
  },
  {
    key: 'financeiro',
    label: 'Financeiro',
    icon: IC.dinheiro,
    itens: [
      { href: '/painel/financeiro', label: 'Cockpit', icon: IC.inicio, papeis: ['financeiro'] },
      { href: '/painel/dashboards/financeiro', label: 'Painel financeiro', icon: IC.grafico, papeis: ['financeiro', 'pcp'] },
      { href: '/painel/financeiro/a-pagar', label: 'Contas a pagar', icon: IC.dinheiro, papeis: ['financeiro'] },
      { href: '/painel/financeiro/a-receber', label: 'Contas a receber', icon: IC.receber, papeis: ['financeiro'] },
      { href: '/painel/financeiro/contas', label: 'Tesouraria', icon: IC.banco, papeis: ['financeiro'] },
      { href: '/painel/financeiro/fluxo-caixa', label: 'Fluxo de caixa', icon: IC.grafico, papeis: ['financeiro'] },
      { href: '/painel/financeiro/dre', label: 'DRE (resultado)', icon: IC.relatorio, papeis: ['financeiro'] },
      { href: '/painel/financeiro/fornecedores', label: 'Fornecedores', icon: IC.users, papeis: ['financeiro'] },
      { href: '/painel/financeiro/plano-contas', label: 'Plano de contas', icon: IC.cadastro, papeis: ['financeiro'] },
      { href: '/painel/relatorios', label: 'Relatórios', icon: IC.relatorio, papeis: ['financeiro', 'pcp'] },
    ],
  },
  {
    // 🔴 SETOR PRÓPRIO, e não um item dentro de Configurações (Rodrigo,
    // 07/09/2026: "criar um SETOR DE RH completo"). Pessoal não é cadastro
    // auxiliar: é ponto batido todo dia, falta que precisa de justificativa e
    // custo que entra no DRE. Enterrado em Configurações, ninguém abriria.
    //
    // ⚠️ `Equipe & Permissões` continua em Configurações de propósito: aquilo é
    // quem LOGA no sistema, e é outra pergunta. O operário da perfiladeira está
    // no RH e não tem login.
    key: 'rh',
    label: 'Pessoas & RH',
    icon: IC.users,
    itens: [
      // Jornadas ANTES de Funcionários: o cadastro de funcionário aponta para
      // uma jornada, e cadastrar pessoa sem jornada pronta obriga a voltar
      // depois — a ordem do menu segue a ordem do trabalho.
      { href: '/painel/rh/jornadas', label: 'Jornadas', icon: IC.tarefa, papeis: ['admin'] },
      { href: '/painel/rh', label: 'Funcionários', icon: IC.users, papeis: ['admin'] },
      { href: '/painel/rh/ponto', label: 'Ponto & Jornada', icon: IC.tarefa, papeis: ['admin'] },
      // 🔴 NÃO HÁ ITEM "CUSTO DE PESSOAL". Existia um, apontando para
      // `/painel/rh/custo` — página que nunca foi criada: 404 dentro do menu
      // (achado em 10/09/2026, antes do primeiro deploy do RH). O custo da folha
      // mora em Funcionários (KPI "Custo mensal da folha" e coluna "Custo
      // real"); uma segunda tela para o mesmo número seria duas contas para a
      // mesma pergunta.
      //
      // Encargos é o parâmetro que faltava para esse custo sair certo — INSS
      // patronal, RAT, terceiros e FGTS nascem zerados e só davam para
      // preencher por SQL (task-1, plano 09/09/2026).
      { href: '/painel/rh/encargos', label: 'Encargos patronais', icon: IC.dinheiro, papeis: ['admin'] },
    ],
  },
  {
    key: 'config',
    label: 'Configurações',
    icon: IC.config,
    itens: [
      { href: '/painel/documentacao', label: 'Documentação', icon: IC.doc, papeis: ['pcp', 'vendedor', 'financeiro', 'producao', 'logistica'] },
      { href: '/painel/cadastros', label: 'Cadastros', icon: IC.cadastro, papeis: ['pcp'] },
      { href: '/painel/notificacoes', label: 'Notificações', icon: IC.sino, papeis: ['admin'] },
      { href: '/painel/equipe', label: 'Equipe & Permissões', icon: IC.users, papeis: ['admin'] },
      { href: '/painel/equipe/cargos', label: 'Cargos & Acessos', icon: IC.config, papeis: ['admin'] },
      // A parede pública (`/tv/<código>`) já existe e lê a config sozinha; esta
      // é só a tela do dono — quais painéis, ordem, tempo e liga/desliga.
      { href: '/painel/painel-tv', label: 'Painel de TV', icon: IC.grafico, papeis: ['admin'] },
      // Tokens de sistemas externos (telefonia hoje; fiscal depois). Só admin:
      // token de telefonia liga pra qualquer número do mundo, e a conta é da
      // Toledo (Rodrigo, 06/08/2026).
      { href: '/painel/configuracoes/integracoes', label: 'Integrações', icon: IC.config, papeis: ['admin'] },
      // Quem recebe o lead do WhatsApp central (Rodrigo, 14/09/2026). Só admin: o
      // modo LIGADA cria negócio na carteira das vendedoras.
      { href: '/painel/configuracoes/roleta', label: 'Roleta do WhatsApp', icon: IC.users, papeis: ['admin'] },
      { href: '/painel/log', label: 'Log do sistema', icon: IC.cadastro, papeis: ['admin'] },
    ],
  },
]

// ── Catálogo de telas (base do sistema de permissão) ────────────────────────

/** Todas as telas, na ordem do menu. É o catálogo que o domínio valida contra. */
export const TODAS_AS_TELAS: string[] = SETORES.flatMap((s) => s.itens.map((i) => i.href))

/** Tela → rótulo legível ("/painel/crm" → "Comercial › Funil de vendas"). */
export const ROTULO_DA_TELA: Record<string, string> = Object.fromEntries(
  SETORES.flatMap((s) => s.itens.map((i) => [i.href, `${s.label} › ${i.label}`])),
)

/**
 * O que este papel SEMPRE viu — o fallback de quem ainda não tem cargo.
 * `papeis: []` no item significa "todos os papéis".
 */
export function telasPadraoDoPapel(papel: string): string[] {
  if (papel === 'admin') return [...TODAS_AS_TELAS]
  return SETORES.flatMap((s) =>
    s.itens.filter((i) => i.papeis.length === 0 || (i.papeis as string[]).includes(papel)).map((i) => i.href),
  )
}

/**
 * Rota aberta → tela do catálogo que a governa.
 *
 * Casa pelo PREFIXO MAIS LONGO respeitando a fronteira de segmento, pra que
 * `/painel/financeiro/a-pagar/novo` caia em "Contas a pagar" e não no
 * "Cockpit", e pra que `/painel/pedidos-secreto` não case com `/painel/pedidos`.
 *
 * Devolve null pra rota que não pertence a nenhuma tela do menu (ex.: uma
 * futura rota utilitária). Quem chama decide o que fazer — o layout NEGA.
 */
/**
 * Impressos que vivem FORA de `/painel`, e a tela de que cada um depende.
 *
 * 🔴 SEM ISTO ELES ESCAPAM DO GATE DE TELAS (auditoria de 17/08/2026). Estas
 * quatro rotas existem fora do painel porque são folhas de impressão, sem a
 * moldura — e por isso `telaDaRota` não as reconhecia. Revogar `/painel/pedidos`
 * de alguém pelo cargo NÃO o impedia de abrir `/pdf-producao/<id>`. A checagem
 * de dono seguia valendo, então não era vazamento entre carteiras; o que tinha
 * contorno era a concessão por tela, que é como o admin restringe acesso.
 *
 * ⚠️ Cada impresso herda a tela do seu ASSUNTO, nunca a mais permissiva: o PDF
 * de produção é o pedido impresso, então quem perde pedidos perde o impresso
 * junto.
 */
const IMPRESSOS_FORA_DO_PAINEL: Record<string, string> = {
  '/orcamento': '/painel/orcamentos',
  '/pedido-valores': '/painel/pedidos',
  '/pdf-producao': '/painel/pedidos',
  '/romaneio-entrega': '/painel/logistica/romaneios',
}

export function telaDaRota(pathname: string): string | null {
  let melhor: string | null = null
  for (const tela of TODAS_AS_TELAS) {
    const casa = pathname === tela || pathname.startsWith(`${tela}/`)
    if (casa && (melhor === null || tela.length > melhor.length)) melhor = tela
  }
  if (melhor) return melhor
  // Só depois de não achar no painel: um impresso nunca deve sombrear a tela
  // real de mesmo prefixo, se um dia existir uma.
  for (const [prefixo, tela] of Object.entries(IMPRESSOS_FORA_DO_PAINEL)) {
    if (pathname === prefixo || pathname.startsWith(`${prefixo}/`)) return tela
  }
  return null
}
