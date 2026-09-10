import { describe, it, expect } from 'vitest'
import {
  COLUNAS_FUNIL,
  SINAL_ROTULO,
  agruparFunil,
  contarTarefasAbertas,
  dataDoSinal,
  dataUltimaAtualizacao,
  diasParado,
  estiloLiberacao,
  estiloSelo,
  filtrarPorLiberacao,
  normalizarTelefone,
  etapaAoOrcar,
  podeMoverEtapa,
  rotuloEtapa,
  rotuloMotivo,
  seloDocumento,
  sinalDoCard,
  situacaoLiberacao,
  statusTarefa,
  temperatura,
  funilAcumulado,
  textoDiasParado,
  type CardNegocio,
} from './crm'

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Lê um arquivo do app a partir de src/ — para travar regras que vivem fora do domínio. */
function readFileSyncCrm(rel: string): string {
  return readFileSync(join(__dirname, '..', rel), 'utf8')
}

describe('funil — transições', () => {
  it('ir para VENDIDO exige confirmação (duplo check)', () => {
    const r = podeMoverEtapa('NEGOCIACAO', 'VENDIDO', false)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.exigeConfirmacao).toBe(true)
  })

  it('ir para PERDIDO exige motivo', () => {
    const r = podeMoverEtapa('BRIEFING', 'PERDIDO', false)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.exigeMotivo).toBe(true)
  })

  it('venda que já virou pedido não volta o funil', () => {
    expect(podeMoverEtapa('VENDIDO', 'NEGOCIACAO', true).ok).toBe(false)
  })

  /**
   * 🔴 ORÇAMENTO NÃO É PEDIDO — E A TRAVA CONFUNDIA OS DOIS.
   *
   * Bug relatado pelo Rodrigo em 11/08/2026: "a gente não consegue mudar ele da
   * etapa novo lead, e ele tá constando que é um novo pedido".
   *
   * Orçamento e pedido são a MESMA tabela: orçamento é o registro sem
   * `liberado_em`. Anexar um produto com medida já cria o documento e grava
   * `negocio.pedido_id` — e a trava lia só a EXISTÊNCIA do documento. Resultado:
   * a vendedora anexava produto e o negócio congelava em "Novo lead", com a
   * mensagem "Venda já virou pedido" numa venda que nem foi ganha.
   *
   * No banco, cinco negócios ficaram presos assim — um deles de R$ 5,76 milhões.
   *
   * Quem trava o funil é a LIBERAÇÃO do financeiro, não a existência do papel.
   */
  it('orçamento (documento não liberado) NÃO trava o funil', () => {
    expect(podeMoverEtapa('LEAD', 'ORCAMENTO', false).ok).toBe(true)
    expect(podeMoverEtapa('ORCAMENTO', 'NEGOCIACAO', false).ok).toBe(true)
    // Recuar também: enquanto é orçamento, a venda ainda está sendo trabalhada.
    expect(podeMoverEtapa('NEGOCIACAO', 'BRIEFING', false).ok).toBe(true)
  })

  it('pedido LIBERADO trava — aí a venda já foi para a produção', () => {
    const r = podeMoverEtapa('VENDIDO', 'NEGOCIACAO', true)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('liberado')
  })

  it('avanço/recuo livre entre etapas ativas', () => {
    expect(podeMoverEtapa('LEAD', 'PROSPECTANDO', false).ok).toBe(true)
    expect(podeMoverEtapa('NEGOCIACAO', 'LEAD', false).ok).toBe(true)
  })

  it('mesma etapa não move', () => {
    expect(podeMoverEtapa('LEAD', 'LEAD', false).ok).toBe(false)
  })
})

describe('idade / esfriamento', () => {
  it('dias parado desde a última atividade', () => {
    expect(diasParado('2026-07-15T10:00:00Z', '2026-07-20')).toBe(5)
  })
  it('>5 dias parado = FRIO; >2 = MORNO; recente = NOVO', () => {
    expect(temperatura('2026-07-10T00:00:00Z', '2026-07-20', 'LEAD')).toBe('FRIO')
    expect(temperatura('2026-07-17T00:00:00Z', '2026-07-20', 'LEAD')).toBe('MORNO')
    expect(temperatura('2026-07-19T00:00:00Z', '2026-07-20', 'LEAD')).toBe('NOVO')
  })
  it('vendido/perdido não esfria', () => {
    expect(temperatura('2026-06-01T00:00:00Z', '2026-07-20', 'VENDIDO')).toBeNull()
    expect(temperatura('2026-06-01T00:00:00Z', '2026-07-20', 'PERDIDO')).toBeNull()
  })
})

describe('dedupe de carteira (telefone)', () => {
  it('normaliza para dígitos e tira DDI 55', () => {
    expect(normalizarTelefone('(34) 99911-0001')).toBe('34999110001')
    expect(normalizarTelefone('55 34 99911-0001')).toBe('34999110001')
  })
  it('vazio vira string vazia', () => {
    expect(normalizarTelefone(null)).toBe('')
  })
})

describe('tarefas — fila do dia', () => {
  it('classifica hoje / atrasada / futura', () => {
    expect(statusTarefa('2026-07-20', '2026-07-20')).toBe('HOJE')
    expect(statusTarefa('2026-07-18', '2026-07-20')).toBe('ATRASADA')
    expect(statusTarefa('2026-07-25', '2026-07-20')).toBe('FUTURA')
    expect(statusTarefa(null, '2026-07-20')).toBeNull()
  })
  it('conta abertas de hoje + atrasadas, ignora concluídas', () => {
    const r = contarTarefasAbertas(
      [
        { data_tarefa: '2026-07-20', concluida: false },
        { data_tarefa: '2026-07-18', concluida: false },
        { data_tarefa: '2026-07-18', concluida: true },
        { data_tarefa: '2026-07-25', concluida: false },
        { data_tarefa: null, concluida: false },
      ],
      '2026-07-20',
    )
    expect(r).toEqual({ hoje: 1, atrasadas: 1 })
  })
})

describe('agrupamento do funil', () => {
  const cards: CardNegocio[] = [
    { id: 'a', etapa: 'LEAD', cliente: 'A', telefone: null, cidade: null, vendedor: 'Maria', origem: null, valorEstimado: 1000, atualizadoISO: '2026-07-19T00:00:00Z', temPedido: false, tabela: 'COM_NF' },
    { id: 'b', etapa: 'LEAD', cliente: 'B', telefone: null, cidade: null, vendedor: 'Maria', origem: null, valorEstimado: 500, atualizadoISO: '2026-07-10T00:00:00Z', temPedido: false, tabela: 'COM_NF' },
    { id: 'c', etapa: 'VENDIDO', cliente: 'C', telefone: null, cidade: null, vendedor: 'Ana', origem: null, valorEstimado: 3000, atualizadoISO: '2026-07-20T00:00:00Z', temPedido: true, tabela: 'COM_NF' },
  ]
  it('agrupa por etapa com totais e ordena mais parado no topo', () => {
    const colunas = agruparFunil(cards, '2026-07-20')
    expect(colunas.length).toBe(COLUNAS_FUNIL.length)
    const lead = colunas.find((c) => c.etapa === 'LEAD')!
    expect(lead.n).toBe(2)
    expect(lead.valor).toBe(1500)
    expect(lead.cards[0].id).toBe('b') // mais parado primeiro
    const vendido = colunas.find((c) => c.etapa === 'VENDIDO')!
    expect(vendido.valor).toBe(3000)
  })
})

describe('rótulos', () => {
  it('etapa e motivo', () => {
    expect(rotuloEtapa('NEGOCIACAO')).toBe('Negociação')
    expect(rotuloMotivo('CONCORRENTE')).toBe('Foi pro concorrente')
    expect(rotuloMotivo(null)).toBe('—')
  })
})

// ─── Liberação financeira (mapa mental 1.2) ────────────────────────────────

describe('situacaoLiberacao', () => {
  it('card fora de VENDIDO não tem liberação para mostrar', () => {
    expect(situacaoLiberacao({ etapa: 'LEAD', temPedido: false, liberadoEm: null })).toBe('N_A')
    expect(situacaoLiberacao({ etapa: 'NEGOCIACAO', temPedido: false, liberadoEm: null })).toBe('N_A')
  })

  it('VENDIDO sem pedido ainda não entrou na fila do financeiro', () => {
    expect(situacaoLiberacao({ etapa: 'VENDIDO', temPedido: false, liberadoEm: null })).toBe('N_A')
  })

  it('VENDIDO com pedido e sem liberação = AGUARDANDO (card amarelo)', () => {
    expect(situacaoLiberacao({ etapa: 'VENDIDO', temPedido: true, liberadoEm: null })).toBe('AGUARDANDO')
  })

  it('VENDIDO com pedido liberado = LIBERADO (card verde)', () => {
    expect(situacaoLiberacao({ etapa: 'VENDIDO', temPedido: true, liberadoEm: '2026-07-27T10:00:00Z' })).toBe('LIBERADO')
  })
})

describe('estiloLiberacao — cores literais do mapa', () => {
  it('antes da liberação a tag diz ORÇAMENTO, em amarelo', () => {
    const r = estiloLiberacao('AGUARDANDO')
    expect(r?.v).toBe('amarelo')
    expect(r?.tag.toLowerCase()).toContain('orçamento')
  })

  it('depois da liberação a tag diz PEDIDO, em verde — a regra do Rodrigo', () => {
    const r = estiloLiberacao('LIBERADO')
    expect(r?.v).toBe('verde')
    expect(r?.tag).toBe('Pedido')
    expect(r?.tag.toLowerCase()).not.toContain('orçamento')
  })

  it('N_A não pinta nada', () => {
    expect(estiloLiberacao('N_A')).toBeNull()
  })
})

describe('filtrarPorLiberacao', () => {
  const cards = [
    { id: 'a', liberacao: 'AGUARDANDO' as const },
    { id: 'b', liberacao: 'LIBERADO' as const },
    { id: 'c', liberacao: 'N_A' as const },
    { id: 'd' },
  ]

  it('sem filtro devolve tudo', () => {
    expect(filtrarPorLiberacao(cards, null)).toHaveLength(4)
    expect(filtrarPorLiberacao(cards, 'TODOS')).toHaveLength(4)
  })

  it('filtra os que o vendedor quer cobrar do financeiro', () => {
    expect(filtrarPorLiberacao(cards, 'AGUARDANDO').map((c) => c.id)).toEqual(['a'])
  })

  it('filtra os liberados', () => {
    expect(filtrarPorLiberacao(cards, 'LIBERADO').map((c) => c.id)).toEqual(['b'])
  })

  it('card sem campo conta como N_A e some nos dois filtros', () => {
    expect(filtrarPorLiberacao(cards, 'AGUARDANDO').some((c) => c.id === 'd')).toBe(false)
    expect(filtrarPorLiberacao(cards, 'LIBERADO').some((c) => c.id === 'd')).toBe(false)
  })
})

describe('selo do documento no card do funil', () => {
  // PEDIDO (Rodrigo, 05/08/2026): "quando for feito orçamento quero o número do
  // orçamento, igual tá o pedido (no card do lead)."
  it('lead sem documento não mostra selo', () => {
    expect(seloDocumento({ etapa: 'LEAD', numero: null, liberadoEm: null })).toBe('NENHUM')
    expect(seloDocumento({ etapa: 'ORCAMENTO', numero: '', liberadoEm: null })).toBe('NENHUM')
    expect(estiloSelo('NENHUM')).toBeNull()
  })

  it('EM ORÇAMENTO com documento mostra ORÇAMENTO — o caso do print', () => {
    // Antes isso caía em 'N_A' porque a regra só olhava a etapa VENDIDO: o card
    // tinha número e não mostrava nada.
    expect(seloDocumento({ etapa: 'ORCAMENTO', numero: 10002, liberadoEm: null })).toBe('ORCAMENTO')
    expect(estiloSelo('ORCAMENTO')).toMatchObject({ v: 'azul', pulsa: false })
  })

  it('o selo vale em QUALQUER etapa, não só nas do fim', () => {
    for (const etapa of ['LEAD', 'PROSPECTANDO', 'ORCAMENTO', 'NEGOCIACAO'] as const) {
      expect(seloDocumento({ etapa, numero: 10002, liberadoEm: null })).toBe('ORCAMENTO')
    }
  })

  it('VENDIDO sem liberar continua sendo o alerta amarelo pulsante', () => {
    expect(seloDocumento({ etapa: 'VENDIDO', numero: 10001, liberadoEm: null })).toBe('AGUARDANDO_LIBERACAO')
    expect(estiloSelo('AGUARDANDO_LIBERACAO')).toMatchObject({ pulsa: true })
  })

  it('liberado é PEDIDO em qualquer etapa', () => {
    expect(seloDocumento({ etapa: 'VENDIDO', numero: 10001, liberadoEm: '2026-08-04T10:00:00Z' })).toBe('PEDIDO')
    expect(estiloSelo('PEDIDO')).toMatchObject({ v: 'verde', pulsa: false })
  })

  it('só o card parado no financeiro pulsa — o funil inteiro amarelo mataria o alerta', () => {
    const pulsantes = (['LEAD', 'PROSPECTANDO', 'ORCAMENTO', 'NEGOCIACAO', 'VENDIDO'] as const)
      .map((etapa) => estiloSelo(seloDocumento({ etapa, numero: 1, liberadoEm: null }))?.pulsa)
      .filter(Boolean)
    expect(pulsantes).toHaveLength(1)
  })
})

describe('data da última atualização no card', () => {
  // PEDIDO (Rodrigo, 05/08/2026): "data da última atualização do lead, seja
  // mexido em tarefa, ou mexido de etapa".
  it('formata curto, com ano de 2 dígitos', () => {
    expect(dataUltimaAtualizacao('2026-08-05T14:00:00-03:00')).toBe('05/08/26')
  })

  it('usa o fuso da fábrica — 22h em SP não vira o dia seguinte', () => {
    // Em UTC isso já é 06/08; no horário de São Paulo ainda é dia 5.
    expect(dataUltimaAtualizacao('2026-08-06T01:30:00Z')).toBe('05/08/26')
  })

  it('sem data não inventa nada', () => {
    expect(dataUltimaAtualizacao(null)).toBeNull()
    expect(dataUltimaAtualizacao('')).toBeNull()
    expect(dataUltimaAtualizacao('  ')).toBeNull()
  })

  it('data inválida não quebra o card', () => {
    expect(dataUltimaAtualizacao('banana')).toBeNull()
  })

  it('responde outra pergunta que o "há N dias" — os dois convivem', () => {
    // O relativo diz se está esquecido; a data diz QUANDO foi.
    expect(textoDiasParado(3)).toBe('há 3 dias')
    expect(dataUltimaAtualizacao('2026-08-02T10:00:00-03:00')).toBe('02/08/26')
  })
})

describe('toda ação do CRM toca a data — senão o card mente', () => {
  it('concluir tarefa toca o negócio', () => {
    // Era a ÚNICA ação que não tocava: a vendedora ligava, marcava a tarefa
    // como feita, e o card seguia esfriando como se ninguém tivesse encostado.
    const src = readFileSyncCrm('app/painel/crm/actions.ts')
    const bloco = src.slice(src.indexOf('export async function alternarTarefa'), src.indexOf('export async function adicionarProdutoNegocio'))
    expect(bloco).toContain('await tocar(')
  })

  it('mover etapa grava atualizado_em', () => {
    const src = readFileSyncCrm('app/painel/crm/actions.ts')
    const bloco = src.slice(src.indexOf('export async function moverEtapa'), src.indexOf('export async function adicionarAtividade'))
    expect(bloco).toContain('atualizado_em')
  })
})

describe('sinal de follow-up no card (Rodrigo, 07/08/2026 — print do Pipedrive)', () => {
  const HOJE = '2026-08-07'
  const t = (data: string | null, concluida = false) => ({ data_tarefa: data, concluida })

  it('🔴 ATRASADA vence HOJE — a dívida não pode se esconder atrás do dia', () => {
    expect(sinalDoCard([t('2026-08-05'), t(HOJE)], HOJE)).toBe('ATRASADA')
  })

  it('tarefa de hoje', () => {
    expect(sinalDoCard([t(HOJE)], HOJE)).toBe('HOJE')
  })

  it('só tarefa futura', () => {
    expect(sinalDoCard([t('2026-08-20')], HOJE)).toBe('FUTURA')
  })

  it('🔴 sem tarefa NÃO é "tudo certo" — é o pior estado, e ganha atenção', () => {
    // Lead sem próximo passo é lead esquecido. Card mudo passa despercebido.
    expect(sinalDoCard([], HOJE)).toBe('SEM_ATIVIDADE')
    expect(sinalDoCard([t(null)], HOJE)).toBe('SEM_ATIVIDADE')
  })

  it('tarefa CONCLUÍDA não conta — senão lead trabalhado ontem parece pendente', () => {
    expect(sinalDoCard([t('2026-08-05', true)], HOJE)).toBe('SEM_ATIVIDADE')
    expect(sinalDoCard([t('2026-08-05', true), t('2026-08-20')], HOJE)).toBe('FUTURA')
  })

  it('data inválida é ignorada em vez de virar atraso falso', () => {
    expect(sinalDoCard([t('banana')], HOJE)).toBe('SEM_ATIVIDADE')
  })

  it('a data mostrada é a MAIS ANTIGA em atraso — a que espera há mais tempo', () => {
    expect(dataDoSinal([t('2026-08-06'), t('2026-08-01')], HOJE)).toBe('2026-08-01')
    expect(dataDoSinal([t('2026-08-20'), t('2026-08-25')], HOJE)).toBe('2026-08-20')
    expect(dataDoSinal([], HOJE)).toBeNull()
  })

  it('cada sinal tem o texto do print', () => {
    expect(SINAL_ROTULO.ATRASADA).toBe('Ver atividade atrasada')
    expect(SINAL_ROTULO.HOJE).toBe('Ver atividade agendada para hoje')
    expect(SINAL_ROTULO.FUTURA).toBe('Ver próxima atividade')
    expect(SINAL_ROTULO.SEM_ATIVIDADE).toBe('Agendar uma atividade')
  })
})

describe('anexar produto com valor leva o lead para "Em orçamento"', () => {
  /**
   * 🔴 Regra do Rodrigo (11/08/2026): "assim que é colocado algum valor atrelado
   * a esse lead, algum produto, deveria pular para a etapa Em orçamento, gerar o
   * número de orçamento — não é pedido".
   *
   * Até então a sincronização criava o documento numerado e NÃO tocava na etapa:
   * o negócio ficava em "Novo lead" com orçamento de milhões anexado, e o funil
   * mentia sobre onde a venda estava.
   */
  it('lead com orçamento vira "Em orçamento"', () => {
    expect(etapaAoOrcar('LEAD')).toBe('ORCAMENTO')
  })

  it('quem ainda estava conversando também avança', () => {
    expect(etapaAoOrcar('BRIEFING')).toBe('ORCAMENTO')
    expect(etapaAoOrcar('PROSPECTANDO')).toBe('ORCAMENTO')
  })

  /**
   * ⚠️ NUNCA PUXA PARA TRÁS. Quem já está negociando, ganhou ou perdeu não volta
   * para "Em orçamento" só porque a vendedora corrigiu um item do orçamento —
   * editar preço de uma venda em negociação a devolveria à etapa anterior, e o
   * histórico de avanço do funil registraria um recuo que não aconteceu.
   */
  it('não puxa para trás quem já passou de orçamento', () => {
    expect(etapaAoOrcar('NEGOCIACAO')).toBeNull()
    expect(etapaAoOrcar('VENDIDO')).toBeNull()
    expect(etapaAoOrcar('PERDIDO')).toBeNull()
  })

  it('quem já está em orçamento fica onde está', () => {
    expect(etapaAoOrcar('ORCAMENTO')).toBeNull()
  })
})

/**
 * 🔴 FUNIL É ACUMULADO, NÃO FOTO.
 *
 * Rodrigo, 14/08/2026, pedindo o bloco na tela do funil de vendas.
 *
 * O erro clássico: contar quem está PARADO em cada coluna e dividir um pelo
 * outro. O negócio SAI de "Em orçamento" quando avança, então a foto dá coisas
 * como 467% de conversão — e funil que sobe não é funil.
 *
 * No acumulado, quem está em Negociação também passou por Orçamento. A curva só
 * desce, que é a única forma de a porcentagem significar alguma coisa.
 *
 * PERDIDO fica FORA da cadeia: é desfecho terminal, não etapa por onde se passa.
 * Dentro dela, derrubaria a conversão por gente que nem chegou a avançar.
 */
describe('funil acumulado do CRM', () => {
  const negs = [
    { etapa: 'LEAD', valor: 1000 },
    { etapa: 'LEAD', valor: 1000 },
    { etapa: 'PROSPECTANDO', valor: 2000 },
    { etapa: 'ORCAMENTO', valor: 5000 },
    { etapa: 'NEGOCIACAO', valor: 3000 },
    { etapa: 'VENDIDO', valor: 4000 },
    { etapa: 'PERDIDO', valor: 9999 },
  ]

  it('quem está adiante conta nas etapas anteriores', () => {
    const f = funilAcumulado(negs)
    const q = (e: string) => f.find((l) => l.etapa === e)?.chegaram
    // 6 negócios na cadeia (o perdido fica fora): todos passaram por LEAD.
    expect(q('LEAD')).toBe(6)
    expect(q('PROSPECTANDO')).toBe(4)
    expect(q('BRIEFING')).toBe(3)
    expect(q('ORCAMENTO')).toBe(3)
    expect(q('NEGOCIACAO')).toBe(2)
    expect(q('VENDIDO')).toBe(1)
  })

  it('a curva NUNCA sobe', () => {
    const f = funilAcumulado(negs)
    for (let i = 1; i < f.length; i++) {
      expect(f[i].chegaram, `${f[i].etapa} tem mais que ${f[i - 1].etapa}`).toBeLessThanOrEqual(f[i - 1].chegaram)
    }
  })

  it('o perdido fica fora da cadeia, e o valor dele não vaza', () => {
    const f = funilAcumulado(negs)
    expect(f.some((l) => l.etapa === 'PERDIDO')).toBe(false)
    expect(f[0].valor).toBe(1000 + 1000 + 2000 + 5000 + 3000 + 4000)
  })

  it('conversão é sobre a etapa anterior', () => {
    const f = funilAcumulado(negs)
    // PROSPECTANDO: 4 de 6 = 66,7%
    expect(Math.round(f[1].conversaoPct! * 10) / 10).toBe(66.7)
    // A primeira não tem anterior: null, não 0% — 0% diria "todo mundo caiu".
    expect(f[0].conversaoPct).toBeNull()
  })

  it('sem ninguém antes, não divide por zero', () => {
    const f = funilAcumulado([{ etapa: 'VENDIDO', valor: 100 }])
    expect(f.every((l) => l.conversaoPct === null || Number.isFinite(l.conversaoPct))).toBe(true)
    expect(f[0].conversaoPct).toBeNull()
  })

  it('funil vazio não quebra a tela', () => {
    const f = funilAcumulado([])
    expect(f).toHaveLength(7)
    expect(f.every((l) => l.chegaram === 0 && l.valor === 0)).toBe(true)
  })

  it('valor em string do Postgres não vira concatenação', () => {
    // `numeric` chega como string: '1000' + '2000' daria '10002000'.
    const f = funilAcumulado([{ etapa: 'VENDIDO', valor: '1000' }, { etapa: 'LEAD', valor: '2000' }])
    expect(f[0].valor).toBe(3000)
  })
})

/**
 * 🔴 O GRÁFICO E O KANBAN CONTAM O MESMO.
 *
 * O funil de conversão fica LOGO ACIMA das colunas. Se ele usasse outro recorte
 * — o `perdidosMes` do KPI, por exemplo, que conta o mês inteiro e ignora busca,
 * origem e valor mínimo — a tela mostraria dois números para a mesma pergunta, e
 * nenhum dos dois pareceria errado. É o defeito que já custou caro aqui.
 */
describe('o funil de conversão usa o conjunto do board', () => {
  const fonte = () => readFileSync(join(__dirname, '..', 'app/painel/crm/page.tsx'), 'utf8')

  it('gráfico e colunas partem da MESMA lista filtrada', () => {
    const src = fonte()
    expect(src).toContain('const cardsNoBoard = filtrarPorLiberacao(cardsFiltrados, filtroLiberacao)')
    expect(src).toContain('funilAcumulado(\n    cardsNoBoard.map(')
    // E o board recebe a mesma variável, não uma segunda chamada do filtro.
    expect(src).toContain('agruparFunil(\n    cardsNoBoard,')
  })

  it('os perdidos do rodapé NÃO vêm do contador do mês', () => {
    // `perdidosMes` é do mês e sem filtros; o rodapé do funil precisa do mesmo
    // recorte do resto da tela.
    const src = fonte()
    const i = src.indexOf('valorPerdidoFunil')
    const bloco = src.slice(src.indexOf('perdidosFunil'), i + 200)
    expect(bloco).not.toContain('perdidosMes')
    expect(bloco).toContain('casaBusca(')
  })
})
