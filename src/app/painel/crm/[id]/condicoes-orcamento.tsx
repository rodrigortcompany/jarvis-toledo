// CONDIÇÕES E OBSERVAÇÕES DO ORÇAMENTO — o que a vendedora ajusta nesta venda.
//
// Rodrigo (05/08/2026): "precisava de um campo OBS pra vendedora adicionar
// informações. E essas condições podem ficar padrão pra todas, porém com
// possibilidade de alteração pela vendedora."
//
// ⚠️ Fechado por padrão (`<details>`). Na maioria das vendas ninguém mexe aqui —
// abrir sempre empurraria os produtos e o total, que é o que a vendedora
// realmente olha, para fora da primeira tela. O resumo diz quando há algo
// dentro, então nada fica escondido sem aviso.

import { Card, Input, Label, Textarea } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { salvarCondicoesOrcamento } from '@/app/painel/crm/actions'
import { quantasAlteradas, type CondicoesDaVenda, type CondicoesPadrao } from '@/domain/condicoes-orcamento'

export function CondicoesOrcamento({
  negocioId,
  padrao,
  venda,
}: {
  negocioId: string
  padrao: CondicoesPadrao
  venda: CondicoesDaVenda
}) {
  const alteradas = quantasAlteradas(padrao, venda)
  const temObs = Boolean(String(venda.orc_obs ?? '').trim())

  return (
    <Card className="p-4">
      <details open={alteradas > 0 || temObs}>
        <summary className="cursor-pointer list-none">
          <span className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            Condições e observações
          </span>
          <span className="ml-2 text-xs text-gray-400">
            {alteradas === 0 && !temObs
              ? 'usando o padrão da empresa'
              : [alteradas > 0 ? `${alteradas} condição(ões) alterada(s)` : null, temObs ? 'com observação' : null]
                  .filter(Boolean)
                  .join(' · ')}
          </span>
        </summary>

        <form action={salvarCondicoesOrcamento} className="mt-3 space-y-3">
          <input type="hidden" name="negocio_id" value={negocioId} />

          {/* OBS primeiro: é o campo que ela usa em quase toda venda; as
              condições, quase nunca. */}
          <label className="block">
            <Label>Observações deste orçamento</Label>
            <Textarea
              name="orc_obs"
              rows={3}
              defaultValue={venda.orc_obs ?? ''}
              placeholder="Ex.: entrega no galpão dos fundos · cliente retira dia 12 · medidas conferidas na obra"
            />
            <span className="mt-1 block text-[11px] text-gray-400">
              Sai no orçamento do cliente, num bloco próprio. Acrescenta às condições — não substitui nenhuma.
            </span>
          </label>

          {/* ⚠️ O padrão vai no PLACEHOLDER, não no defaultValue: assim campo
              vazio continua significando "usa o padrão da empresa". Se o texto
              padrão fosse pré-preenchido, salvar viraria uma cópia congelada —
              e mudar a condição no cadastro depois não alcançaria mais esta
              venda. */}
          {(
            [
              ['orc_forma_pagamento', 'Forma de pagamento', padrao.forma_pagamento, venda.orc_forma_pagamento],
              ['orc_prazo_entrega', 'Prazo de entrega', padrao.prazo_entrega, venda.orc_prazo_entrega],
              ['orc_frete', 'Frete', padrao.frete, venda.orc_frete],
            ] as const
          ).map(([nome, rotulo, textoPadrao, atual]) => (
            <label key={nome} className="block">
              <Label>{rotulo}</Label>
              <Input name={nome} defaultValue={atual ?? ''} placeholder={textoPadrao} />
            </label>
          ))}

          <p className="text-[11px] leading-relaxed text-gray-400">
            Campo em branco usa a condição padrão da empresa (o texto em cinza). Preencher vale só para este orçamento —
            apagar depois volta ao padrão.
          </p>

          <div className="flex justify-end">
            <BtnSubmit pendingText="Salvando…">Salvar condições</BtnSubmit>
          </div>
        </form>
      </details>
    </Card>
  )
}
