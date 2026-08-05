// CONDIÇÕES PADRÃO DO ORÇAMENTO — Cadastros.
//
// Rodrigo (05/08/2026): "essas condições podem ficar padrão pra todas, porém
// com possibilidade de alteração pela vendedora."
//
// Antes esse texto era literal dentro do componente do impresso: mudar o prazo
// de entrega exigia um deploy. Agora é cadastro.

import { db } from '@/lib/data'
import { Card, Input, Label, PageHeader, Textarea } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { guardCadastros } from '@/app/painel/cadastros/shared'
import { CONDICOES_FALLBACK, type CondicoesPadrao } from '@/domain/condicoes-orcamento'
import { salvarCondicoesPadrao } from './actions'

export default async function CondicoesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams
  const { data } = await db()
    .from('toledo_config_orcamento')
    .select('forma_pagamento, prazo_entrega, frete, dias_validade, observacao_padrao')
    .eq('id', 1)
    .maybeSingle()
  const c = (data as CondicoesPadrao | null) ?? CONDICOES_FALLBACK

  return (
    <div>
      <PageHeader
        titulo="Condições do orçamento"
        sub="O texto que sai em toda proposta — a vendedora pode abrir exceção numa venda específica"
      />
      <CadastrosTabs ativa="condicoes" />
      <Banner erro={sp.erro} ok={sp.ok} />

      <Card className="max-w-3xl p-5">
        <form action={salvarCondicoesPadrao} className="space-y-4">
          <label className="block">
            <Label>Forma de pagamento</Label>
            <Input name="forma_pagamento" defaultValue={c.forma_pagamento} />
          </label>
          <label className="block">
            <Label>Prazo de entrega</Label>
            <Input name="prazo_entrega" defaultValue={c.prazo_entrega} />
          </label>
          <label className="block">
            <Label>Frete</Label>
            <Input name="frete" defaultValue={c.frete} />
          </label>
          <label className="block max-w-48">
            <Label>Validade da proposta (dias)</Label>
            <Input name="dias_validade" type="number" min={1} max={365} defaultValue={String(c.dias_validade)} />
          </label>
          <label className="block">
            <Label>Observação padrão (opcional)</Label>
            <Textarea
              name="observacao_padrao"
              rows={2}
              defaultValue={c.observacao_padrao ?? ''}
              placeholder="Sai em TODA proposta, antes da observação que a vendedora escrever"
            />
          </label>

          <p className="text-xs leading-relaxed text-gray-500">
            ⚠️ Mudar aqui vale para <strong>todo orçamento</strong>, inclusive os já emitidos — o impresso lê a condição
            na hora de gerar, não guarda cópia. Se precisar que uma proposta antiga mantenha o texto velho, ajuste-a
            individualmente na tela dela antes de salvar aqui.
          </p>

          <div className="flex justify-end">
            <BtnSubmit pendingText="Salvando…">Salvar condições</BtnSubmit>
          </div>
        </form>
      </Card>
    </div>
  )
}
