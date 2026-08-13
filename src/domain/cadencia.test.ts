import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  somarDias,
  tarefaPosEntrega,
  gerarTarefasCadencia,
  escolherCadencia,
  primeiroDaEtapa,
  proximoDaEtapa,
  tarefaDoPasso,
  validarPassos,
  reindexar,
  canalValido,
  type PassoCadencia,
} from './cadencia'

describe('somarDias (UTC, imune a DST)', () => {
  it('soma dias simples', () => {
    expect(somarDias('2026-07-20', 0)).toBe('2026-07-20')
    expect(somarDias('2026-07-20', 1)).toBe('2026-07-21')
    expect(somarDias('2026-07-20', 7)).toBe('2026-07-27')
  })
  it('atravessa fim de mês e ano', () => {
    expect(somarDias('2026-07-30', 3)).toBe('2026-08-02')
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
  })
  it('atravessa a virada de horário de verão sem drift', () => {
    // No BR o HV foi extinto, mas o cálculo em UTC tem de ser estável de qualquer forma.
    expect(somarDias('2026-02-14', 1)).toBe('2026-02-15')
    expect(somarDias('2026-10-17', 1)).toBe('2026-10-18')
  })
  it('aceita ISO com hora', () => {
    expect(somarDias('2026-07-20T13:45:00Z', 2)).toBe('2026-07-22')
  })
})

describe('gerarTarefasCadencia', () => {
  const passos: PassoCadencia[] = [
    { ordem: 2, offset_dias: 1, canal: 'WHATSAPP', titulo: 'Mandar zap' },
    { ordem: 1, offset_dias: 0, canal: 'LIGACAO', titulo: 'Ligar' },
    { ordem: 3, offset_dias: 3, canal: 'ORCAMENTO', titulo: 'Enviar orçamento' },
  ]

  it('ordena por ordem e calcula data_tarefa = entrada + offset', () => {
    const t = gerarTarefasCadencia(passos, '2026-07-20')
    expect(t.map((x) => x.data_tarefa)).toEqual(['2026-07-20', '2026-07-21', '2026-07-23'])
    expect(t[0].canal).toBe('LIGACAO')
    expect(t[1].texto).toContain('Mandar zap')
    expect(t[0].texto.startsWith('📞')).toBe(true)
  })

  it('ignora passos sem título e trata offset inválido como 0', () => {
    const t = gerarTarefasCadencia(
      [
        { ordem: 1, offset_dias: -5, canal: 'LIGACAO', titulo: 'Ligar' },
        { ordem: 2, offset_dias: 2, canal: 'OUTRO', titulo: '   ' },
      ],
      '2026-07-20',
    )
    expect(t).toHaveLength(1)
    expect(t[0].data_tarefa).toBe('2026-07-20') // offset negativo → 0
  })

  it('canal desconhecido vira OUTRO', () => {
    const t = gerarTarefasCadencia([{ ordem: 1, offset_dias: 0, canal: 'XPTO', titulo: 'Tarefa' }], '2026-07-20')
    expect(t[0].canal).toBe('OUTRO')
  })
})

describe('escolherCadencia', () => {
  const cads = [
    { id: 'ambos', tipo_funil: 'AMBOS', padrao: true },
    { id: 'novo', tipo_funil: 'NOVO', padrao: true },
  ]
  it('match exato do tipo ganha de AMBOS', () => {
    expect(escolherCadencia(cads, 'NOVO')).toBe('novo')
  })
  it('cai para AMBOS quando não há match exato', () => {
    expect(escolherCadencia(cads, 'RECORRENCIA')).toBe('ambos')
  })
  it('retorna null quando nada casa', () => {
    expect(escolherCadencia([{ id: 'x', tipo_funil: 'NOVO' }], 'RECORRENCIA')).toBeNull()
    expect(escolherCadencia([], 'NOVO')).toBeNull()
  })
})

describe('validarPassos / reindexar', () => {
  it('exige ao menos um passo', () => {
    expect(validarPassos([]).some((e) => e.indice === -1)).toBe(true)
  })
  it('acusa título vazio, prazo negativo e canal inválido', () => {
    const erros = validarPassos([
      { ordem: 1, offset_dias: -1, canal: 'ZZZ', titulo: '' },
    ])
    expect(erros.length).toBeGreaterThanOrEqual(3)
  })
  it('passo válido não gera erro', () => {
    expect(validarPassos([{ ordem: 1, offset_dias: 0, canal: 'LIGACAO', titulo: 'Ligar' }])).toEqual([])
  })
  it('reindexar renumera 1..N', () => {
    const r = reindexar([
      { ordem: 9, offset_dias: 0, canal: 'LIGACAO', titulo: 'a' },
      { ordem: 4, offset_dias: 1, canal: 'WHATSAPP', titulo: 'b' },
    ])
    expect(r.map((p) => p.ordem)).toEqual([1, 2])
  })
  it('canalValido', () => {
    expect(canalValido('LIGACAO')).toBe(true)
    expect(canalValido('nope')).toBe(false)
  })
})

describe('tarefaPosEntrega — follow-up D+3 (mapa mental 1.6)', () => {
  it('cai 3 dias depois da entrega', () => {
    expect(tarefaPosEntrega('2026-07-27').data_tarefa).toBe('2026-07-30')
  })

  it('atravessa mês sem escorregar', () => {
    expect(tarefaPosEntrega('2026-07-30').data_tarefa).toBe('2026-08-02')
  })

  it('atravessa ano', () => {
    expect(tarefaPosEntrega('2026-12-30').data_tarefa).toBe('2027-01-02')
  })

  it('cita o número do pedido quando existe', () => {
    expect(tarefaPosEntrega('2026-07-27', 10001).texto).toContain('pedido 10001')
  })

  it('sem número, o texto ainda faz sentido', () => {
    const t = tarefaPosEntrega('2026-07-27', null)
    expect(t.texto).toContain('Follow-up pós-entrega')
    expect(t.texto).not.toContain('undefined')
    expect(t.texto).not.toContain('null')
  })

  it('pede a avaliação, que é o pedido do mapa', () => {
    expect(tarefaPosEntrega('2026-07-27').texto).toContain('avaliação')
  })
})


/**
 * 🔴 UMA TAREFA POR VEZ — O MOTOR QUE A MIGRATION 046 DEIXOU ESPERANDO.
 *
 * A estrutura (`toledo_cadencia_passos.etapa/mensagem/looping`) existe desde
 * 07/08/2026, mas nada a usava: `gerarTarefasCadencia` continuava criando a fila
 * inteira na entrada do lead. Thiago, assessor comercial:
 *
 *   "Se o vendedor vê seis atividades atrasadas, ele vai pro próximo dia. Se ele
 *    vê só uma, ele faz — 'só uma, vou resolver' — e aí já vem a próxima."
 *
 * Entrou na etapa → nasce a PRIMEIRA. Concluiu → nasce a PRÓXIMA. Nunca há fila.
 * Os passos e os scripts vieram do Pipedrive (docs/CADENCIA-PIPEDRIVE.md).
 */
describe('motor da cadência por realização', () => {
  const passos = [
    { ordem: 1, etapa: 'PROSPECTANDO', offset_dias: 0, canal: 'LIGACAO', titulo: '1º toque', mensagem: 'oi', looping: false },
    { ordem: 2, etapa: 'PROSPECTANDO', offset_dias: 3, canal: 'LIGACAO', titulo: '2º toque', mensagem: '[Nome]?', looping: false },
    { ordem: 3, etapa: 'PROSPECTANDO', offset_dias: 3, canal: 'WHATSAPP', titulo: '3º toque', mensagem: null, looping: false },
    { ordem: 1, etapa: 'NEGOCIACAO', offset_dias: 0, canal: 'LIGACAO', titulo: 'cobrar o combinado', mensagem: null, looping: false },
    { ordem: 1, etapa: 'ORCAMENTO', offset_dias: 1, canal: 'ORCAMENTO', titulo: 'montar e combinar retorno', mensagem: null, looping: true },
  ]

  it('entrar na etapa nasce SÓ o primeiro passo dela', () => {
    const p = primeiroDaEtapa(passos, 'PROSPECTANDO')
    expect(p?.ordem).toBe(1)
    expect(p?.titulo).toBe('1º toque')
  })

  it('cada etapa começa na SUA régua, não na do funil inteiro', () => {
    expect(primeiroDaEtapa(passos, 'NEGOCIACAO')?.titulo).toBe('cobrar o combinado')
  })

  it('etapa sem passo não inventa tarefa', () => {
    expect(primeiroDaEtapa(passos, 'FECHAMENTO')).toBeNull()
  })

  it('concluir o 1º traz o 2º da MESMA etapa', () => {
    expect(proximoDaEtapa(passos, 'PROSPECTANDO', 1)?.titulo).toBe('2º toque')
    expect(proximoDaEtapa(passos, 'PROSPECTANDO', 2)?.titulo).toBe('3º toque')
  })

  it('depois do último não vem nada — a régua acabou', () => {
    // É este null que marca `cadencia_terminou_em` e inicia a contagem do lead
    // perdido. Se ele voltasse ao primeiro, o lead ficaria em loop para sempre.
    expect(proximoDaEtapa(passos, 'PROSPECTANDO', 3)).toBeNull()
  })

  it('o passo em LOOPING se renova em vez de acabar', () => {
    // "Em orçamento" acumula: a tarefa se renova até o lead sair da etapa.
    const p = proximoDaEtapa(passos, 'ORCAMENTO', 1)
    expect(p?.titulo).toBe('montar e combinar retorno')
    expect(p?.looping).toBe(true)
  })

  it('a tarefa carrega o script pronto, não só o título', () => {
    // "O cara não precisa ser o Einstein, ele precisa ser um bom executor."
    const t = tarefaDoPasso(passos[1], '2026-08-13')
    expect(t.data_tarefa).toBe('2026-08-16')
    expect(t.texto).toContain('2º toque')
    expect(t.texto).toContain('[Nome]?')
  })

  it('passo sem script não deixa sobra de formatação no texto', () => {
    const t = tarefaDoPasso(passos[2], '2026-08-13')
    expect(t.texto.trim().endsWith('3º toque')).toBe(true)
  })
})

/**
 * 🔴 O MOTOR TEM QUE ESTAR NO CAMINHO, NÃO SÓ EXISTIR.
 *
 * A migration 046 abriu as colunas em 07/08/2026 e o motor nunca foi escrito:
 * a estrutura existia, os testes de `gerarTarefasCadencia` passavam, e a
 * cadência por etapa simplesmente não acontecia. É o modo de falha da casa —
 * função certa, testada, e o caminho real não passa por ela.
 *
 * Estas guardas quebram se alguém desligar os dois gatilhos.
 */
describe('a cadência por etapa está LIGADA no CRM', () => {
  const fonte = () => readFileSync(join(__dirname, '..', 'app/painel/crm/actions.ts'), 'utf8')

  it('mover de etapa cria a tarefa da etapa nova', () => {
    const src = fonte()
    const i = src.indexOf('export async function moverEtapa')
    const fim = src.indexOf('export async function', i + 10)
    expect(i, 'moverEtapa sumiu do CRM').toBeGreaterThan(-1)
    expect(src.slice(i, fim)).toContain('aplicarCadenciaDaEtapa(')
  })

  it('concluir a tarefa faz a próxima nascer', () => {
    const src = fonte()
    const i = src.indexOf('export async function alternarTarefa')
    const fim = src.indexOf('export async function', i + 10)
    expect(i, 'alternarTarefa sumiu do CRM').toBeGreaterThan(-1)
    expect(src.slice(i, fim)).toContain('nascerProximaDaCadencia(')
  })

  it('PERDIDO não ganha régua — mas VENDIDO ganha, que é a carteira', () => {
    // Cobrar retorno de quem já disse não ensina a vendedora a ignorar a lista.
    // Já quem COMPROU entra na régua de 7 em 7 dias: no Pipedrive é a atividade
    // mais usada de todas, e é o que mantém o cliente sendo tocado DEPOIS da
    // venda. Excluir VENDIDO aqui mataria a carteira inteira.
    const src = fonte()
    const i = src.indexOf('export async function moverEtapa')
    const bloco = src.slice(i, src.indexOf('export async function', i + 10))
    expect(bloco).toContain("!== 'PERDIDO'")
    expect(bloco).not.toContain("!== 'VENDIDO'")
  })
})
