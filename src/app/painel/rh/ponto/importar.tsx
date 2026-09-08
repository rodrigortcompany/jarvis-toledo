'use client'

/**
 * IMPORTAÇÃO DE PONTO (AFD) — o upload com prévia.
 *
 * 🔴 FLUXO DE DOIS PASSOS, NUNCA UM SÓ (Rodrigo, 07/09/2026). Escolher o
 * arquivo só chama `previsualizarAFD` e mostra o que vai acontecer; gravar
 * exige um segundo clique em "Confirmar importação". É a única chance de
 * alguém ver, ANTES de qualquer gravação, que o leiaute foi detectado errado
 * — 07/09 e 09/07 são as duas datas válidas, e ler pela portaria errada não
 * dá erro nenhum — ou que parte das marcações é de gente que não está
 * cadastrada.
 *
 * ⚠️ O CONTEÚDO DECODIFICADO FICA NO ESTADO DO COMPONENTE, NUNCA É RELIDO DO
 * ARQUIVO NO CONFIRMAR. O navegador só enxerga o `File` enquanto o `<input>`
 * mantiver a seleção; guardamos a string já decodificada em ISO-8859-1 assim
 * que o arquivo é escolhido. `confirmarImportacao` recebe essa mesma string e
 * REFAZ leitura e casamento no servidor — o navegador nunca manda o
 * casamento já calculado (ver a nota em `actions.ts`).
 */

import { useState, type ChangeEvent } from 'react'
import { Badge, Btn, Card, Kpi, cls } from '@/components/ui'
import { previsualizarAFD, confirmarImportacao, type PreviaImportacao, type ResultadoImportacao } from './actions'
import type { Casamento } from '@/domain/rh/casar-funcionarios'

const NOME_LEIAUTE: Record<'P671' | 'P1510', string> = {
  P671: 'Portaria 671/2021',
  P1510: 'Portaria 1510/2009',
}

const dataBR = (iso: string) => iso.split('-').reverse().join('/')

export function ImportarAFD() {
  const [previa, setPrevia] = useState<PreviaImportacao | null>(null)
  // A prévia é só leitura (`previsualizarAFD` não grava nada); o conteúdo
  // decodificado é o que o confirmar manda de volta ao servidor.
  const [conteudo, setConteudo] = useState<string | null>(null)
  const [lendo, setLendo] = useState(false)
  // 🔴 NOME PRÓPRIO, NÃO O TEXTO NATIVO DO INPUT. Limpar `e.target.value`
  // abaixo (necessário para poder escolher o MESMO arquivo de novo depois de
  // um erro) também apaga o nome que o navegador mostra ao lado do botão —
  // sem este estado, a tela ficaria dizendo "Nenhum arquivo escolhido"
  // enquanto lê e mostra a prévia de um arquivo que, aos olhos de quem usa,
  // foi escolhido e sumiu.
  const [nomeEscolhido, setNomeEscolhido] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null)
  // 🔴 SÓ PARA A PROMISE REJEITAR — achado da revisão final (08/09/2026).
  // `previsualizarAFD`/`confirmarImportacao` já devolvem `{ ok:false, erro }`
  // quando o SERVIDOR recusa (arquivo inválido, sem permissão) — isso a tela
  // já mostrava. O que faltava era a promise REJEITAR (nunca chegar resposta
  // nenhuma): sem `try/catch`, nem `setLendo(false)` nem `setConfirmando(false)`
  // rodavam (são código depois de um `await` que nunca resolve), e a tela
  // ficava em "Lendo…"/"Importando…" para sempre, sem nada explicar. Mensagem
  // separada dos outros dois erros porque a causa é outra: "não recebi
  // resposta" ≠ "recebi e foi recusado".
  const [erroFalhaServidor, setErroFalhaServidor] = useState<string | null>(null)

  async function selecionarArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    // Limpa o valor do input já aqui: sem isso, escolher DE NOVO o mesmo
    // arquivo (depois de um erro, por exemplo) não dispara `onChange` — o
    // navegador só avisa quando o caminho selecionado muda.
    e.target.value = ''
    if (!arquivo) return

    setResultado(null)
    setPrevia(null)
    setConteudo(null)
    setErroFalhaServidor(null)
    setNomeEscolhido(arquivo.name)
    setLendo(true)

    try {
      // 🔴 ISO-8859-1, IGUAL AO SERVIDOR. Decodificar aqui como UTF-8 corromperia
      // acento no texto e, pior, faria o `conteudo` guardado divergir do que o
      // servidor lê em `previsualizarAFD` — a prévia mostraria uma coisa e a
      // gravação, feita a partir deste texto, seria outra.
      const texto = new TextDecoder('iso-8859-1').decode(await arquivo.arrayBuffer())
      setConteudo(texto)

      const formData = new FormData()
      formData.append('arquivo', arquivo)
      const r = await previsualizarAFD(formData)
      setPrevia(r)
    } catch {
      // Gatilho mais provável: `next.config.ts` não define
      // `experimental.serverActions.bodySizeLimit`, e o default do Next é
      // 1 MB — um AFD com dezenas de milhares de marcações (export cumulativo
      // do relógio) passa disso fácil e a server action rejeita antes de
      // devolver qualquer `{ ok, erro }` estruturado.
      setErroFalhaServidor(
        'Não consegui falar com o servidor para ler este arquivo. Ele pode ser grande demais, ou a conexão caiu — tente de novo, ou um arquivo menor.',
      )
    } finally {
      setLendo(false)
    }
  }

  async function confirmar() {
    if (!previa?.ok || conteudo == null) return
    setConfirmando(true)
    setErroFalhaServidor(null)
    try {
      const r = await confirmarImportacao({ arquivoNome: previa.arquivoNome, conteudo })
      setResultado(r)
    } catch {
      // 🔴 AQUI É PIOR QUE NO PASSO ANTERIOR: esta chamada GRAVA. Se a promise
      // rejeitar depois que o servidor já escreveu (a resposta que não voltou,
      // não a gravação que não aconteceu), a tela travada em "Importando…"
      // não diria se a marcação entrou no banco ou não — por isso a mensagem
      // manda CONFERIR em vez de afirmar qualquer um dos dois lados.
      setErroFalhaServidor(
        'Não recebi confirmação do servidor sobre esta importação — ela pode ter acontecido ou não. Confira a lista de importações antes de subir o arquivo de novo.',
      )
    } finally {
      setConfirmando(false)
    }
  }

  function novoArquivo() {
    setPrevia(null)
    setConteudo(null)
    setResultado(null)
    setNomeEscolhido(null)
    setErroFalhaServidor(null)
  }

  const naoCasados = previa?.casamentos.filter((c) => c.status !== 'CASADO') ?? []
  // Desabilitado por padrão — só libera com uma prévia válida que tenha ao
  // menos um casamento, e nunca depois que a importação já rodou (evita
  // clique duplo tentando confirmar de novo o mesmo resultado).
  const podeConfirmar = !!previa?.ok && previa.resumo.podeImportar && !confirmando && !resultado

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Arquivo AFD do relógio de ponto</span>
          <input
            type="file"
            accept=".txt,.afd,.rep,.dat"
            onChange={selecionarArquivo}
            disabled={lendo || confirmando}
            className={cls(
              'block w-full text-sm text-grafite',
              'file:mr-3 file:rounded-lg file:border-0 file:bg-verde file:px-3.5 file:py-2',
              'file:text-sm file:font-semibold file:text-white hover:file:bg-verde-escuro',
              'disabled:opacity-50',
            )}
          />
        </label>
        {nomeEscolhido && (
          <p className="mt-2 text-sm text-grafite/80">
            {lendo ? 'Lendo ' : 'Arquivo: '}
            <strong className="text-grafite">{nomeEscolhido}</strong>
            {lendo && '…'}
          </p>
        )}
      </Card>

      {/* Distinto do card de `previa.erro`/`resultado.erro` abaixo: aquele é o
          SERVIDOR respondendo "recusei" (arquivo inválido, sem permissão);
          este é a promise nunca voltar com resposta nenhuma. */}
      {erroFalhaServidor && (
        <Card className="border-l-4 border-l-perigo p-4">
          <p className="text-sm font-semibold text-perigo">{erroFalhaServidor}</p>
        </Card>
      )}

      {previa && !previa.ok && (
        <Card className="border-l-4 border-l-perigo p-4">
          <p className="text-sm font-semibold text-perigo">{previa.erro}</p>
        </Card>
      )}

      {previa?.ok && !resultado && (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              {/* 🔴 O LEIAUTE POR EXTENSO É A DEFESA CONTRA DATA TROCADA — ver a
                  nota no topo do arquivo. Mostrar só "P671" não diria nada a
                  quem não decorou o número da portaria. */}
              <Badge v="verde">{NOME_LEIAUTE[previa.leiaute!]}</Badge>
              <span className="text-sm text-grafite/80">
                identificação por <strong className="text-grafite">{previa.tipoDocumento}</strong>
              </span>
            </div>
            <p className="mt-2 text-sm text-grafite/80">
              Período do arquivo:{' '}
              {previa.primeiroDia && previa.ultimoDia ? (
                <strong className="text-grafite">
                  {dataBR(previa.primeiroDia)} a {dataBR(previa.ultimoDia)}
                </strong>
              ) : (
                '—'
              )}
            </p>
          </Card>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi titulo="Pessoas no arquivo" valor={String(previa.casamentos.length)} />
            <Kpi titulo="Casadas" valor={String(previa.resumo.casados)} v="verde" />
            <Kpi
              titulo="Não encontradas"
              valor={String(previa.resumo.naoEncontrados)}
              v={previa.resumo.naoEncontrados > 0 ? 'amarelo' : 'cinza'}
            />
            <Kpi
              titulo="Ambíguas"
              valor={String(previa.resumo.ambiguos)}
              v={previa.resumo.ambiguos > 0 ? 'vermelho' : 'cinza'}
            />
          </div>

          {/* Nominal, não agregado: quem lê precisa saber QUEM ficou de fora,
              não só quantos — por isso cada documento vira uma linha. */}
          {naoCasados.length > 0 && (
            <Card className="p-0">
              <div className="border-b border-gray-100 px-4 py-2.5">
                <p className="text-sm font-semibold text-grafite">
                  {naoCasados.length === 1 ? '1 documento ficou' : `${naoCasados.length} documentos ficaram`} de fora
                </p>
              </div>
              <ul className="divide-y divide-gray-100">
                {naoCasados.map((c) => (
                  <LinhaNaoCasado key={c.documento} c={c} />
                ))}
              </ul>
            </Card>
          )}

          {previa.problemas.length > 0 && (
            <Card className="border-l-4 border-l-amber-500 p-4">
              <p className="text-sm font-semibold text-amber-900">
                O leitor encontrou {previa.problemas.length === 1 ? '1 problema' : `${previa.problemas.length} problemas`}{' '}
                no arquivo
              </p>
              <ul className="mt-1.5 space-y-0.5 text-sm text-grafite/80">
                {previa.problemas.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </Card>
          )}

          <div className="flex items-center justify-between gap-3">
            {/* 🔴 `marcacoesAGravar` (deduplicado), NÃO `resumo.marcacoesCasadas`
                (bruto) — achado da revisão final (08/09/2026). O bruto soma por
                documento sem olhar duplicata; com o arquivo repetindo a mesma
                batida, ele prometia mais linha do que o card de resultado
                (`gravadas + jaExistiam`) fechava depois, sem nada explicar a
                diferença. Avisar aqui QUANTAS eram duplicata do próprio
                arquivo fecha os dois números sem esconder o desconto. */}
            <p className="text-[11px] leading-snug text-gray-400">
              {previa.resumo.podeImportar
                ? `${previa.marcacoesAGravar} marcações serão gravadas${
                    previa.marcacoesDuplicadas > 0
                      ? ` (${previa.marcacoesDuplicadas} ${previa.marcacoesDuplicadas === 1 ? 'era duplicata' : 'eram duplicatas'} da mesma batida dentro do próprio arquivo e contam uma vez só)`
                      : ''
                  }. ${previa.resumo.marcacoesOrfas} ficam de fora, dos documentos acima.`
                : 'Nenhum documento do arquivo bate com o cadastro — não há o que importar.'}
            </p>
            <Btn type="button" onClick={confirmar} disabled={!podeConfirmar} className="shrink-0">
              {confirmando ? 'Importando…' : 'Confirmar importação'}
            </Btn>
          </div>
        </>
      )}

      {resultado && (
        <>
          {/* Banner e KPIs são blocos IRMÃOS, nunca um dentro do outro — DESIGN.md
              proíbe card-dentro-de-card; a mesma separação já vale para a prévia
              acima (leiaute num Card, números num grid à parte). */}
          <Card className={cls('p-4', resultado.erro ? 'border-l-4 border-l-perigo' : 'border-l-4 border-l-verde')}>
            {resultado.erro ? (
              <p className="text-sm font-semibold text-perigo">{resultado.erro}</p>
            ) : (
              <p className="text-sm font-semibold text-verde-escuro">Importação concluída.</p>
            )}
          </Card>
          <div className="grid grid-cols-3 gap-3">
            <Kpi titulo="Gravadas" valor={String(resultado.gravadas)} v={resultado.gravadas > 0 ? 'verde' : 'cinza'} />
            <Kpi titulo="Já existiam" valor={String(resultado.jaExistiam)} />
            <Kpi
              titulo="Órfãs"
              valor={String(resultado.orfas)}
              v={resultado.orfas > 0 ? 'amarelo' : 'cinza'}
            />
          </div>
          <div className="flex justify-end">
            <Btn type="button" variante="fantasma" onClick={novoArquivo}>
              Importar outro arquivo
            </Btn>
          </div>
        </>
      )}
    </div>
  )
}

function LinhaNaoCasado({ c }: { c: Casamento }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
      <div>
        <span className="font-mono text-grafite">{c.documento}</span>
        {c.status === 'AMBIGUO' && c.candidatos.length > 0 && (
          <span className="ml-2 text-[11px] text-gray-400">bate com {c.candidatos.map((cand) => cand.nome).join(', ')}</span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs tabular-nums text-gray-500">
          {c.marcacoes} {c.marcacoes === 1 ? 'marcação' : 'marcações'}
        </span>
        <Badge v={c.status === 'AMBIGUO' ? 'vermelho' : 'amarelo'}>
          {c.status === 'AMBIGUO' ? 'ambíguo' : 'não encontrado'}
        </Badge>
      </div>
    </li>
  )
}
