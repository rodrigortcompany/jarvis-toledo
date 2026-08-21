// A4 — IA de carga (regra PURA). Sugere o veículo para uma carga e agrupa por
// destino. O ENCADEAMENTO (OP finalizada → carga automática) vive no server;
// aqui é a decisão de qual caminhão e como agrupar.

export interface VeiculoCapacidade {
  id: string
  identificacao: string
  capacidadeKg: number | null
}

export interface SugestaoVeiculo {
  veiculo: VeiculoCapacidade
  /** o peso da carga cabe na capacidade deste veículo? */
  cabe: boolean
}

/**
 * Sugere o veículo: o de MENOR capacidade que ainda comporta o peso (aproveita
 * melhor a frota); se nenhum comporta, o de MAIOR capacidade (a carga vai precisar
 * dividir). null se não há veículo cadastrado.
 */
export function sugerirVeiculo(pesoTotalKg: number, veiculos: VeiculoCapacidade[]): SugestaoVeiculo | null {
  if (veiculos.length === 0) return null
  const comCap = veiculos.filter((v): v is VeiculoCapacidade & { capacidadeKg: number } => v.capacidadeKg != null && v.capacidadeKg > 0)
  if (comCap.length === 0) return { veiculo: veiculos[0], cabe: false }

  const cabem = comCap.filter((v) => v.capacidadeKg >= pesoTotalKg).sort((a, b) => a.capacidadeKg - b.capacidadeKg)
  if (cabem.length > 0) return { veiculo: cabem[0], cabe: true }

  const maior = [...comCap].sort((a, b) => b.capacidadeKg - a.capacidadeKg)[0]
  return { veiculo: maior, cabe: false }
}

/** Chave de agrupamento de carga por cidade (normaliza; 'SEM CIDADE' quando vazia). */
export function chaveCidade(cidade: string | null | undefined): string {
  const c = String(cidade ?? '').trim().toUpperCase()
  return c || 'SEM CIDADE'
}

/**
 * O PEDIDO ESTÁ PRONTO PARA CARGA?
 *
 * Pronto = TODAS as ordens de produção ativas do pedido finalizaram (e existe ao
 * menos uma). OP CANCELADA não conta: um item cancelado não pode prender o
 * pedido inteiro fora da carga para sempre.
 *
 * ⚠️ Existe porque a regra estava escrita duas vezes e DIFERENTE. A carga
 * automática exigia todas as OPs; a lista "pedidos prontos para carga" da tela
 * de montar romaneio exigia UMA. Um pedido de telha + forro gera duas OPs: bastava
 * a do trapézio finalizar para o pedido aparecer disponível com o PESO E O M²
 * DO PEDIDO INTEIRO. O caminhão saía com metade, o cliente recebia "pedido
 * entregue", e quando a segunda OP finalizasse o automático montava OUTRA carga
 * com o mesmo pedido — o "dois fretes, dois tudo" que o Kaique descreveu.
 *
 * Regra de carga mora aqui, uma vez só.
 */
export function pedidoProntoParaCarga(statusDasOps: string[]): boolean {
  const ativas = statusDasOps.filter((s) => s !== 'CANCELADO')
  return ativas.length > 0 && ativas.every((s) => s === 'FINALIZADO')
}

/**
 * O cliente vem buscar na fábrica?
 *
 * 🔴 SÃO DOIS CAMPOS, e eles nascem DESSINCRONIZADOS. `cliente_retira` é o que a
 * VENDA marca no pedido; `retirada_cliente` é o que o PCP marca ao programar a
 * produção. Criar o pedido com um não preenche o outro, e nenhuma tela deriva um
 * do outro.
 *
 * ⚠️ FAIL-SAFE POR ASSIMETRIA DO ERRO: se QUALQUER um dos dois diz retirada, não
 * se manda caminhão. Não mandar caminhão para quem queria entrega aparece na
 * hora — o cliente liga cobrando. Mandar caminhão para quem ia buscar prende o
 * pedido num romaneio que nunca fecha, em silêncio. Foi o que acontecia até
 * 11/08/2026: o pedido de retirada não grava endereço, caía no balde
 * `[AUTO:SEM CIDADE]` e ficava MONTANDO para sempre, porque a régua do romaneio
 * não tem atalho para quem não sai de caminhão.
 */
export function ehRetirada(pedido: { cliente_retira?: boolean | null; retirada_cliente?: boolean | null }): boolean {
  return pedido.cliente_retira === true || pedido.retirada_cliente === true
}

// ── O PORTÃO DA CARGA, do lado da ESCRITA ──────────────────────────────────
//
// 🔴 AUDITORIA 21/08/2026. `pedidoProntoParaCarga` estava certa, testada, e as
// duas LEITURAS a usavam — mas `criarRomaneio` e `adicionarPedidoRomaneio`, que
// são quem de fato escreve em `toledo_romaneio_pedidos`, não a chamavam. A
// única checagem delas era "esse pedido já está em outra carga?".
//
// Na prática ninguém furava, porque a tela só oferece o que a leitura já
// filtrou. Mas o portão estava no MENU, não na PORTA: qualquer botão novo,
// import ou integração montaria carga pela metade em silêncio — e "meio pedido
// no caminhão com o peso do pedido inteiro" é exatamente o dois-fretes que a
// regra existe para impedir.
//
// Agora a decisão é uma função pura, e a escrita passa por ela.

export type MotivoRecusaCarga = 'SEM_OP' | 'PRODUCAO_EM_ANDAMENTO' | 'E_RETIRADA'

export const TEXTO_RECUSA_CARGA: Record<MotivoRecusaCarga, string> = {
  SEM_OP: 'ainda não foi para produção',
  PRODUCAO_EM_ANDAMENTO: 'a produção ainda não terminou todas as partes',
  E_RETIRADA: 'é retirada na fábrica — não vai de caminhão',
}

/**
 * Por que este pedido NÃO pode entrar numa carga. `null` = pode.
 *
 * Mesmos dois critérios das leituras (`listarPedidosProntos`), na mesma ordem
 * de precedência: retirada primeiro, porque um pedido de retirada com produção
 * terminada continua não podendo subir em caminhão.
 */
export function motivoDeRecusaNaCarga(
  pedido: { cliente_retira?: boolean | null; retirada_cliente?: boolean | null },
  statusDasOps: string[],
): MotivoRecusaCarga | null {
  if (ehRetirada(pedido)) return 'E_RETIRADA'
  if (statusDasOps.filter((s) => s !== 'CANCELADO').length === 0) return 'SEM_OP'
  if (!pedidoProntoParaCarga(statusDasOps)) return 'PRODUCAO_EM_ANDAMENTO'
  return null
}
