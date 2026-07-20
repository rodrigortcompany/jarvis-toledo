// Form de cliente (criar/editar) — Server Component.

import { Btn, Card, Input, Label, Select, Textarea } from '@/components/ui'
import type { ClienteRow } from '@/app/painel/cadastros/shared'

export function FormCliente({
  cliente,
  action,
  textoBotao,
}: {
  cliente?: ClienteRow
  action: (fd: FormData) => Promise<void>
  textoBotao: string
}) {
  return (
    <Card className="p-5">
      <form action={action} className="grid grid-cols-1 md:grid-cols-6 gap-4">
        {cliente && <input type="hidden" name="id" value={cliente.id} />}

        <label className="md:col-span-3 block">
          <Label>Nome / Razão social *</Label>
          <Input name="nome" required defaultValue={cliente?.nome} placeholder="ex.: Construtora Horizonte Ltda" />
        </label>

        <label className="block">
          <Label>Tipo *</Label>
          <Select name="tipo" defaultValue={cliente?.tipo ?? 'PF'}>
            <option value="PF">Pessoa Física</option>
            <option value="PJ">Pessoa Jurídica</option>
          </Select>
        </label>

        <label className="md:col-span-2 block">
          <Label>CPF / CNPJ</Label>
          <Input name="cpf_cnpj" defaultValue={cliente?.cpf_cnpj ?? ''} placeholder="só números ou com máscara" />
        </label>

        <label className="md:col-span-3 block">
          <Label>Telefones (separe por vírgula)</Label>
          <Textarea
            name="telefones"
            defaultValue={(cliente?.telefones ?? []).join(', ')}
            placeholder="34 99911-0001, 34 3222-0000"
            className="min-h-16"
          />
          <p className="text-xs text-gray-500 mt-1">O telefone é a chave da carteira do vendedor no CRM (dedupe de lead).</p>
        </label>

        <label className="md:col-span-3 block">
          <Label>E-mail</Label>
          <Input name="email" type="email" defaultValue={cliente?.email ?? ''} placeholder="contato@cliente.com.br" />
        </label>

        <div className="md:col-span-6 flex justify-end">
          <Btn>{textoBotao}</Btn>
        </div>
      </form>
    </Card>
  )
}
