import { describe, it, expect } from 'vitest'
import {
  PAINEIS_TV, CONFIG_TV_PADRAO, validarConfigTv, telasDaConfig,
  gerarCodigoTv, codigoPlausivel, janelaDoRate, ALFABETO_TV,
  estadoDaLeitura, MINUTOS_FRESCO, MINUTOS_PARADO,
} from '@/domain/painel-tv'

describe('catálogo de painéis', () => {
  it('toda chave é única e todo painel diz se mostra dinheiro', () => {
    const chaves = PAINEIS_TV.map((p) => p.chave)
    expect(new Set(chaves).size).toBe(chaves.length)
    for (const p of PAINEIS_TV) {
      expect(p.rotulo.length).toBeGreaterThan(0)
      expect(typeof p.mostraDinheiro).toBe('boolean')
    }
  })

  it('🔴 o padrão da casa não estampa dinheiro na parede sem alguém escolher', () => {
    const ligadosComDinheiro = PAINEIS_TV.filter((p) => p.mostraDinheiro && CONFIG_TV_PADRAO.paineis.includes(p.chave))
    expect(ligadosComDinheiro.map((p) => p.chave)).toEqual(['VISAO_GERAL', 'VENDAS_MES'])
  })
})

describe('validação da configuração — o input não é a única porta', () => {
  it('segundos fora da faixa são grampeados, não recusados', () => {
    expect(validarConfigTv({ paineis: ['PRODUCAO'], segundosPorTela: 2 }).segundosPorTela).toBe(15)
    expect(validarConfigTv({ paineis: ['PRODUCAO'], segundosPorTela: 9999 }).segundosPorTela).toBe(600)
  })

  it('🔴 chave desconhecida é descartada — texto vindo do formulário não vira painel', () => {
    const c = validarConfigTv({ paineis: ['PRODUCAO', 'INVENTADO', 'PRODUCAO'], segundosPorTela: 60 })
    expect(c.paineis).toEqual(['PRODUCAO'])
  })

  it('🔴 nenhum painel ligado volta ao padrão — parede em branco não é configuração', () => {
    expect(validarConfigTv({ paineis: [], segundosPorTela: 60 }).paineis).toEqual(CONFIG_TV_PADRAO.paineis)
  })

  it('🔴 paineis que não é array cai no padrão — string solta ou null não é lista', () => {
    expect(validarConfigTv({ paineis: 'PRODUCAO', segundosPorTela: 60 }).paineis).toEqual(CONFIG_TV_PADRAO.paineis)
    expect(validarConfigTv({ paineis: null, segundosPorTela: 60 }).paineis).toEqual(CONFIG_TV_PADRAO.paineis)
  })

  it('🔴 segundosPorTela não numérico cai no padrão da casa (45), nunca em NaN', () => {
    expect(validarConfigTv({ paineis: ['PRODUCAO'], segundosPorTela: 'abc' }).segundosPorTela).toBe(CONFIG_TV_PADRAO.segundosPorTela)
    expect(validarConfigTv({ paineis: ['PRODUCAO'] }).segundosPorTela).toBe(CONFIG_TV_PADRAO.segundosPorTela)
    expect(validarConfigTv({ paineis: ['PRODUCAO'], segundosPorTela: NaN }).segundosPorTela).toBe(CONFIG_TV_PADRAO.segundosPorTela)
  })

  it('a ordem escolhida é a ordem que gira', () => {
    const c = validarConfigTv({ paineis: ['ENTREGAS', 'VENDAS_MES'], segundosPorTela: 30 })
    expect(telasDaConfig(c)).toEqual(['ENTREGAS', 'VENDAS_MES'])
  })
})

describe('código de acesso', () => {
  it('🔴 o alfabeto não tem 0, O, 1, I nem L — quem digita no controle da TV confunde', () => {
    for (const c of '0O1IL') expect(ALFABETO_TV.includes(c)).toBe(false)
  })

  it('gera 6 caracteres do alfabeto, com o sorteio que recebe', () => {
    const codigo = gerarCodigoTv(() => 0)
    expect(codigo).toBe(ALFABETO_TV[0].repeat(6))
    expect(codigoPlausivel(codigo)).toBe(true)
  })

  it('🔴 recusa o que não é exatamente o formato — minúsculo, 5, 7 e vazio', () => {
    expect(codigoPlausivel('abc234')).toBe(false)
    expect(codigoPlausivel('ABC23')).toBe(false)
    expect(codigoPlausivel('ABC2345')).toBe(false)
    expect(codigoPlausivel('')).toBe(false)
  })
})

describe('estado da leitura — Task 6, TV que dorme e dado parado', () => {
  it('até 2 janelas de polling está fresco; depois atrasa; 30 min é dado parado', () => {
    const t = Date.parse('2026-09-13T12:00:00Z')
    expect(estadoDaLeitura(t, t + 5 * 60_000)).toBe('FRESCO')
    expect(estadoDaLeitura(t, t + 8 * 60_000)).toBe('ATRASADO')
    expect(estadoDaLeitura(t, t + 31 * 60_000)).toBe('PARADO')
  })

  it('🔴 limiares são fechados no lado de baixo — exatos 6min já atrasou, exatos 30min já parou', () => {
    const t = 0
    expect(estadoDaLeitura(t, t + MINUTOS_FRESCO * 60_000)).toBe('ATRASADO')
    expect(estadoDaLeitura(t, t + MINUTOS_PARADO * 60_000)).toBe('PARADO')
    expect(estadoDaLeitura(t, t + (MINUTOS_FRESCO * 60_000 - 1))).toBe('FRESCO')
    expect(estadoDaLeitura(t, t + (MINUTOS_PARADO * 60_000 - 1))).toBe('ATRASADO')
  })

  it('leitura no futuro (relógio local adiantado) nunca é PARADO nem ATRASADO', () => {
    const t = Date.parse('2026-09-13T12:00:00Z')
    expect(estadoDaLeitura(t, t - 60_000)).toBe('FRESCO')
  })
})

describe('janela do rate limit', () => {
  // 🔴 O brief usava 1_000_000 como âncora, mas 1_000_000 não cai num início
  // de minuto (1_000_000 % 60_000 = 40_000) — com `Math.floor(ms / 60_000)`,
  // que é a fórmula que o próprio brief documenta na assinatura, 1_000_000 e
  // 1_059_999 caem em janelas DIFERENTES (16 e 17), não na mesma. Troquei a
  // âncora para 1_020_000 (múltiplo exato de 60_000), mantendo os mesmos
  // deltas de ±1ms ao redor do minuto (+59_999 / +60_001) para preservar a
  // intenção do teste. Ver task-1-report.md.
  it('a janela é o minuto cheio — o mesmo minuto conta junto', () => {
    expect(janelaDoRate(1_020_000)).toBe(janelaDoRate(1_020_000 + 59_999))
    expect(janelaDoRate(1_020_000)).not.toBe(janelaDoRate(1_020_000 + 60_001))
  })
})
