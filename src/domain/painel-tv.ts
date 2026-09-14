/**
 * PAINEL TV — a parede da fábrica que gira sozinha entre telas.
 *
 * Este arquivo é o domínio PURO da 1ª de 6 tarefas do Painel TV: catálogo dos
 * painéis disponíveis, validação da configuração que o dono monta, ordem de
 * exibição, código de acesso de 6 caracteres e a janela do rate limit. Sem
 * Next, sem Supabase, sem `Date.now()`/`crypto` — quem lê aqui não sabe que a
 * TV existe, só que existe uma parede que precisa de configuração válida.
 *
 * `estadoDaLeitura` é da Task 6 (TV que dorme e dado parado): entra aqui
 * porque é pura — recebe os dois instantes por parâmetro, nunca chama
 * `Date.now()` sozinha.
 */

/** Chave estável de cada painel — é o que fica salvo na configuração. */
export type ChavePainelTv = 'VISAO_GERAL' | 'VENDAS_MES' | 'PRODUCAO' | 'ENTREGAS' | 'FUNIL' | 'FINANCEIRO' | 'ESTOQUE'

export interface PainelTv {
  chave: ChavePainelTv
  rotulo: string
  /**
   * O que a pessoa que passa na fábrica vai ver — o Kaique decide por esta frase.
   *
   * 🔴 DIZ O PERÍODO DE CADA NÚMERO ("agora", "hoje", "no mês") igual ao painel
   * desenha. A de produção dizia "hoje" e o painel mostrava o mês: o Kaique
   * ligaria esperando uma coisa e a fábrica leria outra.
   */
  descricao: string
  /** 🔴 Estampa valor em R$. A tela de configuração marca estes com selo. */
  mostraDinheiro: boolean
}

/**
 * Catálogo com os SETE painéis. A ordem aqui é só a ordem de CADASTRO — quem
 * decide a ordem de exibição é `telasDaConfig`, a partir do que o dono
 * escolheu (ver `validarConfigTv`).
 */
export const PAINEIS_TV: PainelTv[] = [
  {
    chave: 'VISAO_GERAL',
    rotulo: 'Visão geral',
    // Rodrigo, 13/09/2026: "cadê a visão geral na primeira tela?". O total é da
    // empresa toda, não só de quem tem meta — ver o topo de domain/visao-geral.ts.
    descricao: 'Quantas vendas fecharam no mês e de qual vendedor, os produtos mais vendidos no mês e o estoque de agora.',
    mostraDinheiro: true,
  },
  {
    chave: 'VENDAS_MES',
    rotulo: 'Vendas do mês',
    // 🔴 "o TIME", não "a empresa": com meta, o número é o da barra do time na
    // home — só o ganho de quem tem meta individual (ver `lerVendasMes` em
    // payload.ts). "A empresa vendeu" prometia um total que a tela não mostra.
    descricao: 'Quanto o time vendeu no mês, contra a meta.',
    mostraDinheiro: true,
  },
  {
    chave: 'PRODUCAO',
    rotulo: 'Produção',
    descricao: 'Ordens em produção e na fila e máquinas paradas agora, e os m² produzidos no mês.',
    mostraDinheiro: false,
  },
  {
    chave: 'ENTREGAS',
    rotulo: 'Entregas',
    descricao: 'Cargas em rota agora e previstas para hoje, cargas entregues no mês e pedidos liberados ainda sem carga.',
    mostraDinheiro: false,
  },
  {
    chave: 'FUNIL',
    rotulo: 'Funil de vendas',
    descricao: 'Quantos negócios abertos há em cada etapa do funil agora, e quanto valem.',
    mostraDinheiro: true,
  },
  {
    chave: 'FINANCEIRO',
    rotulo: 'Financeiro',
    descricao: 'Quanto há a receber e quanto já venceu agora, e quanto entrou no caixa no mês.',
    mostraDinheiro: true,
  },
  {
    chave: 'ESTOQUE',
    rotulo: 'Estoque',
    descricao: 'Os materiais abaixo do estoque mínimo agora, com o que tem e o mínimo.',
    mostraDinheiro: false,
  },
]

const CHAVES_VALIDAS = new Set<ChavePainelTv>(PAINEIS_TV.map((p) => p.chave))

export interface ConfigTv {
  paineis: ChavePainelTv[]
  segundosPorTela: number
}

/**
 * Configuração de fábrica: a visão geral abrindo a rotação (pedido do Rodrigo,
 * 13/09/2026: "na primeira tela"), depois vendas do mês e os dois painéis
 * operacionais. Dinheiro no padrão só nesses dois de vendas, escolhidos de
 * propósito (ver teste "não estampa dinheiro sem alguém escolher"). FUNIL,
 * FINANCEIRO e ESTOQUE nascem desligados.
 */
export const CONFIG_TV_PADRAO: ConfigTv = {
  paineis: ['VISAO_GERAL', 'VENDAS_MES', 'PRODUCAO', 'ENTREGAS'],
  segundosPorTela: 45,
}

export const SEGUNDOS_MIN = 15
export const SEGUNDOS_MAX = 600

/**
 * A entrada vem de formulário/JSON — `unknown` de propósito, o domínio não
 * confia no shape de quem chama.
 *
 * 🔴 Chave desconhecida é DESCARTADA, não rejeitada: alguém pode remover um
 * painel do catálogo no futuro, e uma config antiga com a chave morta não
 * pode derrubar a tela — só perde aquela tela da rotação.
 *
 * Duplicata mantém a PRIMEIRA ocorrência (a ordem de clique de quem configura
 * é a ordem que sobra). Lista vazia (ou só chaves inválidas) volta ao padrão:
 * parede em branco não é configuração, é a TV apagada.
 */
export function validarConfigTv(entrada: { paineis?: unknown; segundosPorTela?: unknown }): ConfigTv {
  // 🔴 `Array.isArray` está tipado como `(arg: any) => arg is any[]` na lib
  // padrão — sobre um `unknown`, ele estreita para `any[]`, não `unknown[]`.
  // Sem a anotação explícita abaixo, `brutos[0]` viraria `any` e o `typeof`
  // do loop passaria a "provar" um tipo que ninguém checou de verdade — `any`
  // entrando pela porta dos fundos mesmo com `tsc --noEmit` limpo.
  const brutos: unknown[] = Array.isArray(entrada.paineis) ? entrada.paineis : []
  const paineis: ChavePainelTv[] = []
  for (const chave of brutos) {
    if (typeof chave === 'string' && CHAVES_VALIDAS.has(chave as ChavePainelTv) && !paineis.includes(chave as ChavePainelTv)) {
      paineis.push(chave as ChavePainelTv)
    }
  }

  const segundosPorTela = normalizarSegundos(entrada.segundosPorTela)

  // 🔴 CÓPIA, não a referência de `CONFIG_TV_PADRAO.paineis`: se devolvesse o
  // mesmo array, quem reordenar a config retornada reordenaria o padrão da
  // casa para toda config futura que cair neste fallback.
  return {
    paineis: paineis.length > 0 ? paineis : [...CONFIG_TV_PADRAO.paineis],
    segundosPorTela,
  }
}

/** Não numérico (NaN, string vazia, null) cai no padrão da casa; numérico é arredondado e grampeado. */
function normalizarSegundos(valor: unknown): number {
  const n = Number(valor)
  if (!Number.isFinite(n)) return CONFIG_TV_PADRAO.segundosPorTela
  const inteiro = Math.round(n)
  return Math.min(SEGUNDOS_MAX, Math.max(SEGUNDOS_MIN, inteiro))
}

/** A ordem que a TV gira é a ordem que já está salva na configuração — nada a reordenar aqui. */
export function telasDaConfig(config: ConfigTv): ChavePainelTv[] {
  return config.paineis
}

/**
 * Alfabeto do código de acesso — sem `0`, `O`, `1`, `I`, `L`. Quem digita o
 * código no controle da TV, de longe e sem teclado, confunde essas letras
 * com números e vice-versa.
 *
 * 🔴 O brief (task-1-brief.md, linha 121) grafou este literal COM `L`
 * ('...GHJKLMN...'), o que contradiz o próprio teste da linha 59
 * (`for (const c of '0O1IL') expect(ALFABETO_TV.includes(c)).toBe(false)`)
 * e a razão de existir do alfabeto. Segui o teste e a descrição, não o
 * literal da tabela de implementação — ver task-1-report.md.
 */
export const ALFABETO_TV = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

export const MAX_POR_JANELA = 10

/**
 * Gera o código de 6 caracteres. Recebe o sorteio por parâmetro porque
 * domínio puro não conhece `crypto`; quem chama passa `(teto) => randomInt(teto)`.
 * `sorteio(teto)` devolve um inteiro em `[0, teto)`.
 */
export function gerarCodigoTv(sorteio: (teto: number) => number): string {
  let codigo = ''
  for (let i = 0; i < 6; i++) {
    codigo += ALFABETO_TV[sorteio(ALFABETO_TV.length)]
  }
  return codigo
}

const REGEX_CODIGO_TV = new RegExp(`^[${ALFABETO_TV}]{6}$`)

/** Exatamente 6 caracteres, todos do `ALFABETO_TV` — nada de maiúscula/minúscula misturada nem tamanho diferente. */
export function codigoPlausivel(valor: string): boolean {
  return REGEX_CODIGO_TV.test(valor)
}

/**
 * Janela do rate limit: o minuto cheio, em minutos desde a época. Dois
 * instantes no mesmo minuto caem na mesma janela e contam juntos contra
 * `MAX_POR_JANELA`.
 */
export function janelaDoRate(agoraMs: number): number {
  return Math.floor(agoraMs / 60_000)
}

/** Estado da última leitura boa que chegou na parede — ver `estadoDaLeitura`. */
export type EstadoDaLeitura = 'FRESCO' | 'ATRASADO' | 'PARADO'

/**
 * A parede lê de novo a cada `MINUTOS_ENTRE_LEITURAS` (3, em
 * `paineis/base.tsx`) — 6 min é duas janelas de polling perdidas antes de
 * incomodar quem olha a TV com um aviso. 30 min é quando a causa provável já
 * não é "a rede atrasou uma vez", e sim "a internet da fábrica caiu" — daí a
 * faixa vermelha, não só o marcador âmbar.
 */
export const MINUTOS_FRESCO = 6
export const MINUTOS_PARADO = 30

/**
 * Compara a hora da última leitura boa (`lidoEmMs`) com o relógio (`agoraMs`,
 * por parâmetro — domínio puro não chama `Date.now()`).
 *
 * 🔴 Limiares fechados no lado de baixo (`< MINUTOS_FRESCO`, não `<=`):
 * exatamente 6min já é ATRASADO e exatamente 30min já é PARADO — o teste da
 * Task 6 é literal nisso.
 */
export function estadoDaLeitura(lidoEmMs: number, agoraMs: number): EstadoDaLeitura {
  const decorridoMin = (agoraMs - lidoEmMs) / 60_000
  if (decorridoMin < MINUTOS_FRESCO) return 'FRESCO'
  if (decorridoMin < MINUTOS_PARADO) return 'ATRASADO'
  return 'PARADO'
}
