/**
 * FUNIL AGREGADO — "quantos negócios e quanto valem em cada etapa", uma conta só.
 *
 * Antes havia DUAS cópias dela: `dashboardComercial` (a home, "Funil por etapa")
 * somava por etapa com `somar`, e `saudeDoFunil` (o bloco do dashboard
 * comercial) somava com a própria soma. Davam o mesmo número por coincidência de
 * implementação. A parede seria a terceira; em vez disso, as três passam por
 * `saudeDoFunil`, e este arquivo só decide QUAIS etapas entram e com que nome.
 *
 * O funil é FOTO de agora: conta onde o negócio está, sem olhar data. Por isso
 * o período do mês não entra nesta conta.
 */

import { ETAPAS } from '@/domain/crm'
import { etapasAbertasDoFunil } from '@/domain/etapas-funil'
import { saudeDoFunil } from '@/domain/painel-comercial'

export interface LinhaNegocioFunil {
  etapa: string
  valor_estimado: number | string | null
}

/** Uma etapa a desenhar: a chave que casa com `toledo_negocios.etapa` e o nome da tela. */
export interface EtapaDoFunil {
  chave: string
  rotulo: string
}

/** A mesma forma que `dashboardComercial` sempre devolveu em `funil`. */
export interface EtapaAgregada {
  valor_etapa: string
  etapa: string
  n: number
  valor: number
}

/** Etapa como vem de `toledo_etapas_funil`. */
export interface EtapaConfiguradaFunil extends EtapaDoFunil {
  ordem: number
  ativo: boolean
  sistema: boolean
}

/**
 * As etapas de `dashboardComercial`: as do CÓDIGO, com Ganho e sem Perdido.
 *
 * ⚠️ Ignora a tela de Etapas (ordem, nome, ativa) — é o comportamento de sempre
 * da home, mantido aqui sem mudança. Quem segue a configuração é `funilAberto`.
 */
export const ETAPAS_DO_DASHBOARD_COMERCIAL: EtapaDoFunil[] = ETAPAS.filter((e) => e.valor !== 'PERDIDO').map((e) => ({
  chave: e.valor,
  rotulo: e.rotulo,
}))

/** Quando a tabela de etapas está vazia: as abertas do código, como o board do CRM faz. */
const ETAPAS_ABERTAS_DO_CODIGO: EtapaDoFunil[] = ETAPAS.filter((e) => e.valor !== 'VENDIDO' && e.valor !== 'PERDIDO').map(
  (e) => ({ chave: e.valor, rotulo: e.rotulo }),
)

/** Quantos e quanto em cada etapa pedida, na ordem pedida. Etapa sem negócio sai com zero. */
export function agregarFunil(negocios: LinhaNegocioFunil[], etapas: EtapaDoFunil[]): EtapaAgregada[] {
  const saude = saudeDoFunil(negocios, etapas.map((e) => e.chave))
  return etapas.map((e, i) => ({ valor_etapa: e.chave, etapa: e.rotulo, n: saude[i].negocios, valor: saude[i].valor }))
}

/**
 * O FUNIL ABERTO como a equipe o configurou: etapas ativas que não são de
 * sistema, na ordem e com o nome da tela de Etapas — o mesmo recorte do bloco
 * de funil do dashboard comercial e das colunas do board do CRM.
 *
 * 🔴 NÃO usa as etapas do código quando há configuração. Em 13/09/2026 a
 * configuração tinha PROSPECTANDO e FECHAMENTO desligadas e BRIEFING renomeada
 * para "Conversando/Prospectando": com as do código, a parede mostraria duas
 * colunas que não existem no board, com nomes que ninguém da equipe usa.
 *
 * 🔴 Sem nenhuma etapa aberta configurada (tabela vazia), cai nas etapas do
 * código. Configuração que FALHOU ao ler não pode chegar aqui como lista vazia
 * — quem lê tem que lançar (`linhasOuFalha`), senão a falha vira o fallback.
 */
export function funilAberto(negocios: LinhaNegocioFunil[], configuradas: EtapaConfiguradaFunil[]): EtapaAgregada[] {
  const abertas = etapasAbertasDoFunil(configuradas)
  const etapas = abertas.length > 0 ? abertas.map((e) => ({ chave: e.chave, rotulo: e.rotulo })) : ETAPAS_ABERTAS_DO_CODIGO
  return agregarFunil(negocios, etapas)
}
