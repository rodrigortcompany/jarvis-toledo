'use client'

// PAINEL TV — o formulário que o Kaique usa para decidir o que a fábrica vê.
//
// Três peças que valem a pena separar, porque cada uma tem sua própria forma
// de dar errado:
// 1. Quais painéis giram e em que ordem (`salvarPainelTv`) — estado local
//    porque reordenar é um monte de cliques antes de haver algo pra salvar.
// 2. Ligar/desligar a parede (`alternarParedeTv`) — um clique, sem estado
//    intermediário: por isso é um <form> à parte, com o valor OPOSTO do atual
//    já pronto no campo escondido.
// 3. Trocar o código (`trocarCodigoTv`) — sem parâmetro nenhum, mas com
//    `confirm()` antes, porque troca de código apaga o link que está colado
//    na TV (task-4-brief.md).
//
// Progressive enhancement, como rh/encargos/form.tsx: quem valida e grava de
// verdade é sempre o SERVIDOR — o estado aqui só decide o que o campo
// escondido `paineis` leva.

import { useState } from 'react'
import { useFormStatus } from 'react-dom'
import { Badge, Btn, Card, Input, Label } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { PAINEIS_TV, SEGUNDOS_MAX, SEGUNDOS_MIN, type ChavePainelTv } from '@/domain/painel-tv'
import { salvarPainelTv, trocarCodigoTv, alternarParedeTv } from './actions'
import type { ConfigTvGravada } from './shared'

const AVISO_TROCA_CODIGO = 'O link que está colado na TV vai parar de funcionar. Trocar mesmo assim?'

function mover<T>(lista: T[], de: number, para: number): T[] {
  const copia = [...lista]
  const [item] = copia.splice(de, 1)
  copia.splice(para, 0, item)
  return copia
}

/** Botão de salvar com o estado de PENDING — some junto com o resto do form quando ligado[] está vazio. */
function BtnSalvar({ podeSalvar }: { podeSalvar: boolean }) {
  const { pending } = useFormStatus()
  return (
    <Btn type="submit" disabled={pending || !podeSalvar}>
      {pending ? 'Salvando…' : 'Salvar configuração'}
    </Btn>
  )
}

export function FormPainelTv({ config }: { config: ConfigTvGravada }) {
  // 🔴 ESTADO É SÓ A ORDEM DOS LIGADOS. O catálogo inteiro (PAINEIS_TV) é
  // constante — o que muda por clique é quem está dentro deste array e em que
  // posição. O campo escondido `paineis` é sempre `ligados.join(',')`: nunca
  // existe um segundo lugar calculando a mesma lista de outro jeito (a razão
  // dos "dois números pra mesma pergunta" em filtros-antes-do-deploy.md).
  const [ligados, setLigados] = useState<ChavePainelTv[]>(config.paineis)

  const desligados = PAINEIS_TV.filter((p) => !ligados.includes(p.chave))
  const podeSalvar = ligados.length > 0

  function alternar(chave: ChavePainelTv, ligar: boolean) {
    setLigados((atual) => (ligar ? [...atual, chave] : atual.filter((c) => c !== chave)))
  }

  function subir(idx: number) {
    if (idx <= 0) return
    setLigados((atual) => mover(atual, idx, idx - 1))
  }

  function descer(idx: number) {
    setLigados((atual) => (idx >= atual.length - 1 ? atual : mover(atual, idx, idx + 1)))
  }

  const linkTv = `/tv/${config.codigo}`

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">O link é a senha</h2>
        <p className="mb-3 text-sm leading-relaxed text-grafite/80">
          Quem tem o link vê os painéis ligados, mesmo sem login — trate como uma senha, não como um endereço qualquer.
        </p>
        <LinkDaParede codigo={config.codigo} link={linkTv} />
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-gray-100 pt-4">
          <FormAlternarParede publico={config.publico} />
          <FormTrocarCodigo />
        </div>
        {!config.publico && (
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-800">
            A parede está desligada — o link não abre.
          </p>
        )}
      </Card>

      <Card className="p-5">
        <form action={salvarPainelTv} className="space-y-5">
          <input type="hidden" name="paineis" value={ligados.join(',')} />

          <div>
            <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">Painéis ligados</h2>
            <p className="mb-3 text-xs text-gray-400">Giram nesta ordem, um atrás do outro.</p>
            {ligados.length === 0 ? (
              <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-400">Nenhum painel ligado ainda.</p>
            ) : (
              <div className="space-y-2">
                {ligados.map((chave, idx) => {
                  const painel = PAINEIS_TV.find((p) => p.chave === chave)!
                  return (
                    <LinhaPainel
                      key={chave}
                      painel={painel}
                      ligado
                      onDesligar={() => alternar(chave, false)}
                      setas={{
                        podeSubir: idx > 0,
                        podeDescer: idx < ligados.length - 1,
                        onSubir: () => subir(idx),
                        onDescer: () => descer(idx),
                      }}
                    />
                  )
                })}
              </div>
            )}
          </div>

          {desligados.length > 0 && (
            <div>
              <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">Painéis disponíveis</h2>
              <p className="mb-3 text-xs text-gray-400">Marque para adicionar ao fim da rotação.</p>
              <div className="space-y-2">
                {desligados.map((painel) => (
                  <LinhaPainel key={painel.chave} painel={painel} ligado={false} onLigar={() => alternar(painel.chave, true)} />
                ))}
              </div>
            </div>
          )}

          <div>
            <Label>Segundos por tela</Label>
            {/* 🔴 `key` pela GRAVAÇÃO: o campo não é controlado, e depois de
                salvar ele guardava o que foi digitado — o servidor grampeia (5
                vira 15) e a tela dizia 5 enquanto a TV girava a cada 15.
                `atualizadoEm` muda a cada gravação, então o campo remonta com o
                valor do banco mesmo quando o número gravado não mudou. */}
            <Input
              key={`${config.atualizadoEm ?? 'nunca'}-${config.segundosPorTela}`}
              type="number"
              name="segundos_por_tela"
              min={SEGUNDOS_MIN}
              max={SEGUNDOS_MAX}
              defaultValue={config.segundosPorTela}
              className="!w-28"
            />
            <p className="mt-1 text-[11px] text-gray-400">
              De {SEGUNDOS_MIN} a {SEGUNDOS_MAX} segundos.
            </p>
          </div>

          {!podeSalvar && <p className="text-sm font-semibold text-perigo">Ligue pelo menos um painel.</p>}

          <BtnSalvar podeSalvar={podeSalvar} />
        </form>
      </Card>
    </div>
  )
}

function LinhaPainel({
  painel,
  ligado,
  onLigar,
  onDesligar,
  setas,
}: {
  painel: (typeof PAINEIS_TV)[number]
  ligado: boolean
  onLigar?: () => void
  onDesligar?: () => void
  setas?: { podeSubir: boolean; podeDescer: boolean; onSubir: () => void; onDescer: () => void }
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-gray-200 p-3">
      <label className="flex flex-1 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={ligado}
          onChange={() => (ligado ? onDesligar?.() : onLigar?.())}
          className="mt-1 h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde"
        />
        <span>
          <span className="flex items-center gap-2">
            <span className="text-sm font-semibold text-grafite">{painel.rotulo}</span>
            {painel.mostraDinheiro && <Badge v="ouro">mostra R$</Badge>}
          </span>
          <span className="mt-0.5 block text-xs text-gray-500">{painel.descricao}</span>
        </span>
      </label>
      {setas && (
        <div className="flex shrink-0 gap-1">
          <button
            type="button"
            aria-label="Subir"
            disabled={!setas.podeSubir}
            onClick={setas.onSubir}
            className="rounded border border-gray-300 px-2 py-1 text-xs font-bold text-gray-600 transition hover:bg-gray-50 disabled:opacity-30 disabled:hover:bg-white"
          >
            ↑
          </button>
          <button
            type="button"
            aria-label="Descer"
            disabled={!setas.podeDescer}
            onClick={setas.onDescer}
            className="rounded border border-gray-300 px-2 py-1 text-xs font-bold text-gray-600 transition hover:bg-gray-50 disabled:opacity-30 disabled:hover:bg-white"
          >
            ↓
          </button>
        </div>
      )}
    </div>
  )
}

function LinkDaParede({ codigo, link }: { codigo: string; link: string }) {
  const [copiado, setCopiado] = useState(false)

  async function copiar() {
    const urlCompleta = `${window.location.origin}${link}`
    try {
      await navigator.clipboard.writeText(urlCompleta)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch {
      // Sem clipboard (permissão negada, contexto sem HTTPS, navegador antigo):
      // o texto já está na tela para copiar à mão — não há nada mais a fazer.
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-semibold text-grafite">{link}</code>
      <Btn type="button" variante="fantasma" onClick={copiar}>
        {copiado ? 'Copiado!' : 'Copiar link'}
      </Btn>
      <span className="text-xs text-gray-400">código {codigo}</span>
    </div>
  )
}

function FormAlternarParede({ publico }: { publico: boolean }) {
  return (
    <form action={alternarParedeTv}>
      <input type="hidden" name="publico" value={publico ? '0' : '1'} />
      <BtnSubmit variante={publico ? 'perigo' : 'primario'} pendingText="Alterando…">
        {publico ? 'Desligar' : 'Ligar a parede'}
      </BtnSubmit>
    </form>
  )
}

function FormTrocarCodigo() {
  return (
    <form
      action={trocarCodigoTv}
      onSubmit={(e) => {
        if (!confirm(AVISO_TROCA_CODIGO)) e.preventDefault()
      }}
    >
      <BtnSubmit variante="fantasma" pendingText="Trocando…">
        Trocar código
      </BtnSubmit>
    </form>
  )
}
