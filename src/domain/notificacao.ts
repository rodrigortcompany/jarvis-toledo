// Régua de comunicação com o cliente final (notificações por status do pedido).
// Regras PURAS (sem Next/Supabase): catálogo de eventos, variáveis e renderização
// do template. O envio (uazapi) e os gatilhos vivem no lado server.

export type EventoNotif =
  | 'VENDA_FECHADA'
  | 'PRODUCAO'
  | 'CARREGAMENTO'
  | 'ROTA'
  | 'PRE_ENTREGA'
  | 'ENTREGUE'
  | 'POS_ENTREGA_D7'

/** fase 'ATIVO' = já dispara hoje; 'F3' = depende da logística (Fase 3). */
export interface EventoInfo {
  valor: EventoNotif
  rotulo: string
  descricao: string
  fase: 'ATIVO' | 'F3'
  gatilho: string
  offsetDias: number
}

export const EVENTOS: EventoInfo[] = [
  // 🔴 O PRIMEIRO CONTATO DEPOIS DO SIM (Rodrigo, 31/08/2026): "assim que
  // fechar a venda, disparar uma mensagem pro lead... junto com essa mensagem de
  // pedido aprovado, o link de assinatura."
  //
  // ⚠️ O GATILHO É A LIBERAÇÃO DO FINANCEIRO, não o clique em Ganho. Ganho é a
  // vendedora dizendo que fechou; liberação é o dinheiro tendo entrado. Avisar
  // no Ganho mandaria "pedido aprovado" para quem ainda não pagou — e o sistema
  // inteiro já trata a liberação como o momento em que a venda vira real (ver
  // `liberaComORecebimento`).
  {
    valor: 'VENDA_FECHADA',
    rotulo: 'Venda confirmada',
    descricao: 'Confirmação da compra, com os termos para o cliente aceitar. Sai quando o financeiro libera.',
    fase: 'ATIVO',
    gatilho: 'Automático — financeiro libera o pedido',
    offsetDias: 0,
  },
  { valor: 'PRODUCAO', rotulo: 'Entrou em produção', descricao: 'Quando a ordem do pedido entra em produção no PCP.', fase: 'ATIVO', gatilho: 'Automático — OP vai para "Produção"', offsetDias: 0 },
  { valor: 'CARREGAMENTO', rotulo: 'Em carregamento', descricao: 'Pedido sendo carregado no caminhão.', fase: 'F3', gatilho: 'Automático — romaneio (Fase 3)', offsetDias: 0 },
  { valor: 'ROTA', rotulo: 'Saiu para entrega', descricao: 'Caminhão saiu em rota de entrega.', fase: 'F3', gatilho: 'Automático — rota (Fase 3)', offsetDias: 0 },
  { valor: 'PRE_ENTREGA', rotulo: 'Se prepare para receber', descricao: 'Aviso na véspera/no dia da entrega.', fase: 'F3', gatilho: 'Automático — agenda de entrega (Fase 3)', offsetDias: 0 },
  { valor: 'ENTREGUE', rotulo: 'Pedido entregue', descricao: 'Confirmação de entrega.', fase: 'F3', gatilho: 'Automático — baixa de entrega (Fase 3)', offsetDias: 0 },
  { valor: 'POS_ENTREGA_D7', rotulo: 'Pós-entrega (7 dias)', descricao: 'Follow-up de satisfação 7 dias após a entrega.', fase: 'F3', gatilho: 'Agendado — 7 dias após a entrega (Fase 3)', offsetDias: 7 },
]

const EVENTO_MAP = new Map(EVENTOS.map((e) => [e.valor, e]))
export function eventoInfo(e: string): EventoInfo | undefined {
  return EVENTO_MAP.get(e as EventoNotif)
}
export function eventoValido(e: string): e is EventoNotif {
  return EVENTO_MAP.has(e as EventoNotif)
}

/** Variáveis que o admin pode usar no corpo do template. */
export const VARIAVEIS: { chave: string; desc: string }[] = [
  { chave: '{cliente}', desc: 'Nome do cliente' },
  { chave: '{pedido}', desc: 'Número do pedido' },
  { chave: '{previsao_entrega}', desc: 'Previsão de entrega' },
  { chave: '{previsao_producao}', desc: 'Previsão de produção' },
  { chave: '{valor_total}', desc: 'Valor total (R$)' },
  { chave: '{vendedor}', desc: 'Vendedora responsável' },
  { chave: '{telefone}', desc: 'Telefone do cliente' },
  /**
   * O link do contrato para o cliente assinar.
   *
   * ⚠️ RENDERIZA VAZIO enquanto a assinatura eletrônica não estiver ligada, e
   * isso é de propósito: o template com a variável já pode ser escrito hoje, e
   * a mensagem sai sem o link em vez de sair com `{link_assinatura}` cru no
   * meio do texto, que é o que o cliente leria.
   */
  { chave: '{link_assinatura}', desc: 'Link do contrato para assinar (vazio enquanto não configurado)' },
]

export type TipoMidia = 'imagem' | 'documento' | 'video'
export const MIDIA_TIPOS: { valor: TipoMidia; rotulo: string; accept: string }[] = [
  { valor: 'imagem', rotulo: 'Imagem', accept: 'image/*' },
  { valor: 'documento', rotulo: 'PDF / documento', accept: 'application/pdf' },
  { valor: 'video', rotulo: 'Vídeo', accept: 'video/*' },
]

export interface MidiaAnexo {
  tipo: TipoMidia
  url: string
  nome: string
  /**
   * Caminho do arquivo dentro do bucket, guardado pra conseguir APAGAR de
   * verdade depois. Opcional porque os anexos enviados antes desta mudança não
   * têm — nesses, o caminho é deduzido da URL pública (ver caminhoNoBucket).
   */
  path?: string
}

/**
 * Extrai o caminho dentro do bucket a partir da URL pública do Storage
 * (…/object/public/toledo-notif/<caminho>). Devolve null se a URL não for do
 * bucket — assim um valor estranho no banco não vira um delete às cegas.
 */
export function caminhoNoBucket(url: string, bucket: string): string | null {
  const marca = `/object/public/${bucket}/`
  const i = url.indexOf(marca)
  if (i < 0) return null
  const caminho = url.slice(i + marca.length).split('?')[0]
  return caminho ? decodeURIComponent(caminho) : null
}

/**
 * Renderiza o corpo trocando {chave} pelos valores de `dados`. Uma chave presente
 * em `dados` (mesmo vazia) é substituída; chave desconhecida (ex.: erro de digitação)
 * fica literal, pra o admin perceber.
 */
export function renderTemplate(corpo: string, dados: Record<string, string | null | undefined>): string {
  return corpo.replace(/\{(\w+)\}/g, (m, k) => (k in dados ? String(dados[k] ?? '') : m))
}

/** Chaves conhecidas (sem as chaves) — p/ validar/realçar no editor. */
export const CHAVES_CONHECIDAS = VARIAVEIS.map((v) => v.chave.replace(/[{}]/g, ''))

export function validarTemplate(corpo: string): string | null {
  if (!corpo || !corpo.trim()) return 'Escreva a mensagem.'
  if (corpo.length > 4000) return 'Mensagem muito longa (máx. 4000 caracteres).'
  return null
}

/** Só dígitos, com DDI 55 garantido (formato que o uazapi espera no `number`). */
export function normalizarNumeroEnvio(telefone: string | null | undefined): string | null {
  const d = String(telefone ?? '').replace(/\D/g, '')
  if (d.length < 10) return null
  return d.startsWith('55') ? d : `55${d}`
}
