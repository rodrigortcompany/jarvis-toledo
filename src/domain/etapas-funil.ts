/**
 * ETAPAS DO FUNIL — configuráveis, com as travas que impedem estrago.
 *
 * REGRA (Rodrigo, 04/08/2026): "queria adicionar a opção de mudar a ordem das
 * etapas do CRM. E também, se for deletar alguma etapa, dar a opção de mover os
 * leads dessa etapa para OUTRA etapa que está ativa. Pra não dar merda."
 *
 * As duas travas deste módulo são a tradução literal do "pra não dar merda":
 *
 *   1. ETAPA DE SISTEMA NÃO SE APAGA. VENDIDO e PERDIDO não são etapas comuns —
 *      o código decide por elas. VENDIDO dispara a geração do orçamento;
 *      PERDIDO exige motivo da perda e sai do board. Apagar uma delas não
 *      "some com uma coluna": faz o funil parar de fechar venda.
 *
 *   2. ETAPA COM LEAD SÓ SAI COM DESTINO. Desativar uma etapa que tem negócio
 *      dentro, sem dizer para onde eles vão, deixaria cards apontando para uma
 *      coluna que não existe mais — invisíveis no board e vivos no banco. É
 *      exatamente o "dar merda" que ele descreveu.
 */

export interface EtapaConfig {
  chave: string
  rotulo: string
  cor: string
  ordem: number
  ativo: boolean
  /** true = o código depende dela; não pode ser apagada. */
  sistema: boolean
  /** false = terminal, fora das colunas do board. */
  no_board: boolean
}

/** Ativas, na ordem configurada. É o que o board desenha. */
export function etapasAtivas(todas: EtapaConfig[]): EtapaConfig[] {
  return todas.filter((e) => e.ativo).sort((a, b) => a.ordem - b.ordem)
}

/**
 * O FUNIL ABERTO configurado: ativas, na ordem, sem as de sistema (Ganho e
 * Perdido são desfecho, não etapa onde o negócio espera). É o recorte do bloco
 * de funil do dashboard comercial e do painel de funil da parede — os dois
 * lendo daqui para não desenharem funis com etapas diferentes.
 *
 * Genérica porque cada leitura traz as colunas que precisa da tabela.
 */
export function etapasAbertasDoFunil<E extends Pick<EtapaConfig, 'ordem' | 'ativo' | 'sistema'>>(todas: E[]): E[] {
  return todas.filter((e) => e.ativo && !e.sistema).sort((a, b) => a.ordem - b.ordem)
}

/** Colunas do board: ativas, na ordem, menos as terminais. */
export function colunasDoBoard(todas: EtapaConfig[]): EtapaConfig[] {
  return etapasAtivas(todas).filter((e) => e.no_board)
}

export type ResultadoMover = { ok: true; ordens: { chave: string; ordem: number }[] } | { ok: false; erro: string }

/**
 * Move uma etapa uma posição para cima/baixo e devolve a NOVA ordem de todas —
 * renumerada de 10 em 10.
 *
 * Renumerar tudo (em vez de trocar dois números) é de propósito: ordens
 * duplicadas ou com buracos vindas de edições concorrentes se resolvem sozinhas
 * a cada movimento, em vez de irem se acumulando até duas colunas empatarem e o
 * board decidir a ordem no desempate do banco.
 */
export function moverEtapa(todas: EtapaConfig[], chave: string, direcao: 'cima' | 'baixo'): ResultadoMover {
  const lista = [...todas].sort((a, b) => a.ordem - b.ordem)
  const i = lista.findIndex((e) => e.chave === chave)
  if (i === -1) return { ok: false, erro: 'Etapa não encontrada.' }

  const j = direcao === 'cima' ? i - 1 : i + 1
  if (j < 0 || j >= lista.length) return { ok: false, erro: 'A etapa já está no limite.' }

  ;[lista[i], lista[j]] = [lista[j], lista[i]]
  return { ok: true, ordens: lista.map((e, idx) => ({ chave: e.chave, ordem: (idx + 1) * 10 })) }
}

export type ResultadoDesativar =
  | { ok: true; precisaMover: boolean }
  | { ok: false; erro: string }

/**
 * Pode desativar esta etapa? `destino` é obrigatório quando ela tem negócio
 * dentro.
 *
 * @param leadsNaEtapa quantos negócios estão nela agora
 * @param destino chave para onde mover os leads (null = não escolhido)
 */
export function podeDesativar(
  todas: EtapaConfig[],
  chave: string,
  leadsNaEtapa: number,
  destino: string | null,
): ResultadoDesativar {
  const etapa = todas.find((e) => e.chave === chave)
  if (!etapa) return { ok: false, erro: 'Etapa não encontrada.' }
  if (etapa.sistema) {
    return {
      ok: false,
      erro: `"${etapa.rotulo}" é etapa de sistema: o funil usa ela para fechar venda e registrar perda. Não dá para desativar.`,
    }
  }
  if (!etapa.ativo) return { ok: false, erro: 'Esta etapa já está desativada.' }

  const restantes = etapasAtivas(todas).filter((e) => e.chave !== chave)
  if (restantes.length === 0) return { ok: false, erro: 'Precisa sobrar ao menos uma etapa ativa.' }

  if (leadsNaEtapa > 0) {
    if (!destino) {
      return {
        ok: false,
        erro: `"${etapa.rotulo}" tem ${leadsNaEtapa} negócio(s). Escolha para qual etapa eles vão antes de desativar.`,
      }
    }
    if (destino === chave) return { ok: false, erro: 'O destino não pode ser a própria etapa.' }
    const alvo = restantes.find((e) => e.chave === destino)
    if (!alvo) return { ok: false, erro: 'A etapa de destino precisa estar ativa.' }
  }

  return { ok: true, precisaMover: leadsNaEtapa > 0 }
}

/** Chave a partir do rótulo digitado: "Em negociação" → "EM_NEGOCIACAO". */
export function chaveDoRotulo(rotulo: string): string {
  return String(rotulo ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}

/** Valida a criação de uma etapa nova. */
export function validarNovaEtapa(todas: EtapaConfig[], rotulo: string): { ok: true; chave: string } | { ok: false; erro: string } {
  const limpo = String(rotulo ?? '').trim()
  if (limpo.length < 2) return { ok: false, erro: 'Dê um nome à etapa.' }
  const chave = chaveDoRotulo(limpo)
  if (!chave) return { ok: false, erro: 'Nome inválido — use letras ou números.' }
  if (todas.some((e) => e.chave === chave)) return { ok: false, erro: `Já existe uma etapa "${limpo}".` }
  return { ok: true, chave }
}
