'use client'

// ENCARGOS PATRONAIS — os quatro campos, com o efeito na folha calculado a cada
// tecla.
//
// 🔴 QUATRO CAMPOS DE PORCENTAGEM SEM CONSEQUÊNCIA VISÍVEL é exatamente onde
// alguém digita 20 achando que digita 0,20 — e o erro só aparece no fechamento
// do mês (task-1-brief.md). Por isso a prévia roda `custoDaFolha`, o MESMO
// domínio que o servidor e a tela de Pessoas & RH usam para o número real —
// não uma fórmula aproximada que poderia divergir do que vai para o DRE.
//
// Sem useTransition/router: o <form> submete pela action de verdade
// (progressive enhancement, como cadastros/margens e o alternarAtivoJornada de
// jornadas/actions.ts) — o estado aqui existe só para a prévia. Quem valida e
// grava de verdade é sempre o servidor.

import { useState } from 'react'
import { Card, Input, Label } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { custoDaFolha, type EncargosPct } from '@/domain/rh/custo-pessoal'
import { salvarEncargos } from './actions'

const reais = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/**
 * "20", "20,5" → número; qualquer outra coisa (incluindo vazio, no meio da
 * digitação) → 0, só para a PRÉVIA seguir calculando sem travar a tela. O
 * servidor (`pct()` em actions.ts) é quem recusa de verdade o que não for um
 * percentual válido — esta função nunca decide se pode salvar.
 */
function paraPreview(v: string): number {
  const n = Number(v.trim().replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

interface Pessoa {
  salario: number
  beneficios: number
}

const CAMPOS: { nome: keyof EncargosPct; campoForm: string; rotulo: string; ajuda: string }[] = [
  { nome: 'inssPatronal', campoForm: 'inss_patronal_pct', rotulo: 'INSS patronal', ajuda: '20% no Lucro Real/Presumido · 0% no Simples' },
  { nome: 'rat', campoForm: 'rat_pct', rotulo: 'RAT/SAT', ajuda: '1% a 3% conforme o risco da atividade, ajustado pelo FAP' },
  { nome: 'terceiros', campoForm: 'terceiros_pct', rotulo: 'Terceiros (Sistema S)', ajuda: 'Até 5,8% · 0% no Simples' },
  { nome: 'fgts', campoForm: 'fgts_pct', rotulo: 'FGTS', ajuda: '8% sobre a remuneração, na maioria dos regimes' },
]

export function FormEncargos({ encargosAtuais, pessoas }: { encargosAtuais: EncargosPct; pessoas: Pessoa[] }) {
  // ⚠️ STRING, NÃO NÚMERO. `encargosAtuais.inssPatronal` pode ser 0 de verdade
  // (Simples não tem INSS patronal) — mostrar "0" em vez de esvaziar o campo é
  // o que distingue "confirmei que é zero" de "ninguém preencheu ainda"
  // (constraint 3: zero é AFIRMAÇÃO, não ausência).
  const [campos, setCampos] = useState<Record<string, string>>({
    inss_patronal_pct: String(encargosAtuais.inssPatronal),
    rat_pct: String(encargosAtuais.rat),
    terceiros_pct: String(encargosAtuais.terceiros),
    fgts_pct: String(encargosAtuais.fgts),
  })

  const digitado: EncargosPct = {
    inssPatronal: paraPreview(campos.inss_patronal_pct),
    rat: paraPreview(campos.rat_pct),
    terceiros: paraPreview(campos.terceiros_pct),
    fgts: paraPreview(campos.fgts_pct),
  }

  const folhaHoje = custoDaFolha(pessoas, encargosAtuais)
  const folhaDepois = custoDaFolha(pessoas, digitado)
  const diferenca = folhaDepois.total - folhaHoje.total

  return (
    <Card className="p-5">
      <form action={salvarEncargos} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {CAMPOS.map((c) => (
            <div key={c.campoForm}>
              <Label>{c.rotulo}</Label>
              <div className="flex items-center gap-1.5">
                <Input
                  name={c.campoForm}
                  inputMode="decimal"
                  value={campos[c.campoForm]}
                  onChange={(e) => setCampos((atual) => ({ ...atual, [c.campoForm]: e.target.value }))}
                  className="!w-28 text-right"
                />
                <span className="text-sm text-gray-400">%</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-gray-400">{c.ajuda}</p>
            </div>
          ))}
        </div>

        {/* ── O EFEITO, ANTES DE SALVAR (o pedido central da task) ── */}
        <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4">
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-gray-500">
            Efeito na folha de {pessoas.length} funcionário{pessoas.length === 1 ? '' : 's'} ativo
            {pessoas.length === 1 ? '' : 's'}
          </p>
          {pessoas.length === 0 ? (
            <p className="text-sm text-gray-400">Nenhum funcionário ativo cadastrado ainda — nada a calcular.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <p className="text-[11px] text-gray-400">Hoje</p>
                <p className="text-base font-bold tabular-nums text-grafite">{reais(folhaHoje.total)}</p>
                {folhaHoje.encargosNaoConfigurados && <p className="text-[11px] text-amber-700">sem encargos configurados</p>}
              </div>
              <div>
                <p className="text-[11px] text-gray-400">Com estes números</p>
                {/* 🔴 GRAFITE, NÃO VERDE. Verde neste sistema significa "responde ao
                    toque" (DESIGN.md, Regra do Verde Clicável) — este número não é
                    ação nem status positivo, é só a prévia do que seria salvo. Pintar
                    de verde diria "isto é bom" quando pode ser exatamente o oposto
                    (um encargo mais alto). */}
                <p className="text-base font-bold tabular-nums text-grafite">{reais(folhaDepois.total)}</p>
                {folhaDepois.encargosNaoConfigurados && <p className="text-[11px] text-amber-700">continua sem encargos</p>}
              </div>
              <div>
                <p className="text-[11px] text-gray-400">Diferença</p>
                <p className="text-base font-bold tabular-nums text-grafite">
                  {diferenca > 0 ? '+' : ''}
                  {reais(diferenca)}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <BtnSubmit pendingText="Salvando…">Salvar encargos</BtnSubmit>
        </div>
      </form>
    </Card>
  )
}
