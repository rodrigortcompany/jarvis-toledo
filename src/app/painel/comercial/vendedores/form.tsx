// Form da CONFIG comercial da vendedora (metas, alçada, contato, cadência padrão)
// — Server Component com <form action={salvarConfigVendedor}>. Sem estado dinâmico:
// tudo resolve no submit. Reaproveita Input/Select/Label/Btn/Card do kit.

import { Btn, Card, Input, Label, Select } from '@/components/ui'
import type { CadenciaRow, VendedorConfigRow } from '@/app/painel/comercial/tipos'
import { salvarConfigVendedor } from '@/app/painel/comercial/vendedores/actions'
import { semRamal } from '@/domain/ligacao'

function val(v: number | string | null | undefined): string {
  return v == null ? '' : String(v)
}

export function FormVendedor({
  perfilNome,
  userId,
  config,
  cadencias,
}: {
  perfilNome: string
  userId: string
  config: VendedorConfigRow | null
  cadencias: CadenciaRow[]
}) {
  // Mesma regra da lista (`semRamal`, domain/ligacao): as duas telas não podem
  // discordar sobre o que conta como "sem ramal".
  const faltaRamal = semRamal([{ user_id: userId, ramal_api4com: config?.ramal_api4com }]).length > 0
  return (
    <Card className="p-5">
      <form action={salvarConfigVendedor} className="grid grid-cols-1 md:grid-cols-6 gap-4">
        <input type="hidden" name="user_id" value={userId} />

        <div className="md:col-span-6">
          <p className="text-sm text-gray-500">
            Configuração comercial de <b className="text-grafite">{perfilNome}</b>. O login e o papel são
            gerenciados em Equipe — aqui você define metas, alçada de desconto, contato e a cadência de follow-up.
          </p>
        </div>

        <label className="md:col-span-2 block">
          <Label>Apelido / como chamar</Label>
          <Input name="apelido" defaultValue={val(config?.apelido)} placeholder="ex.: Duda" />
        </label>

        <label className="md:col-span-2 block">
          <Label>Telefone</Label>
          <Input name="telefone" defaultValue={val(config?.telefone)} placeholder="(19) 3000-0000" />
        </label>

        <label className="md:col-span-2 block">
          <Label>WhatsApp</Label>
          <Input name="whatsapp" defaultValue={val(config?.whatsapp)} placeholder="(19) 90000-0000" />
        </label>

        <label className="md:col-span-3 block">
          <Label>E-mail comercial</Label>
          <Input name="email_comercial" type="email" defaultValue={val(config?.email_comercial)} placeholder="vendas@toledo.com.br" />
        </label>

        <label className="md:col-span-3 block">
          <Label>Alçada de desconto (%)</Label>
          <Input name="alcada_desconto_pct" inputMode="decimal" defaultValue={val(config?.alcada_desconto_pct)} placeholder="ex.: 5" />
          <p className="text-xs text-gray-500 mt-1">% máximo de desconto que ela pode dar sem aprovação (0 a 100).</p>
        </label>

        <label className="md:col-span-3 block">
          <Label>Ramal API4COM</Label>
          <Input name="ramal_api4com" defaultValue={val(config?.ramal_api4com)} placeholder="ex.: 1000" inputMode="numeric" />
          {/* Vazio é o estado que QUEBRA a ligação, então ele grita. Em cinza
              claro o campo em branco passava por "opcional" — e a pessoa só
              descobria clicando em Ligar, com o cliente na linha. */}
          {faltaRamal ? (
            <span className="mt-1 block text-[11px] font-semibold text-red-700">
              Sem ramal ela NÃO consegue ligar pelo sistema. Crie o ramal na API4COM e preencha aqui — a central toca
              no ramal dela antes de discar para o cliente.
            </span>
          ) : (
            <span className="mt-1 block text-[11px] text-gray-400">
              A central toca neste ramal antes de discar para o cliente. É individual: compartilhar faria tocar o
              telefone da pessoa errada.
            </span>
          )}
        </label>

        <label className="block">
          <Label>Meta mensal (R$)</Label>
          <Input name="meta_mensal_valor" inputMode="decimal" defaultValue={val(config?.meta_mensal_valor)} placeholder="ex.: 150.000" />
          <p className="text-xs text-gray-500 mt-1">Meta de faturamento do mês — deixe em branco se ainda não definiu.</p>
        </label>

        <label className="md:col-span-3 block">
          <Label>Meta mensal (m²)</Label>
          <Input name="meta_mensal_m2" inputMode="decimal" defaultValue={val(config?.meta_mensal_m2)} placeholder="ex.: 8.000" />
          <p className="text-xs text-gray-500 mt-1">Meta de metragem de telha vendida no mês (opcional).</p>
        </label>

        <label className="md:col-span-4 block">
          <Label>Cadência de follow-up</Label>
          <Select name="cadencia_id" defaultValue={config?.cadencia_id ?? ''}>
            <option value="">Padrão global (Follow-up padrão)</option>
            {cadencias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
          <p className="text-xs text-gray-500 mt-1">
            Sequência de tarefas que dispara quando um lead cai na carteira dela. Padrão global usa a cadência marcada como padrão.
          </p>
        </label>

        <div className="md:col-span-2 flex items-end">
          <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
            <input type="checkbox" name="ativo" defaultChecked={config?.ativo ?? true} className="h-4 w-4 accent-verde" />
            Vendedora ativa
          </label>
        </div>

        <div className="md:col-span-6 flex justify-end">
          <Btn>Salvar configuração</Btn>
        </div>
      </form>
    </Card>
  )
}
