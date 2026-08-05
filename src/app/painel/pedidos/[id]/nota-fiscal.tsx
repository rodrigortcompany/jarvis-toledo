'use client'

/**
 * NOTA FISCAL DO PEDIDO — digitar o número de uma nota emitida fora do sistema.
 *
 * Rodrigo (04/08/2026): "Sim, em breve vai tirar NF pelo sistema (pode ir
 * deixando pronto tbm), com chave api e tudo certinho."
 *
 * Hoje a nota sai no emissor da contabilidade. O que dói é o depois: achar o
 * pedido pela NF e saber o que ainda não foi faturado. Este bloco resolve isso
 * sem fingir que emite nada.
 *
 * ⚠️ Client component por um motivo só: COLAR A CHAVE PREENCHE número e série.
 * A chave de 44 dígitos carrega os dois, e digitar de novo o que já está ali é
 * onde nasce a divergência entre a chave e o número.
 */

import { useState } from 'react'
import { Card, Input, Label } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { dadosDaChave, limparChave, ROTULO_NF, validarChaveNF, type StatusNF } from '@/domain/nota-fiscal'
import { registrarNotaFiscal, removerNotaFiscal } from '@/app/painel/pedidos/actions'

export interface NotaFiscalProps {
  pedidoId: string
  nome: string
  nf: {
    numero: string | null
    serie: string | null
    chave: string | null
    emitida_em: string | null
    status: StatusNF
  }
  /** Só financeiro/admin lançam nota — os demais leem. */
  podeEditar: boolean
  /** `false` = venda fechada sem papel; não existe nota para lançar. */
  comNf: boolean
  /** Enquanto é orçamento não há o que faturar. */
  liberado: boolean
}

function fmtChave(c: string): string {
  return c.replace(/(.{4})/g, '$1 ').trim()
}

export default function NotaFiscal({ pedidoId, nome, nf, podeEditar, comNf, liberado }: NotaFiscalProps) {
  const [chave, setChave] = useState('')
  const [numero, setNumero] = useState('')
  const [serie, setSerie] = useState('')
  const [dica, setDica] = useState<string | null>(null)

  const temNota = Boolean(nf.numero)

  /**
   * A chave manda: assim que estiver completa e válida, número e série passam a
   * sair dela e os campos ficam só como confirmação visual.
   */
  function aoDigitarChave(bruto: string) {
    setChave(bruto)
    const limpa = limparChave(bruto)
    if (limpa.length < 44) {
      setDica(limpa.length > 0 ? `${limpa.length} de 44 dígitos` : null)
      return
    }
    const v = validarChaveNF(limpa)
    if (!v.ok) {
      setDica(v.motivo)
      return
    }
    const d = dadosDaChave(v.chave)!
    setNumero(d.numero)
    setSerie(d.serie)
    setDica(`Nota ${d.numero}, série ${d.serie} — preenchido pela chave.`)
  }

  // ─── Venda sem papel: não existe nota, e a tela diz isso ───────────────────
  if (!comNf) {
    return (
      <Card className="p-4">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">Nota fiscal</h2>
        <p className="text-sm text-gray-500">
          Esta venda foi fechada <strong>sem papel</strong> — não há nota para lançar. Se saiu nota, corrija a tabela de
          preço no orçamento antes.
        </p>
      </Card>
    )
  }

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Nota fiscal</h2>
        {temNota && (
          <span className="rounded-full bg-verde-claro px-2.5 py-0.5 text-[11px] font-bold text-verde-escuro">
            {ROTULO_NF[nf.status]}
          </span>
        )}
      </div>

      {temNota ? (
        <div className="space-y-2 text-sm">
          <p className="text-gray-800">
            <span className="text-gray-500">Número:</span>{' '}
            <strong className="text-base">{nf.numero}</strong>
            {nf.serie && <span className="text-gray-500"> · série {nf.serie}</span>}
          </p>
          {nf.emitida_em && (
            <p className="text-gray-600">
              <span className="text-gray-500">Emitida em:</span>{' '}
              {new Date(nf.emitida_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
            </p>
          )}
          {nf.chave && (
            <p className="break-all font-mono text-[11px] leading-relaxed text-gray-500">{fmtChave(nf.chave)}</p>
          )}
          {podeEditar && nf.status === 'MANUAL' && (
            <form action={removerNotaFiscal} className="pt-1">
              <input type="hidden" name="pedido_id" value={pedidoId} />
              <BtnSubmit variante="fantasma" className="!py-1 text-xs" pendingText="Removendo…">
                Remover nota
              </BtnSubmit>
            </form>
          )}
        </div>
      ) : !liberado ? (
        <p className="text-sm text-gray-500">
          {nome} ainda é orçamento. A nota entra depois que o financeiro liberar o pedido.
        </p>
      ) : !podeEditar ? (
        <p className="text-sm text-gray-500">Sem nota lançada. O financeiro é quem registra.</p>
      ) : (
        <form action={registrarNotaFiscal} className="space-y-3">
          <input type="hidden" name="pedido_id" value={pedidoId} />

          <label className="block">
            <Label>Chave de acesso (44 dígitos)</Label>
            <Input
              name="chave"
              value={chave}
              onChange={(e) => aoDigitarChave(e.target.value)}
              placeholder="Cole a chave da DANFE — preenche número e série sozinho"
              inputMode="numeric"
              autoComplete="off"
              className="font-mono text-xs"
            />
            {dica && <p className="mt-1 text-xs text-gray-500">{dica}</p>}
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 block">
              <Label>Número da nota</Label>
              <Input
                name="numero"
                value={numero}
                onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))}
                inputMode="numeric"
                autoComplete="off"
              />
            </label>
            <label className="block">
              <Label>Série</Label>
              <Input
                name="serie"
                value={serie}
                onChange={(e) => setSerie(e.target.value.replace(/\D/g, ''))}
                inputMode="numeric"
                autoComplete="off"
              />
            </label>
          </div>

          <label className="block">
            <Label>Emitida em</Label>
            {/* Sem `defaultValue` de hoje: data chutada vira dado errado no
                relatório do contador. Vazio = "hoje" só quando ninguém informar,
                e isso o servidor decide, não a tela. */}
            <Input type="date" name="emitida_em" />
          </label>

          <div className="flex justify-end">
            <BtnSubmit pendingText="Gravando…">Lançar nota</BtnSubmit>
          </div>

          <p className="text-[11px] leading-relaxed text-gray-400">
            Registro do que já foi emitido no sistema da contabilidade. O Toledo OS ainda não emite — quando emitir, a
            nota aparece aqui como <strong>Autorizada</strong>, com protocolo.
          </p>
        </form>
      )}
    </Card>
  )
}
