/**
 * Monta as linhas que vão para `toledo_rh_marcacoes` a partir da leitura do
 * AFD e do casamento já feito.
 *
 * 🔴 SÓ CASADO GRAVA. NAO_ENCONTRADO e AMBIGUO são exatamente as marcações que
 * a tela mostra como órfãs. Se esta função gravasse mesmo assim, sob algum
 * `funcionario_id` de conveniência, o ponto de uma pessoa entraria na ficha de
 * outra sem nenhuma confirmação real de identidade — o mesmo risco que
 * `casarDocumentos` já recusa ao devolver AMBIGUO em vez de escolher.
 *
 * ⚠️ FUNÇÃO PURA, SEM I/O. É o que permite testar a montagem do payload de
 * gravação sem subir Supabase — quem grava de verdade é `confirmarImportacao`
 * (server action), que chama isto depois de refazer leitura e casamento no
 * servidor.
 */

import type { LeituraAFD } from '@/domain/rh/afd'
import type { Casamento } from '@/domain/rh/casar-funcionarios'

export interface MarcacaoParaGravar {
  funcionario_id: string
  dia: string
  minuto: number
  origem: 'IMPORTADA'
  importacao_id: string
}

interface MarcacaoCasadaUnica {
  funcionarioId: string
  dia: string
  minuto: number
}

/**
 * As marcações CASADAS do arquivo, deduplicadas por funcionário+dia+minuto.
 *
 * 🔴 DEDUP AQUI, NÃO SÓ NO ÍNDICE ÚNICO DO BANCO — achado da revisão final
 * (08/09/2026). Duas marcações IDÊNTICAS no MESMO arquivo (o relógio
 * exportou a mesma batida duas vezes, ou o AFD é cumulativo e uma linha se
 * repete) fariam o banco gravar só a primeira (`ON CONFLICT DO NOTHING` do
 * índice único de `funcionario_id,dia,minuto`) e a segunda virar "já
 * existia" no retorno de `confirmarImportacao` — mentira: ela nunca existiu
 * antes desta importação, é duplicata do MESMO upload. O índice do banco
 * resolve a gravação sem erro, mas quem decide o NÚMERO que a tela mostra é
 * a lista que sai daqui — duas linhas pedindo a mesma marcação só deveriam
 * contar como UM pedido.
 *
 * Fatorada de `marcacoesParaGravar` (08/09/2026) para a PRÉVIA
 * (`previsualizarAFD`, via `contarMarcacoesAGravar`) poder anunciar esse
 * MESMO número antes de gravar — duas implementações do dedupe (uma na
 * prévia, outra na gravação) poderiam divergir e voltar a abrir o buraco de
 * "número que a tela promete" ≠ "número que o banco realmente grava".
 */
function marcacoesCasadasUnicas(leitura: LeituraAFD, casamentos: Casamento[]): MarcacaoCasadaUnica[] {
  // Índice documento → funcionário, só dos CASADO. NAO_ENCONTRADO e AMBIGUO
  // não entram aqui, então nunca aparecem como chave abaixo.
  const funcionarioPorDocumento = new Map<string, string>()
  for (const c of casamentos) {
    if (c.status === 'CASADO' && c.funcionarioId) funcionarioPorDocumento.set(c.documento, c.funcionarioId)
  }

  const vistos = new Set<string>()
  const unicas: MarcacaoCasadaUnica[] = []
  for (const m of leitura.marcacoes) {
    const funcionarioId = funcionarioPorDocumento.get(m.documento)
    // Documento sem funcionário certo (órfã) fica de fora — é o que o resumo
    // da tela conta como `marcacoesOrfas`.
    if (!funcionarioId) continue
    const chave = `${funcionarioId}|${m.dia}|${m.minuto}`
    if (vistos.has(chave)) continue
    vistos.add(chave)
    unicas.push({ funcionarioId, dia: m.dia, minuto: m.minuto })
  }
  return unicas
}

export function marcacoesParaGravar(
  leitura: LeituraAFD,
  casamentos: Casamento[],
  importacaoId: string,
): MarcacaoParaGravar[] {
  return marcacoesCasadasUnicas(leitura, casamentos).map((m) => ({
    funcionario_id: m.funcionarioId,
    dia: m.dia,
    minuto: m.minuto,
    origem: 'IMPORTADA',
    importacao_id: importacaoId,
  }))
}

/**
 * Quantas marcações vão virar linha de verdade no banco, já com o dedupe do
 * arquivo aplicado — usado pela PRÉVIA (`previsualizarAFD`), que precisa
 * deste número ANTES de existir um `importacaoId` (esse só nasce dentro de
 * `confirmarImportacao`, na hora de gravar). Sem isto, a prévia só tinha o
 * `resumo.marcacoesCasadas` bruto de `resumoDoCasamento` — que soma por
 * documento sem olhar duplicata — e prometia mais marcações do que
 * `gravadas + jaExistiam` fechava no card de resultado quando o arquivo trazia
 * a mesma batida duas vezes.
 */
export function contarMarcacoesAGravar(leitura: LeituraAFD, casamentos: Casamento[]): number {
  return marcacoesCasadasUnicas(leitura, casamentos).length
}
