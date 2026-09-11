// Form de registro de pagamento (entrada/parcela). Server-safe: só um <form
// action={serverAction}> com os componentes de ui — sem handlers/hooks. A action
// registrarPagamento recalcula % pago/saldo, deriva o status e dispara a cascata
// quando quita.

import { Input, Label, Select } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { FORMAS } from '@/domain/forma-pagamento'
import { AVISO_CARTAO_SEM_PAPEL } from '@/domain/taxa-cartao'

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
  cartao,
}: {
  pedidoId: string
  saldo: number
  action: (formData: FormData) => void | Promise<void>
  /** Contas ativas do financeiro — o "banco" do PIX. */
  contas: { id: string; nome: string }[]
  /**
   * O cartão desta venda. `permitido` é falso em venda S/ Papel (cartão é
   * sempre com papel); `combinado` quando o orçamento já tem o parcelamento;
   * `negocioHref` é onde ele se combina. Pedido avulso, sem negócio, passa
   * livre — não há tabela a conferir.
   */
  cartao: { permitido: boolean; combinado: boolean; negocioHref: string | null }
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
            {FORMAS.map((f) => {
              // 🔴 Cartão é sempre com papel — a mesma trava do Ganho. Visível e
              // desabilitado em vez de sumir: opção faltando parece defeito da tela.
              const barrada = f.valor === 'CARTAO' && !cartao.permitido
              return (
                <option key={f.valor} value={f.valor} disabled={barrada}>
                  {barrada ? `${f.rotulo} — só com papel` : f.rotulo}
                </option>
              )
            })}
          </Select>
          {!cartao.permitido && <p className="mt-1 text-[11px] text-gray-500">{AVISO_CARTAO_SEM_PAPEL}</p>}
          {/* As vezes do cartão NÃO se escolhem aqui: o parcelamento se combina no
              orçamento, antes de fechar, porque o juro muda o que o cliente paga
              (Rodrigo, 31/08/2026 — uma condição só, num lugar só). Aqui só se
              registra o dinheiro que entrou; quando há condição combinada, a
              página mostra as vezes logo acima deste formulário. */}
          {cartao.permitido && !cartao.combinado && cartao.negocioHref && (
            <p className="mt-1 text-[11px] text-gray-500">
              Venda no cartão? As vezes e o juro se combinam no orçamento —{' '}
              <a href={cartao.negocioHref} className="font-semibold text-verde-escuro underline">
                abrir o negócio
              </a>
              .
            </p>
          )}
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
