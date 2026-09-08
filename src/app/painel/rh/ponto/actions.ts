'use server'

// IMPORTAÇÃO DE PONTO (AFD) — pré-visualizar e confirmar.
//
// Rodrigo, 07/09/2026: o relógio de ponto exporta o arquivo; esta tela SOBE o
// arquivo, mostra o que vai acontecer e só grava com confirmação explícita.
//
// 🔴 `confirmarImportacao` REFAZ leitura e casamento no servidor a partir do
// conteúdo bruto — nunca recebe a lista de marcações ou de casamentos já
// prontos. Se aceitasse o resultado calculado no navegador, bastaria editar o
// payload do request para "casar" a própria marcação com o funcionário de
// escolha de quem enviou — o servidor tem que refazer a conta, não confiar
// nela.

import { revalidatePath } from 'next/cache'
import { AcessoNegado, auditar, db } from '@/lib/data'
import { funcionarios, guardaRh, type FuncionarioRow } from '@/app/painel/rh/shared'
import { lerAFD, type Leiaute, type MarcacaoLida, type TipoDocumento } from '@/domain/rh/afd'
import { casarDocumentos, resumoDoCasamento, type Casamento, type PessoaDoCadastro } from '@/domain/rh/casar-funcionarios'
import { contarMarcacoesAGravar, marcacoesParaGravar } from '@/domain/rh/marcacoes-para-gravar'

export interface PreviaImportacao {
  ok: boolean
  erro?: string
  arquivoNome: string
  leiaute: Leiaute | null
  tipoDocumento: TipoDocumento | null
  primeiroDia: string | null
  ultimoDia: string | null
  totalMarcacoes: number
  casamentos: Casamento[]
  resumo: ReturnType<typeof resumoDoCasamento>
  /**
   * Quantas marcações CASADAS vão de fato virar linha no banco.
   *
   * 🔴 NÃO É `resumo.marcacoesCasadas` — achado da revisão final (08/09/2026).
   * Aquele número é bruto (soma `c.marcacoes` por documento) e não sabe de
   * duplicata; este vem do MESMO dedupe que `marcacoesParaGravar` usa para
   * gravar (`contarMarcacoesAGravar`), então é o número que
   * `gravadas + jaExistiam` do card de resultado sempre fecha — mesmo com o
   * arquivo trazendo a mesma batida duas vezes.
   */
  marcacoesAGravar: number
  /** `resumo.marcacoesCasadas - marcacoesAGravar` — repetição da MESMA marcação DENTRO do arquivo enviado agora, não "já existia no banco" (isso só se sabe depois de confirmar, em `resultado.jaExistiam`). */
  marcacoesDuplicadas: number
  problemas: string[]
}

export interface ResultadoImportacao {
  ok: boolean
  /** Ausente só quando `ok` é `true` e não sobrou nada a explicar. */
  erro?: string
  gravadas: number
  jaExistiam: number
  orfas: number
  importacaoId: string | null
}

/**
 * Quantas marcações do arquivo pertencem a cada documento.
 *
 * `casarDocumentos` pede um `Map<documento, quantidade>`; `lerAFD` só devolve
 * o `Set` dos documentos distintos (ele não conta, só lista quem apareceu) —
 * a contagem é feita aqui, a partir das marcações uma a uma.
 */
function contarPorDocumento(marcacoes: MarcacaoLida[]): Map<string, number> {
  const mapa = new Map<string, number>()
  for (const m of marcacoes) mapa.set(m.documento, (mapa.get(m.documento) ?? 0) + 1)
  return mapa
}

function paraCadastro(fs: FuncionarioRow[]): PessoaDoCadastro[] {
  return fs.map((f) => ({ id: f.id, nome: f.nome, cpf: f.cpf, matricula: f.matricula }))
}

/**
 * O cadastro para casar contra o arquivo.
 *
 * ⚠️ SÓ ATIVO, POR ORA — é o mesmo default usado no resto do sistema (ex.:
 * `rh/page.tsx`). Ponto de gente desligada no meio do mês existe de verdade
 * (o AFD pode trazer marcação de um período em que a pessoa ainda trabalhava
 * aqui) e viraria NAO_ENCONTRADO por engano com este default — mas incluir
 * inativo é decisão de política que muda comportamento além do pedido nesta
 * task, e fica pendente de confirmação com o Rodrigo antes de mudar aqui.
 */
async function cadastroParaCasar(): Promise<PessoaDoCadastro[]> {
  return paraCadastro(await funcionarios())
}

function previaComErro(erro: string, arquivoNome: string): PreviaImportacao {
  return {
    ok: false,
    erro,
    arquivoNome,
    leiaute: null,
    tipoDocumento: null,
    primeiroDia: null,
    ultimoDia: null,
    totalMarcacoes: 0,
    casamentos: [],
    resumo: resumoDoCasamento([]),
    marcacoesAGravar: 0,
    marcacoesDuplicadas: 0,
    problemas: [],
  }
}

/** Mensagem de acesso negado só quando é isso — qualquer outro erro no guard não deve aparecer como se fosse permissão. */
function mensagemDoGuard(e: unknown): string {
  return e instanceof AcessoNegado ? e.message : 'Sem permissão para importar ponto.'
}

export async function previsualizarAFD(formData: FormData): Promise<PreviaImportacao> {
  try {
    await guardaRh()
  } catch (e) {
    return previaComErro(mensagemDoGuard(e), '')
  }

  const arquivo = formData.get('arquivo')
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    // Sem arquivo, ou arquivo vazio: nunca uma prévia vazia com cara de
    // sucesso — a tela precisa saber que nada foi lido.
    return previaComErro('Selecione um arquivo AFD.', arquivo instanceof File ? arquivo.name : '')
  }

  // 🔴 ISO-8859-1, NUNCA UTF-8. O anexo do AFD é posicional e usa este
  // encoding; ler como UTF-8 corrompe acento no nome do empregador e, pior,
  // pode DESLOCAR a posição de bytes numa linha com caractere acentuado — e o
  // parser fatia por posição fixa, então o deslocamento vira dado errado sem
  // erro nenhum.
  const conteudo = new TextDecoder('iso-8859-1').decode(await arquivo.arrayBuffer())

  const leitura = lerAFD(conteudo)
  if (!leitura.leiaute || !leitura.tipoDocumento) {
    return previaComErro(
      leitura.problemas[0] ?? 'Não reconheci este arquivo como AFD (nem Portaria 671, nem 1510).',
      arquivo.name,
    )
  }

  const casamentos = casarDocumentos({
    documentos: contarPorDocumento(leitura.marcacoes),
    cadastro: await cadastroParaCasar(),
    tipoDocumento: leitura.tipoDocumento,
  })
  const resumo = resumoDoCasamento(casamentos)
  const marcacoesAGravar = contarMarcacoesAGravar(leitura, casamentos)

  return {
    ok: true,
    arquivoNome: arquivo.name,
    leiaute: leitura.leiaute,
    tipoDocumento: leitura.tipoDocumento,
    primeiroDia: leitura.primeiroDia,
    ultimoDia: leitura.ultimoDia,
    totalMarcacoes: leitura.marcacoes.length,
    casamentos,
    resumo,
    marcacoesAGravar,
    // Nunca negativo: `contarMarcacoesAGravar` é subconjunto de
    // `resumo.marcacoesCasadas` (o mesmo filtro CASADO, só que deduplicado).
    marcacoesDuplicadas: resumo.marcacoesCasadas - marcacoesAGravar,
    problemas: leitura.problemas,
  }
}

export async function confirmarImportacao(payload: {
  arquivoNome: string
  conteudo: string
}): Promise<ResultadoImportacao> {
  let usuarioId: string
  try {
    usuarioId = (await guardaRh()).perfil.user_id
  } catch (e) {
    return { ok: false, erro: mensagemDoGuard(e), gravadas: 0, jaExistiam: 0, orfas: 0, importacaoId: null }
  }

  const leitura = lerAFD(payload.conteudo)
  if (!leitura.leiaute || !leitura.tipoDocumento) {
    // Nada é gravado nem registrado como importação: um arquivo que não é AFD
    // não é uma carga que aconteceu, é uma tentativa que nem chegou a começar
    // — mesmo critério do `previsualizarAFD`.
    return {
      ok: false,
      erro: leitura.problemas[0] ?? 'Não reconheci este arquivo como AFD (nem Portaria 671, nem 1510).',
      gravadas: 0,
      jaExistiam: 0,
      orfas: 0,
      importacaoId: null,
    }
  }

  const casamentos = casarDocumentos({
    documentos: contarPorDocumento(leitura.marcacoes),
    cadastro: await cadastroParaCasar(),
    tipoDocumento: leitura.tipoDocumento,
  })
  const resumo = resumoDoCasamento(casamentos)

  const importacaoId = globalThis.crypto.randomUUID()
  const linhas = marcacoesParaGravar(leitura, casamentos, importacaoId)

  // 🔴 A LINHA-MÃE NASCE ANTES DAS MARCAÇÕES, NUNCA DEPOIS.
  // `toledo_rh_marcacoes.importacao_id` tem FK para `toledo_rh_importacoes(id)`
  // (migration 072) — gravar a marcação primeiro faria o INSERT falhar contra
  // uma linha-mãe que ainda não existe. `marcacoes_gravadas` nasce 0 porque o
  // número real só existe depois do upsert lá embaixo; é atualizado ali.
  const { error: erroImportacao } = await db()
    .from('toledo_rh_importacoes')
    .insert({
      id: importacaoId,
      arquivo_nome: payload.arquivoNome,
      leiaute: leitura.leiaute,
      primeiro_dia: leitura.primeiroDia,
      ultimo_dia: leitura.ultimoDia,
      marcacoes_lidas: leitura.marcacoes.length,
      marcacoes_gravadas: 0,
      marcacoes_orfas: resumo.marcacoesOrfas,
      problemas: leitura.problemas,
      importado_por: usuarioId,
    })
  if (erroImportacao) {
    return {
      ok: false,
      erro: `Erro ao registrar a importação: ${erroImportacao.message}`,
      gravadas: 0,
      jaExistiam: 0,
      orfas: resumo.marcacoesOrfas,
      importacaoId: null,
    }
  }

  let gravadas = 0
  if (linhas.length > 0) {
    // 🔴 IDEMPOTENTE PELO ÍNDICE, NÃO PELA APLICAÇÃO. `ignoreDuplicates` vira
    // `ON CONFLICT (funcionario_id,dia,minuto) DO NOTHING` — o índice único da
    // migration 072 é quem garante que subir o MESMO arquivo de novo não
    // duplica marcação nenhuma; aqui só evitamos que isso apareça como erro
    // na tela.
    //
    // 🔴 SEM `.select()` DE PROPÓSITO — achado da revisão final (08/09/2026).
    // O PostgREST deste projeto CORTA qualquer resposta em 1.000 linhas
    // (testado direto contra o Supabase do Toledo: 1.500 linhas reais numa
    // tabela devolveram `content-range: 0-999/1500` — ver
    // `fix-final-report.md`). Um mês com ~20 funcionários passa de 1.700
    // marcações na primeira importação: se `gravadas` viesse do tamanho do
    // ECO do `upsert().select('id')`, sobrariam ~700 linhas gravadas de
    // verdade contadas como "já existiam" — o mesmo defeito do incidente do
    // RastreIA (R$502k contra R$1.029k real), só que aqui na trilha de
    // auditoria e no contador de importação em vez de faturamento.
    const { error } = await db()
      .from('toledo_rh_marcacoes')
      .upsert(linhas, { onConflict: 'funcionario_id,dia,minuto', ignoreDuplicates: true })

    if (error) {
      // A linha-mãe já existe (com 0 gravadas) — fica como registro de que a
      // tentativa aconteceu e falhou, em vez de sumir sem rastro.
      return {
        ok: false,
        erro: `Erro ao gravar as marcações: ${error.message}`,
        gravadas: 0,
        jaExistiam: 0,
        orfas: resumo.marcacoesOrfas,
        importacaoId,
      }
    }

    // CONTAR NO BANCO, NUNCA PELO ECO DO POSTGREST. Filtrar por
    // `importacao_id` (só esta importação) é seguro porque `ON CONFLICT DO
    // NOTHING` nunca reescreve o `importacao_id` de uma linha que já existia
    // de um upload anterior — só a linha REALMENTE inserida agora carrega
    // este id.
    const { count, error: erroContagem } = await db()
      .from('toledo_rh_marcacoes')
      .select('id', { count: 'exact', head: true })
      .eq('importacao_id', importacaoId)

    if (erroContagem) {
      // A gravação em si já rodou (chegamos aqui sem erro do upsert) — o que
      // falhou foi só CONTAR o resultado. Não inventamos um número: a tela
      // avisa que a importação pode ter funcionado, mas o card não confirma.
      return {
        ok: false,
        erro: `As marcações podem ter sido gravadas, mas não consegui confirmar quantas: ${erroContagem.message}`,
        gravadas: 0,
        jaExistiam: 0,
        orfas: resumo.marcacoesOrfas,
        importacaoId,
      }
    }
    gravadas = count ?? 0
  }
  // O que foi enviado e não está contado como gravado bateu no `DO NOTHING`:
  // já existia (mesmo funcionário, dia e minuto de uma importação anterior).
  // `linhas` já vem sem duplicata interna (`marcacoesParaGravar` dedupa por
  // funcionario_id+dia+minuto) — sem isso, uma duplicata do PRÓPRIO arquivo
  // também cairia aqui como "já existia" sem nunca ter existido antes.
  const jaExistiam = linhas.length - gravadas

  if (gravadas > 0) {
    const { error: erroContador } = await db()
      .from('toledo_rh_importacoes')
      .update({ marcacoes_gravadas: gravadas })
      .eq('id', importacaoId)
    // As marcações já estão gravadas de verdade — não vale derrubar uma
    // importação que já aconteceu porque só o CONTADOR do histórico falhou
    // em atualizar. Fica registrado para quem for investigar depois.
    if (erroContador) console.error('[rh-ponto] falha ao atualizar marcacoes_gravadas:', erroContador.message)
  }

  await auditar({
    usuario_id: usuarioId,
    acao: 'rh.ponto.importar',
    entidade: 'toledo_rh_importacoes',
    entidade_id: importacaoId,
    depois: {
      arquivoNome: payload.arquivoNome,
      leiaute: leitura.leiaute,
      gravadas,
      jaExistiam,
      orfas: resumo.marcacoesOrfas,
    },
  })

  revalidatePath('/painel/rh/ponto')

  return {
    ok: resumo.podeImportar,
    // `podeImportar` falso quer dizer ZERO casado — o arquivo é um AFD válido,
    // mas ninguém nele bate com o cadastro. A linha em `toledo_rh_importacoes`
    // já registrou a tentativa; o retorno só explica por que nada foi gravado.
    erro: resumo.podeImportar ? undefined : 'Nenhum funcionário do arquivo foi reconhecido no cadastro — nada foi gravado.',
    gravadas,
    jaExistiam,
    orfas: resumo.marcacoesOrfas,
    importacaoId,
  }
}
