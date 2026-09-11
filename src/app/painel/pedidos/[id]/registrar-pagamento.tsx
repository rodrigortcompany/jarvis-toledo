// Form de registro de pagamento (entrada/parcela). Server-safe: só um <form
// action={serverAction}> com os componentes de ui — sem handlers/hooks. A action
// registrarPagamento recalcula % pago/saldo, deriva o status e dispara a cascata
// quando quita.

import { Input, Label, Select } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { FORMAS } from '@/domain/forma-pagamento'

const reais = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Hoje no fuso da fábrica — default do campo Data (YYYY-MM-DD). */
function hojeSPISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

export default function RegistrarPagamento({
  pedidoId,
  saldo,
  action,
  contas,
}: {
  pedidoId: string
  saldo: number
  action: (formData: FormData) => void | Promise<void>
  /** Contas ativas do financeiro — o "banco" do PIX. */
  contas: { id: string; nome: string }[]
}) {
  return (
    <form action={action} className="rounded-lg border border-dashed border-gray-200 p-3">
      <p className="mb-2 text-sm font-semibold text-gray-700">Registrar pagamento</p>
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <Label>Valor recebido (R$)</Label>
          {/* 🔴 O PLACEHOLDER NÃO PODE SER O SALDO. Com "13377.84" ali, o campo
              vazio parecia preenchido: a pessoa clicava em Registrar, o
              `required` barrava no navegador com um balão que some em segundos,
              e "nada acontecia" (Rodrigo, 11/09/2026, ORC 10003). O campo
              continua nascendo VAZIO de propósito — pagamento é fato conferido
              no comprovante, e pré-preencher viraria um clique de confirmação
              sobre dinheiro que ninguém viu. O saldo fica embaixo, como
              referência. */}
          <Input name="valor" type="number" inputMode="decimal" min="0" step="0.01" required placeholder="0,00" />
          {saldo > 0 && <span className="mt-1 block text-[11px] text-gray-400">Saldo a receber: {reais(saldo)}</span>}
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
          <Label>Forma</Label>
          <Select name="forma" defaultValue="">
            <option value="">Não informada</option>
            {FORMAS.map((f) => (
              <option key={f.valor} value={f.valor}>
                {f.rotulo}
              </option>
            ))}
          </Select>
          {/* Sem conta cadastrada o PIX é recusado pela action — e a pessoa
              ficava travada sem saber onde resolver. O caminho fica aqui, na
              hora em que ela tropeça. */}
          {contas.length === 0 && (
            <p className="mt-1 text-xs text-gray-500">
              Nenhum banco cadastrado — o PIX vai ser recusado sem a conta que recebeu.{' '}
              <a href="/painel/financeiro/contas" className="font-semibold text-verde-escuro underline">
                Cadastrar banco
              </a>
            </p>
          )}
        </label>
        {/* Conta sempre visível (form sem JS): a action recusa PIX sem banco, e
            o próprio banco tem constraint. Nas outras formas ela é opcional e
            serve para dizer em qual caixa o dinheiro entrou. */}
        <label className="block">
          <Label>Banco / conta {contas.length > 0 ? '(obrigatório no PIX)' : ''}</Label>
          <Select name="conta_bancaria_id" defaultValue="" disabled={contas.length === 0}>
            <option value="">{contas.length === 0 ? 'Nenhuma conta cadastrada' : 'Conta padrão'}</option>
            {contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
          {/* Sem conta cadastrada o PIX é recusado pela action — e a pessoa
              ficava travada sem saber onde resolver. O caminho fica aqui, na
              hora em que ela tropeça. */}
          {contas.length === 0 && (
            <p className="mt-1 text-xs text-gray-500">
              Nenhum banco cadastrado — o PIX vai ser recusado sem a conta que recebeu.{' '}
              <a href="/painel/financeiro/contas" className="font-semibold text-verde-escuro underline">
                Cadastrar banco
              </a>
            </p>
          )}
        </label>
        <label className="block col-span-2">
          <Label>Obs (opcional)</Label>
          <Input name="observacoes" placeholder="Ex.: nº do comprovante, quem pagou" />
        </label>
      </div>
      <div className="mt-3 flex justify-end">
        <BtnSubmit pendingText="Registrando…">Registrar pagamento</BtnSubmit>
      </div>
    </form>
  )
}
