// Formulário de fornecedor (Server Component — posta direto na server action).
// Serve para criar (sem `inicial`) e editar (com `inicial`).

import { Btn, Input, Label, Select, Textarea } from '@/components/ui'
import { CATEGORIAS_COMPRA, ROTULO_CATEGORIA } from '@/domain/fornecedor'
import { salvarFornecedor } from '@/app/painel/financeiro/fornecedores/actions'

export interface FornecedorInicial {
  id: string
  razao_social: string
  nome_fantasia: string | null
  cnpj: string | null
  categoria_compra: string | null
  prazo_medio_dias: number | null
  contato: { responsavel?: string | null; telefone?: string | null; email?: string | null } | null
  dados_bancarios: { banco?: string | null; agencia?: string | null; conta?: string | null; pix?: string | null } | null
  observacoes: string | null
}

export function FormFornecedor({ inicial }: { inicial?: FornecedorInicial }) {
  const c = inicial?.contato ?? {}
  const b = inicial?.dados_bancarios ?? {}
  return (
    <form action={salvarFornecedor} className="space-y-4">
      {inicial?.id && <input type="hidden" name="id" value={inicial.id} />}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label>Razão social *</Label>
          <Input name="razao_social" defaultValue={inicial?.razao_social ?? ''} placeholder="Metalúrgica Fornecedora Ltda" required />
        </div>
        <div>
          <Label>Nome fantasia</Label>
          <Input name="nome_fantasia" defaultValue={inicial?.nome_fantasia ?? ''} />
        </div>
        <div>
          <Label>CNPJ</Label>
          <Input name="cnpj" defaultValue={inicial?.cnpj ?? ''} placeholder="00.000.000/0000-00" />
        </div>
        <div>
          <Label>Categoria de compra</Label>
          <Select name="categoria_compra" defaultValue={inicial?.categoria_compra ?? ''}>
            <option value="">— selecione —</option>
            {CATEGORIAS_COMPRA.map((cat) => (
              <option key={cat} value={cat}>
                {ROTULO_CATEGORIA[cat]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Prazo médio de pagamento (dias)</Label>
          <Input name="prazo_medio_dias" defaultValue={inicial?.prazo_medio_dias ?? ''} inputMode="numeric" placeholder="28" />
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">Contato</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Label>Responsável</Label><Input name="responsavel" defaultValue={c.responsavel ?? ''} /></div>
          <div><Label>Telefone</Label><Input name="telefone" defaultValue={c.telefone ?? ''} /></div>
          <div><Label>E-mail</Label><Input name="email" defaultValue={c.email ?? ''} /></div>
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">Dados bancários / PIX</p>
        <div className="grid gap-3 sm:grid-cols-4">
          <div><Label>Banco</Label><Input name="banco" defaultValue={b.banco ?? ''} /></div>
          <div><Label>Agência</Label><Input name="agencia" defaultValue={b.agencia ?? ''} /></div>
          <div><Label>Conta</Label><Input name="conta" defaultValue={b.conta ?? ''} /></div>
          <div><Label>Chave PIX</Label><Input name="pix" defaultValue={b.pix ?? ''} /></div>
        </div>
      </div>

      <div>
        <Label>Observações</Label>
        <Textarea name="observacoes" defaultValue={inicial?.observacoes ?? ''} />
      </div>

      <div className="flex justify-end">
        <Btn type="submit">Salvar fornecedor</Btn>
      </div>
    </form>
  )
}
