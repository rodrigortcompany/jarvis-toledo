// Form de registro de pagamento (entrada/parcela). Server-safe: só um <form
// action={serverAction}> com os componentes de ui — sem handlers/hooks. A action
// registrarPagamento recalcula % pago/saldo, deriva o status e dispara a cascata
// quando quita.

import { Input, Label, Select } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'

/** Hoje no fuso da fábrica — default do campo Data (YYYY-MM-DD). */
function hojeSPISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

export default function RegistrarPagamento({
  pedidoId,
  saldo,
  action,
}: {
  pedidoId: string
  saldo: number
  action: (formData: FormData) => void | Promise<void>
}) {
  return (
    <form action={action} className="rounded-lg border border-dashed border-gray-200 p-3">
      <p className="mb-2 text-sm font-semibold text-gray-700">Registrar pagamento</p>
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <Label>Valor (R$)</Label>
          <Input name="valor" type="number" inputMode="decimal" min="0" step="0.01" required placeholder={saldo > 0 ? saldo.toFixed(2) : '0,00'} />
        </label>
        <label className="block">
          <Label>Tipo</Label>
          <Select name="tipo" defaultValue="PARCELA">
            <option value="ENTRADA">Entrada</option>
            <option value="PARCELA">Parcela</option>
          </Select>
        </label>
        <label className="block">
          <Label>Data</Label>
          {/* ⚠️ OBRIGATÓRIA e já preenchida com hoje. Sem data, o pagamento é
              gravado com `data: null` e SOME do "Realizado do mês" e do DSO —
              o caixa do dia mostrava a entrada e o relatório do mês dizia
              R$ 0 recebido, se contradizendo na mesma tela. */}
          <Input name="data" type="date" required defaultValue={hojeSPISO()} />
        </label>
        <label className="block">
          <Label>Obs (opcional)</Label>
          <Input name="observacoes" placeholder="Ex.: PIX, dinheiro, boleto" />
        </label>
      </div>
      <div className="mt-3 flex justify-end">
        <BtnSubmit pendingText="Registrando…">Registrar pagamento</BtnSubmit>
      </div>
    </form>
  )
}
