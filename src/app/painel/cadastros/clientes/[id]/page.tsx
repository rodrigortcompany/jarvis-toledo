// Cadastros → Clientes → Editar + ENDEREÇOS (rotulo, janela/condições de
// descarga, status de geocode). Cada endereço edita inline; remover é form à parte.

import { notFound } from 'next/navigation'
import { db } from '@/lib/data'
import { Badge, Btn, Card, Input, Label, PageHeader, Textarea, Vazio } from '@/components/ui'
import { guardCadastros, type ClienteRow, type EnderecoRow } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { atualizarCliente, atualizarEndereco, criarEndereco, removerEndereco } from '@/app/painel/cadastros/actions'
import { FormCliente } from '@/app/painel/cadastros/clientes/form'

const GEOCODE_BADGE: Record<EnderecoRow['geocode_status'], { rotulo: string; v: 'verde' | 'azul' | 'amarelo' }> = {
  AUTO: { rotulo: 'GEO AUTOMÁTICO', v: 'verde' },
  MANUAL: { rotulo: 'GEO MANUAL', v: 'azul' },
  PENDENTE: { rotulo: 'GEO PENDENTE', v: 'amarelo' },
}

function CamposEndereco({ e }: { e?: EnderecoRow }) {
  return (
    <>
      <label className="md:col-span-2 block">
        <Label>Rótulo</Label>
        <Input name="rotulo" defaultValue={e?.rotulo ?? ''} placeholder="ex.: Obra do galpão / Sede" />
      </label>
      <label className="md:col-span-3 block">
        <Label>Logradouro</Label>
        <Input name="logradouro" defaultValue={e?.logradouro ?? ''} placeholder="Rua / Av." />
      </label>
      <label className="block">
        <Label>Número</Label>
        <Input name="numero" defaultValue={e?.numero ?? ''} />
      </label>
      <label className="md:col-span-2 block">
        <Label>Bairro</Label>
        <Input name="bairro" defaultValue={e?.bairro ?? ''} />
      </label>
      <label className="md:col-span-2 block">
        <Label>Cidade *</Label>
        <Input name="cidade" required defaultValue={e?.cidade ?? ''} placeholder="ex.: Uberlândia" />
      </label>
      <label className="block">
        <Label>UF</Label>
        <Input name="uf" defaultValue={e?.uf ?? ''} maxLength={2} placeholder="MG" />
      </label>
      <label className="block">
        <Label>CEP</Label>
        <Input name="cep" defaultValue={e?.cep ?? ''} placeholder="38400-000" />
      </label>
      <label className="md:col-span-3 block">
        <Label>Janela de descarga</Label>
        <Input name="janela_descarga" defaultValue={e?.janela_descarga ?? ''} placeholder="ex.: obra fecha às 17h" />
      </label>
      <label className="md:col-span-3 block">
        <Label>Condições de descarga</Label>
        <Textarea
          name="condicoes_descarga"
          defaultValue={e?.condicoes_descarga ?? ''}
          placeholder="ex.: precisa munck / rua estreita, só caminhão toco"
          className="min-h-16"
        />
      </label>
    </>
  )
}

export default async function EditarClientePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const { id } = await params
  const sp = await searchParams

  const svc = db()
  const [{ data: cliente }, rEnderecos] = await Promise.all([
    svc.from('toledo_clientes').select('*').eq('id', id).maybeSingle(),
    svc.from('toledo_enderecos').select('*').eq('cliente_id', id).order('created_at'),
  ])
  if (!cliente) notFound()
  const c = cliente as unknown as ClienteRow
  const enderecos = (rEnderecos.data ?? []) as unknown as EnderecoRow[]

  return (
    <div>
      <PageHeader
        titulo={c.nome}
        sub={`Cliente ${c.tipo} · ${enderecos.length} endereço(s) de entrega`}
        acoes={c.tipo === 'PJ' ? <Badge v="roxo">PJ</Badge> : <Badge v="cinza">PF</Badge>}
      />
      <CadastrosTabs ativa="clientes" />
      <Banner erro={sp.erro} ok={sp.ok} />

      <FormCliente cliente={c} action={atualizarCliente} textoBotao="Salvar cliente" />

      {/* ── Endereços ── */}
      <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mt-8 mb-2">Endereços de entrega</h2>
      {enderecos.length === 0 && (
        <Card className="mb-4">
          <Vazio msg="Nenhum endereço — sem endereço geocodado (ou cliente-retira) o pedido não fecha." />
        </Card>
      )}
      {enderecos.map((e) => {
        const geo = GEOCODE_BADGE[e.geocode_status]
        return (
          <Card key={e.id} className="p-5 mb-4">
            <div className="flex items-center justify-between gap-4 flex-wrap mb-3">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">{e.rotulo || 'Endereço'}</span>
                <Badge v={geo.v}>{geo.rotulo}</Badge>
              </div>
              <form action={removerEndereco}>
                <input type="hidden" name="cliente_id" value={c.id} />
                <input type="hidden" name="endereco_id" value={e.id} />
                <Btn variante="perigo" className="px-3 py-1.5 text-xs">
                  Remover
                </Btn>
              </form>
            </div>
            <form action={atualizarEndereco} className="grid grid-cols-1 md:grid-cols-6 gap-3">
              <input type="hidden" name="cliente_id" value={c.id} />
              <input type="hidden" name="endereco_id" value={e.id} />
              <CamposEndereco e={e} />
              <div className="md:col-span-6 flex justify-end">
                <Btn variante="secundario">Salvar endereço</Btn>
              </div>
            </form>
          </Card>
        )
      })}

      <Card className="p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-3">+ Novo endereço</h3>
        <form action={criarEndereco} className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <input type="hidden" name="cliente_id" value={c.id} />
          <CamposEndereco />
          <div className="md:col-span-6 flex items-center justify-between gap-4 flex-wrap">
            <p className="text-xs text-gray-500">
              Janela e condições de descarga aparecem no card de entrega e no romaneio — evita caminhão voltando de obra
              fechada.
            </p>
            <Btn>Adicionar endereço</Btn>
          </div>
        </form>
      </Card>
    </div>
  )
}
