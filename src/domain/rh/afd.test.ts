import { describe, it, expect } from 'vitest'
import { lerAFD, detectarLeiaute, somenteDigitos } from './afd'

// ─── REGISTROS REAIS, montados a partir do leiaute oficial ──────────────────
//
// Portaria 671, tipo 3: NSR(9) + "3" + DH(24) + CPF(12) + CRC(4) = 50 chars.
// A data/hora é "AAAA-MM-ddThh:mm:00ZZZZZ".
const p671 = (nsr: string, dh: string, cpf: string) => `${nsr}3${dh}${cpf}ABCD`

// Portaria 1510, tipo 3: NSR(9) + "3" + DDMMAAAA(8) + HHMM(4) + PIS(12) = 34.
const p1510 = (nsr: string, ddmmaaaa: string, hhmm: string, pis: string) =>
  `${nsr}3${ddmmaaaa}${hhmm}${pis}`

const CAB_671 = '0000000001' + '1' + '12345678000199'.padEnd(14) + ' '.repeat(14) + 'TOLEDO METAIS'.padEnd(150)
const CAB_1510 = '0000000001' + '1' + '12345678000199' + '00000000000000' + 'TOLEDO METAIS'.padEnd(150)

describe('detecção do leiaute', () => {
  it('reconhece a Portaria 671 pelo tamanho e pela data ISO', () => {
    const linha = p671('000000002', '2026-09-07T08:00:00-0300', '012345678901')
    expect(linha.length).toBe(50)
    expect(detectarLeiaute([CAB_671, linha])).toBe('P671')
  })

  it('reconhece a Portaria 1510 pelo registro de 34 caracteres', () => {
    const linha = p1510('000000002', '07092026', '0800', '012345678901')
    expect(linha.length).toBe(34)
    expect(detectarLeiaute([CAB_1510, linha])).toBe('P1510')
  })

  it('🔴 arquivo que não é AFD devolve null, não um palpite', () => {
    // Um CSV do fabricante ou um Excel salvo como texto chegam aqui. Tentar
    // fatiar por posição um arquivo que não é posicional produziria marcações
    // com datas absurdas — e elas entrariam no espelho de ponto.
    expect(detectarLeiaute(['nome;data;hora', 'João;07/09/2026;08:00'])).toBeNull()
    expect(detectarLeiaute([])).toBeNull()
    expect(detectarLeiaute([''])).toBeNull()
  })
})

describe('leitura do AFD da Portaria 671', () => {
  const arquivo = [
    CAB_671,
    p671('000000002', '2026-09-07T08:00:00-0300', '012345678901'),
    p671('000000003', '2026-09-07T12:00:00-0300', '012345678901'),
    p671('000000004', '2026-09-07T13:00:00-0300', '012345678901'),
    p671('000000005', '2026-09-07T17:00:00-0300', '012345678901'),
  ].join('\r\n')

  it('extrai as quatro marcações do dia', () => {
    const r = lerAFD(arquivo)
    expect(r.leiaute).toBe('P671')
    expect(r.marcacoes.length).toBe(4)
    expect(r.marcacoes[0]).toMatchObject({
      nsr: 2,
      dia: '2026-09-07',
      minuto: 480, // 08:00
      documento: '012345678901',
    })
    expect(r.marcacoes[3].minuto).toBe(1020) // 17:00
  })

  it('🔴 o CPF de 12 dígitos do arquivo casa com o CPF de 11 do cadastro', () => {
    // O leiaute reserva 12 posições para um CPF de 11 dígitos — vem com um zero
    // à esquerda. Comparar cru faria NENHUM funcionário casar, e a importação
    // devolveria "nenhum reconhecido" com o arquivo inteiro correto.
    const r = lerAFD(arquivo)
    expect(r.marcacoes[0].documento).toBe('012345678901')
    expect(somenteDigitos(r.marcacoes[0].documento, 11)).toBe('12345678901')
  })

  it('lê o CNPJ do empregador no cabeçalho', () => {
    expect(lerAFD(arquivo).empregador).toBe('12345678000199')
  })
})

describe('leitura do AFD da Portaria 1510 (o formato antigo, ainda comum)', () => {
  const arquivo = [
    CAB_1510,
    p1510('000000002', '07092026', '0800', '012345678901'),
    p1510('000000003', '07092026', '1200', '012345678901'),
  ].join('\r\n')

  it('🔴 a data vem DDMMAAAA, não ISO — trocar dia e mês passa despercebido', () => {
    // 07/09 e 09/07 são ambos datas válidas. Ler o formato errado não dá erro:
    // produz marcações em setembro que aconteceram em julho.
    const r = lerAFD(arquivo)
    expect(r.leiaute).toBe('P1510')
    expect(r.marcacoes[0].dia).toBe('2026-09-07')
    expect(r.marcacoes[0].minuto).toBe(480)
  })

  it('o identificador aqui é PIS, e o módulo diz isso', () => {
    const r = lerAFD(arquivo)
    expect(r.tipoDocumento).toBe('PIS')
  })

  it('no leiaute 671 o identificador é CPF', () => {
    const r = lerAFD([CAB_671, p671('000000002', '2026-09-07T08:00:00-0300', '012345678901')].join('\r\n'))
    expect(r.tipoDocumento).toBe('CPF')
  })
})

describe('🔴 o que o arquivo traz de errado precisa aparecer, não sumir', () => {
  it('linha corrompida vira problema relatado, e as outras seguem', () => {
    const arquivo = [
      CAB_671,
      p671('000000002', '2026-09-07T08:00:00-0300', '012345678901'),
      '000000003XLIXO',
      p671('000000004', '2026-09-07T12:00:00-0300', '012345678901'),
    ].join('\r\n')
    const r = lerAFD(arquivo)
    expect(r.marcacoes.length).toBe(2)
    expect(r.problemas.length).toBe(1)
    expect(r.problemas[0]).toMatch(/linha 3/i)
  })

  it('🔴 data impossível não vira marcação', () => {
    const arquivo = [CAB_671, p671('000000002', '2026-13-45T08:00:00-0300', '012345678901')].join('\r\n')
    const r = lerAFD(arquivo)
    expect(r.marcacoes.length).toBe(0)
    expect(r.problemas.length).toBe(1)
  })

  it('🔴 NSR fora de ordem é apontado — o leiaute exige ordenação', () => {
    // Item 4 do anexo: "Ordenar os registros pelo NSR". Fora de ordem sugere
    // arquivo remontado ou concatenado à mão, e isso muda a confiança no dado.
    const arquivo = [
      CAB_671,
      p671('000000005', '2026-09-07T08:00:00-0300', '012345678901'),
      p671('000000002', '2026-09-07T12:00:00-0300', '012345678901'),
    ].join('\r\n')
    const r = lerAFD(arquivo)
    expect(r.marcacoes.length).toBe(2)
    expect(r.problemas.some((p) => /NSR/i.test(p))).toBe(true)
  })

  it('registros que não são marcação (ajuste de relógio, cadastro) são ignorados sem reclamar', () => {
    // Tipo 4 é ajuste de relógio, tipo 5 é cadastro de empregado. Eles existem
    // no AFD e não são ponto — ignorar é o certo, avisar seria ruído.
    const arquivo = [
      CAB_671,
      '0000000024' + '2026-09-07T07:00:00-0300' + '2026-09-07T07:05:00-0300' + '12345678901' + 'ABCD',
      p671('000000003', '2026-09-07T08:00:00-0300', '012345678901'),
    ].join('\r\n')
    const r = lerAFD(arquivo)
    expect(r.marcacoes.length).toBe(1)
    expect(r.problemas.length).toBe(0)
  })

  it('arquivo vazio não explode', () => {
    const r = lerAFD('')
    expect(r.marcacoes).toEqual([])
    expect(r.leiaute).toBeNull()
    expect(r.problemas.length).toBeGreaterThan(0)
  })
})

describe('turno que vira o dia', () => {
  it('🔴 a marcação da madrugada NÃO é remontada aqui', () => {
    // 22:00 do dia 7 e 06:00 do dia 8 chegam como dois dias diferentes, e é
    // assim que o arquivo os traz. Juntá-los no parser exigiria conhecer a
    // jornada — que é decisão de apuração, não de leitura. O parser entrega o
    // que está escrito; `apurarDia` é quem monta o turno.
    const arquivo = [
      CAB_671,
      p671('000000002', '2026-09-07T22:00:00-0300', '012345678901'),
      p671('000000003', '2026-09-08T06:00:00-0300', '012345678901'),
    ].join('\r\n')
    const r = lerAFD(arquivo)
    expect(r.marcacoes[0]).toMatchObject({ dia: '2026-09-07', minuto: 1320 })
    expect(r.marcacoes[1]).toMatchObject({ dia: '2026-09-08', minuto: 360 })
  })
})

describe('resumo para a tela', () => {
  it('conta pessoas e diz o período do arquivo', () => {
    const arquivo = [
      CAB_671,
      p671('000000002', '2026-09-01T08:00:00-0300', '011111111111'),
      p671('000000003', '2026-09-05T08:00:00-0300', '022222222222'),
      p671('000000004', '2026-09-30T17:00:00-0300', '011111111111'),
    ].join('\r\n')
    const r = lerAFD(arquivo)
    expect(r.documentos.size).toBe(2)
    expect(r.primeiroDia).toBe('2026-09-01')
    expect(r.ultimoDia).toBe('2026-09-30')
  })
})
