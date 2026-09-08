/**
 * AFD — ARQUIVO FONTE DE DADOS, o que sai do relógio de ponto.
 *
 * 🔴 O PONTO NÃO É BATIDO AQUI (Rodrigo, 07/09/2026): "não é ponto digital, o
 * ponto é exportado e podemos SUBIR aqui no sistema pra tratar os dados".
 *
 * Isso resolve o problema legal que a Portaria 671 cria. O REP oficial continua
 * sendo o relógio da fábrica, que é certificado; este sistema **lê** o arquivo
 * que ele exporta e trata os dados. Ferramenta de análise não precisa de
 * registro no INPI — quem precisa é quem REGISTRA a marcação.
 *
 * ─── DOIS LEIAUTES, E OS DOIS ESTÃO EM CAMPO ────────────────────────────────
 *
 * A Portaria 671/2021 substituiu a 1510/2009, mas relógio instalado antes dela
 * continua exportando o formato antigo — e continua sendo legal. Ler um pelo
 * outro NÃO dá erro: produz datas plausíveis e erradas.
 *
 *   1510 → 34 chars · data `DDMMAAAA` · hora `HHMM` · identificador **PIS**
 *   671  → 50 chars · data `AAAA-MM-ddThh:mm:00ZZZZZ` · identificador **CPF**
 *
 * 🔴 07/09 e 09/07 são as duas datas válidas. Um arquivo lido no leiaute errado
 * enche o espelho de ponto de marcações em setembro que aconteceram em julho, e
 * ninguém vê — por isso o leiaute é DETECTADO e vem no resultado, para a tela
 * mostrar antes de importar.
 *
 * Fonte: anexo "Leiaute do Arquivo Fonte de Dados (AFD)", gov.br/trabalho.
 *
 * ⚠️ SEM I/O.
 */

export type Leiaute = 'P671' | 'P1510'
export type TipoDocumento = 'CPF' | 'PIS'

export interface MarcacaoLida {
  /** Número Sequencial de Registro — o leiaute exige que venham ordenados. */
  nsr: number
  /** `AAAA-MM-DD` do dia da marcação. */
  dia: string
  /** Minutos desde a meia-noite daquele dia. */
  minuto: number
  /** CPF (671) ou PIS (1510), como veio no arquivo — com zeros à esquerda. */
  documento: string
  /** A linha de onde saiu, para a tela poder mostrar a origem. */
  linha: number
}

export interface LeituraAFD {
  leiaute: Leiaute | null
  tipoDocumento: TipoDocumento | null
  /** CNPJ/CPF do empregador, do cabeçalho. */
  empregador: string | null
  marcacoes: MarcacaoLida[]
  /** Documentos distintos encontrados — quantas pessoas o arquivo cobre. */
  documentos: Set<string>
  primeiroDia: string | null
  ultimoDia: string | null
  /** O que não deu para ler, em português, com o número da linha. */
  problemas: string[]
}

/**
 * Tira tudo que não é dígito e, opcionalmente, corta para os N últimos.
 *
 * 🔴 EXISTE POR CAUSA DO ZERO À ESQUERDA. O leiaute reserva 12 posições para um
 * CPF que tem 11 dígitos, então ele chega com um zero na frente. Comparar cru
 * com o cadastro faz NENHUM funcionário casar — e a importação devolveria
 * "nenhum reconhecido" tendo em mãos o arquivo inteiro correto.
 */
export function somenteDigitos(v: string | null | undefined, ultimos?: number): string {
  const d = String(v ?? '').replace(/\D/g, '')
  return ultimos && d.length > ultimos ? d.slice(-ultimos) : d
}

/**
 * Qual leiaute este arquivo usa?
 *
 * 🔴 DEVOLVE `null` EM VEZ DE CHUTAR. Um CSV do fabricante ou uma planilha salva
 * como texto também chegam aqui; fatiar por posição um arquivo que não é
 * posicional produz marcações com datas absurdas, e elas entrariam no espelho.
 */
export function detectarLeiaute(linhas: string[]): Leiaute | null {
  const uteis = linhas.filter((l) => l.trim().length > 0)
  if (uteis.length === 0) return null

  // Assinatura pelo REGISTRO DE MARCAÇÃO, não pelo cabeçalho: o cabeçalho tem
  // campos de tamanho variável entre versões, e a marcação é o que importa.
  for (const l of uteis) {
    const tipo = l.charAt(9)
    if (tipo !== '3' && tipo !== '7') continue
    // A data ISO da 671 começa na posição 11 e tem o "T" na 21ª posição.
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(l.slice(10, 26))) return 'P671'
    // A 1510 traz 8 dígitos de data seguidos de 4 de hora.
    if (/^\d{12}$/.test(l.slice(10, 22))) return 'P1510'
  }
  return null
}

const dhISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/

function diaValido(ano: number, mes: number, dia: number): boolean {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return false
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  return d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia
}

/** Lê o conteúdo de um AFD. Nunca lança: o que falhar vira `problemas`. */
export function lerAFD(conteudo: string): LeituraAFD {
  const linhas = String(conteudo ?? '').split(/\r?\n/)
  const problemas: string[] = []
  const marcacoes: MarcacaoLida[] = []
  const documentos = new Set<string>()

  const leiaute = detectarLeiaute(linhas)
  if (!leiaute) {
    return {
      leiaute: null, tipoDocumento: null, empregador: null, marcacoes: [],
      documentos, primeiroDia: null, ultimoDia: null,
      problemas: ['Não reconheci este arquivo como AFD (nem Portaria 671, nem 1510).'],
    }
  }

  // O CNPJ/CPF do empregador vive no cabeçalho, posições 012–025.
  const cabecalho = linhas.find((l) => l.charAt(9) === '1')
  const empregador = cabecalho ? somenteDigitos(cabecalho.slice(11, 25)) || null : null

  let ultimoNsr = -1
  let avisouOrdem = false

  linhas.forEach((linha, i) => {
    const n = i + 1
    if (linha.trim().length === 0) return

    const tipo = linha.charAt(9)

    // 🔴 "NÃO É MARCAÇÃO" E "NÃO É AFD" SÃO COISAS DIFERENTES.
    //
    // Tipos 1, 2, 4, 5, 6 e 9 existem no leiaute e não são ponto — cabeçalho,
    // ajuste de relógio, cadastro de empregado, trailer. Ignorar é o certo, e
    // avisar seria ruído em cima de arquivo perfeitamente válido.
    //
    // Um caractere que NÃO é tipo nenhum é outra história: é linha corrompida,
    // truncada ou colada de outro arquivo. Cair no mesmo `return` faria o
    // sistema engolir dano de arquivo em silêncio — e o espelho de ponto sairia
    // com marcações faltando sem nada explicar.
    if (!/^[1-9]$/.test(tipo)) {
      problemas.push(`Linha ${n}: tipo de registro inválido ("${tipo || 'vazio'}") — linha corrompida.`)
      return
    }
    if (tipo !== '3' && tipo !== '7') return

    const nsr = Number(linha.slice(0, 9))
    if (!Number.isFinite(nsr)) {
      problemas.push(`Linha ${n}: NSR ilegível.`)
      return
    }
    // Item 4 do anexo: "Ordenar os registros pelo NSR". Fora de ordem sugere
    // arquivo remontado ou concatenado à mão — muda a confiança no dado.
    if (nsr < ultimoNsr && !avisouOrdem) {
      problemas.push(`Linha ${n}: NSR ${nsr} vem depois de ${ultimoNsr} — o arquivo não está ordenado.`)
      avisouOrdem = true
    }
    ultimoNsr = Math.max(ultimoNsr, nsr)

    let dia: string | null = null
    let minuto = 0
    let documento = ''

    if (leiaute === 'P671') {
      const m = dhISO.exec(linha.slice(10, 34))
      if (!m) {
        problemas.push(`Linha ${n}: data e hora ilegíveis ("${linha.slice(10, 34).trim()}").`)
        return
      }
      const [, a, mes, d, hh, mm] = m
      if (!diaValido(Number(a), Number(mes), Number(d)) || Number(hh) > 23 || Number(mm) > 59) {
        problemas.push(`Linha ${n}: data ou hora impossível (${a}-${mes}-${d} ${hh}:${mm}).`)
        return
      }
      dia = `${a}-${mes}-${d}`
      minuto = Number(hh) * 60 + Number(mm)
      documento = linha.slice(34, 46).trim()
    } else {
      // 1510: DDMMAAAA + HHMM, e o identificador é PIS.
      const bloco = linha.slice(10, 22)
      if (!/^\d{12}$/.test(bloco)) {
        problemas.push(`Linha ${n}: data e hora ilegíveis ("${bloco}").`)
        return
      }
      const d = Number(bloco.slice(0, 2))
      const mes = Number(bloco.slice(2, 4))
      const a = Number(bloco.slice(4, 8))
      const hh = Number(bloco.slice(8, 10))
      const mm = Number(bloco.slice(10, 12))
      if (!diaValido(a, mes, d) || hh > 23 || mm > 59) {
        problemas.push(`Linha ${n}: data ou hora impossível (${bloco}).`)
        return
      }
      dia = `${a}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      minuto = hh * 60 + mm
      documento = linha.slice(22, 34).trim()
    }

    if (!documento) {
      problemas.push(`Linha ${n}: sem identificação do funcionário.`)
      return
    }

    documentos.add(documento)
    marcacoes.push({ nsr, dia, minuto, documento, linha: n })
  })

  if (marcacoes.length === 0 && problemas.length === 0) {
    problemas.push('O arquivo é um AFD válido, mas não tem nenhuma marcação de ponto.')
  }

  const dias = marcacoes.map((m) => m.dia).sort()

  return {
    leiaute,
    // 🔴 O IDENTIFICADOR MUDA COM O LEIAUTE. A 1510 traz PIS; a 671 traz CPF.
    // Casar PIS contra a coluna de CPF do cadastro não acha ninguém.
    tipoDocumento: leiaute === 'P671' ? 'CPF' : 'PIS',
    empregador,
    marcacoes,
    documentos,
    primeiroDia: dias[0] ?? null,
    ultimoDia: dias[dias.length - 1] ?? null,
    problemas,
  }
}
