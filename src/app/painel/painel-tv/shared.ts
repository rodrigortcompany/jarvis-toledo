import 'server-only'
import { randomInt } from 'node:crypto'
import { db, exigirPapel } from '@/lib/data'
import {
  CONFIG_TV_PADRAO,
  codigoPlausivel,
  gerarCodigoTv,
  janelaDoRate,
  MAX_POR_JANELA,
  validarConfigTv,
  type ConfigTv,
} from '@/domain/painel-tv'

/**
 * PAINEL TV — leitura/escrita de servidor da parede pública da fábrica.
 *
 * Duas portas bem separadas:
 * - `lerConfigTv`/`guardaPainelTv`: caminho do ADMIN, atrás de login. Único
 *   que pode SEMEAR a configuração (linha id=1) quando ela ainda não existe.
 * - `resolverCodigoTv`/`podePassarTv`: caminho PÚBLICO, sem login — é a rota
 *   que a TV bate sozinha, e por isso é também a que qualquer um na internet
 *   pode bater. Nunca semeia, nunca revela mais do que "código válido" ou
 *   "não" (ver o comentário de `resolverCodigoTv`).
 *
 * Tudo passa por `validarConfigTv` na leitura: `paineis`/`segundos_por_tela`
 * são jsonb/integer editáveis à mão no banco, e um valor fora do domínio
 * (chave de painel removida do catálogo, segundos fora da faixa) não pode
 * derrubar a tela — só perde aquele pedaço da configuração.
 */

export interface ConfigTvGravada extends ConfigTv {
  codigo: string
  publico: boolean
  atualizadoEm: string | null
}

const MAX_SORTEIOS = 5
const CAMPOS_CONFIG_TV = 'codigo, publico, paineis, segundos_por_tela, atualizado_em'

interface LinhaConfigTv {
  codigo: string
  publico: boolean
  paineis: unknown
  segundos_por_tela: unknown
  atualizado_em: string | null
}

/** Toda leitura do banco passa por `validarConfigTv` — ver o comentário do topo do arquivo. */
function paraConfigGravada(r: LinhaConfigTv): ConfigTvGravada {
  const config = validarConfigTv({ paineis: r.paineis, segundosPorTela: r.segundos_por_tela })
  return {
    ...config,
    codigo: r.codigo,
    publico: r.publico === true,
    atualizadoEm: r.atualizado_em ?? null,
  }
}

/**
 * A guarda da tela de configuração do Painel TV — SÓ `admin`, a mesma régua
 * das actions (`actions.ts`).
 *
 * Entre os sete painéis do catálogo estão VISAO_GERAL, VENDAS_MES, FUNIL e FINANCEIRO —
 * quem configura a parede decide também se ela vai estampar faturamento para
 * qualquer um que passar na frente da TV.
 *
 * 🔴 NÃO É `exigirTelaDaRota` (a guarda por tela concedível): com ela, um cargo
 * não-admin que recebesse esta tela não conseguiria salvar nada (as actions são
 * só admin) — mas VERIA o código, e o código é a credencial de leitura da
 * parede. Revisão final, 13/09/2026; na data, 0 cargos com a tela concedida.
 */
export async function guardaPainelTv() {
  return exigirPapel('admin')
}

async function lerLinha1(): Promise<LinhaConfigTv | null> {
  const { data } = await db().from('toledo_painel_tv').select(CAMPOS_CONFIG_TV).eq('id', 1).maybeSingle()
  return (data as LinhaConfigTv | null) ?? null
}

/**
 * Semeia a linha id=1 quando ela ainda não existe. Só `lerConfigTv` (caminho
 * do ADMIN) chama isto — `resolverCodigoTv` (caminho público) nunca semeia,
 * porque quem resolve um código não pode ser quem cria a configuração que
 * está tentando ler.
 *
 * Sorteia até `MAX_SORTEIOS` vezes se o código bater no UNIQUE — improvável
 * com 31^6 combinações, mas o código é curto DE PROPÓSITO (ver ALFABETO_TV em
 * domain/painel-tv.ts), e "improvável" não é "impossível".
 *
 * 🔴 Se em vez disso for a PK (`id=1`) que bater, o problema é outro: duas
 * requisições concorrentes chegaram vazias na leitura e as duas tentaram
 * semear — outra já venceu a corrida entre o `lerLinha1` e este insert. Não é
 * erro, é a config dela que vale: relemos e devolvemos a que já existe, sem
 * gastar mais uma tentativa de sorteio.
 */
async function semearConfigTv(): Promise<ConfigTvGravada> {
  for (let tentativa = 0; tentativa < MAX_SORTEIOS; tentativa++) {
    const codigo = gerarCodigoTv((teto) => randomInt(teto))
    const { data, error } = await db()
      .from('toledo_painel_tv')
      .insert({
        id: 1,
        codigo,
        publico: false,
        paineis: CONFIG_TV_PADRAO.paineis,
        segundos_por_tela: CONFIG_TV_PADRAO.segundosPorTela,
      })
      .select(CAMPOS_CONFIG_TV)
      .single()

    if (error) {
      if (error.code === '23505') {
        // O `details` do Postgres cita a COLUNA da chave batida — "Key (id)=..."
        // ou "Key (codigo)=..." — é a única forma de saber qual UNIQUE bateu,
        // já que `code` (23505) é o mesmo para as duas.
        if ((error.details ?? '').includes('(id)')) {
          const existente = await lerLinha1()
          if (existente) return paraConfigGravada(existente)
        }
        continue // colisão de código: sorteia de novo
      }
      throw new Error(`Painel TV: não consegui criar a configuração (${error.message}).`)
    }
    if (data) return paraConfigGravada(data as unknown as LinhaConfigTv)
  }
  throw new Error(`Painel TV: não consegui sortear um código único depois de ${MAX_SORTEIOS} tentativas.`)
}

/**
 * Lê a configuração da parede — caminho do ADMIN. Semeia a linha id=1 na
 * primeira chamada de sempre (ver `semearConfigTv`).
 */
export async function lerConfigTv(): Promise<ConfigTvGravada> {
  const linha = await lerLinha1()
  return linha ? paraConfigGravada(linha) : semearConfigTv()
}

/** A linha da configuração como o banco devolve: os dados, ou o erro. */
export interface LeituraConfigTv {
  data: unknown
  error: { message: string } | null
}

async function lerPorCodigo(codigo: string): Promise<LeituraConfigTv> {
  return db().from('toledo_painel_tv').select(CAMPOS_CONFIG_TV).eq('codigo', codigo).maybeSingle()
}

/**
 * Resolve um código digitado no controle da TV — caminho PÚBLICO, sem login.
 *
 * 🔴 Devolve `null` nos TRÊS casos — código torto (`!codigoPlausivel`), linha
 * inexistente e `publico = false` — sempre o MESMO `null`, de propósito. Se
 * "existe mas está desligada" tivesse resposta diferente de "não existe", a
 * rota viraria um oráculo: bater códigos ao acaso até um responder diferente
 * já revelaria que aquele código É real, antes mesmo de o dono ativá-lo.
 *
 * 🔴 ERRO DO BANCO LANÇA, não vira esse `null`. Quem chama lê `null` como
 * "desligaram a parede" — a TV recarrega e cai na tela de não encontrado. Uma
 * oscilação do Supabase não pode apagar a parede da fábrica como se o Kaique
 * tivesse apertado "Desligar": a rota responde 503 (a TV mantém o dado) e a
 * página cai no `error.tsx` (tenta de novo sozinha). O erro não carrega nada
 * do código — a mensagem sai igual para qualquer um que bata.
 *
 * `ler` é injetável só para teste (provar o lançamento sem banco).
 *
 * NUNCA semeia — ver o comentário do topo do arquivo.
 */
export async function resolverCodigoTv(
  codigo: string,
  ler: (codigo: string) => Promise<LeituraConfigTv> = lerPorCodigo,
): Promise<ConfigTvGravada | null> {
  if (!codigoPlausivel(codigo)) return null
  const { data, error } = await ler(codigo)
  if (error) throw new Error(`Painel TV: não consegui ler a configuração da parede (${error.message}).`)
  if (!data) return null
  const linha = data as LinhaConfigTv
  if (linha.publico !== true) return null
  return paraConfigGravada(linha)
}

/**
 * Rate limit de tentativa de código, por IP. Incrementa no BANCO
 * (`toledo_tv_rate_incrementar`, migration 074) para o contador ser atômico
 * entre instâncias serverless concorrentes — um `select` + `update` pelo
 * PostgREST perderia tentativa quando duas requisições do mesmo IP chegassem
 * juntas.
 *
 * 🔴 FAIL-OPEN no erro/exceção: o rate limit existe para atrapalhar varredura
 * de código, mas o banco de rate limit fora do ar não pode ser o motivo de a
 * parede da fábrica apagar. Por isso todo erro deixa passar — e fica
 * registrado no `console.error`, para não virar falha muda.
 */
export async function podePassarTv(ip: string): Promise<boolean> {
  try {
    const { data, error } = await db().rpc('toledo_tv_rate_incrementar', {
      p_ip: ip,
      p_janela: janelaDoRate(Date.now()),
    })
    if (error) {
      console.error('[painel-tv] rate limit falhou, deixando passar:', error.message)
      return true
    }
    return (data as number) <= MAX_POR_JANELA
  } catch (e) {
    console.error('[painel-tv] rate limit lançou exceção, deixando passar:', e)
    return true
  }
}
