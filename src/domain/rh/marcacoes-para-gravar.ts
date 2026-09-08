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

export function marcacoesParaGravar(
  leitura: LeituraAFD,
  casamentos: Casamento[],
  importacaoId: string,
): MarcacaoParaGravar[] {
  // Índice documento → funcionário, só dos CASADO. NAO_ENCONTRADO e AMBIGUO
  // não entram aqui, então nunca aparecem como chave abaixo.
  const funcionarioPorDocumento = new Map<string, string>()
  for (const c of casamentos) {
    if (c.status === 'CASADO' && c.funcionarioId) funcionarioPorDocumento.set(c.documento, c.funcionarioId)
  }

  // 🔴 DEDUP AQUI, NÃO SÓ NO ÍNDICE ÚNICO DO BANCO — achado da revisão final
  // (08/09/2026). Duas marcações IDÊNTICAS no MESMO arquivo (o relógio
  // exportou a mesma batida duas vezes, ou o AFD é cumulativo e uma linha se
  // repete) fariam o banco gravar só a primeira (`ON CONFLICT DO NOTHING` do
  // índice único de `funcionario_id,dia,minuto`) e a segunda virar "já
  // existia" no retorno de `confirmarImportacao` — mentira: ela nunca existiu
  // antes desta importação, é duplicata do MESMO upload. O índice do banco
  // resolve a gravação sem erro, mas quem decide o NÚMERO que a tela mostra é
  // a lista que sai daqui — duas linhas pedindo a mesma marcação só deveriam
  // contar como UM pedido.
  const vistos = new Set<string>()
  const linhas: MarcacaoParaGravar[] = []
  for (const m of leitura.marcacoes) {
    const funcionarioId = funcionarioPorDocumento.get(m.documento)
    // Documento sem funcionário certo (órfã) fica de fora — é o que o resumo
    // da tela conta como `marcacoesOrfas`.
    if (!funcionarioId) continue
    const chave = `${funcionarioId}|${m.dia}|${m.minuto}`
    if (vistos.has(chave)) continue
    vistos.add(chave)
    linhas.push({
      funcionario_id: funcionarioId,
      dia: m.dia,
      minuto: m.minuto,
      origem: 'IMPORTADA',
      importacao_id: importacaoId,
    })
  }
  return linhas
}
