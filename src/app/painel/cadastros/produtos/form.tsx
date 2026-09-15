// Form de produto (criar/editar) — Server Component, <form action> (CONVENTIONS 11).

import { Btn, Card, Input, Label, Select, Textarea } from '@/components/ui'
import { TIPOS_PRODUTO, type ProdutoRow } from '@/app/painel/cadastros/shared'

function isolantesParaTexto(p?: ProdutoRow): string {
  return (p?.atributos.isolantes ?? []).map((i) => `${i.tipo}: ${i.espessuras_mm.join(', ')}`).join('\n')
}

export function FormProduto({
  produto,
  action,
  textoBotao,
  materiaisRevenda = [],
}: {
  produto?: ProdutoRow
  action: (fd: FormData) => Promise<void>
  textoBotao: string
  /** Materiais em unidade que podem sair do estoque junto com o pedido (parafusos). */
  materiaisRevenda?: { id: string; nome: string }[]
}) {
  return (
    <Card className="p-5">
      <form action={action} className="grid grid-cols-1 md:grid-cols-6 gap-4">
        {produto && <input type="hidden" name="id" value={produto.id} />}

        <label className="md:col-span-3 block">
          <Label>Nome do produto *</Label>
          <Input name="nome" required defaultValue={produto?.nome} placeholder="ex.: Telha Trapézio 40 Galvalume" />
        </label>

        <label className="md:col-span-3 block">
          <Label>Tipo (perfil) *</Label>
          <Select name="tipo" required defaultValue={produto?.tipo ?? ''}>
            <option value="" disabled>
              Escolha o perfil…
            </option>
            {TIPOS_PRODUTO.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.rotulo}
              </option>
            ))}
          </Select>
        </label>

        {/* VENDA POR UNIDADE (Rodrigo, 15/09/2026): parafuso e cumieira. */}
        <label className="md:col-span-2 block">
          <Label>Vendido por *</Label>
          <Select name="unidade_venda" defaultValue={produto?.unidade_venda ?? 'M'}>
            <option value="M">Metro linear (telha)</option>
            <option value="UN">Peça (unidade)</option>
          </Select>
        </label>

        <label className="md:col-span-2 block">
          <Label>Preço por peça (R$)</Label>
          <Input
            name="preco_unitario"
            inputMode="decimal"
            defaultValue={produto?.preco_unitario != null ? String(produto.preco_unitario) : ''}
            placeholder="ex.: 1,30"
          />
          <p className="text-xs text-gray-500 mt-1">Preço final, igual nas três tabelas. Vazio na cumieira: ela sai do metro da Telha Simples.</p>
        </label>

        <label className="md:col-span-2 block">
          <Label>Material do estoque (revenda)</Label>
          <Select name="material_revenda_id" defaultValue={produto?.material_revenda_id ?? ''}>
            <option value="">— fabricado, baixa pela produção —</option>
            {materiaisRevenda.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </Select>
          <p className="text-xs text-gray-500 mt-1">Peça pronta: sai do estoque quando o pedido sai.</p>
        </label>

        <label className="md:col-span-2 block">
          <Label>Largura útil (m) · telha</Label>
          <Input
            name="largura_util_m"
            inputMode="decimal"
            defaultValue={produto ? String(produto.largura_util_m) : ''}
            placeholder="ex.: 1,00"
          />
        </label>

        <label className="md:col-span-2 block">
          <Label>Comprimento máximo (m) · telha</Label>
          <Input
            name="comprimento_max_m"
            inputMode="decimal"
            defaultValue={produto ? String(produto.comprimento_max_m) : ''}
            placeholder="ex.: 12,00"
          />
        </label>

        <label className="md:col-span-2 block">
          <Label>Peso extra fixo (kg/m²)</Label>
          <Input
            name="peso_extra_fixo_kg_m2"
            inputMode="decimal"
            defaultValue={produto?.peso_extra_fixo_kg_m2 != null ? String(produto.peso_extra_fixo_kg_m2) : ''}
            placeholder="deixe vazio se não tiver"
          />
        </label>

        <label className="md:col-span-3 block">
          <Label>Cores válidas (separe por vírgula)</Label>
          <Textarea
            name="cores"
            defaultValue={(produto?.atributos.cores ?? []).join(', ')}
            placeholder="GALVALUME, BRANCO, PRETO, CERAMICA…"
            className="min-h-20"
          />
          <p className="text-xs text-gray-500 mt-1">A cor do item usa este cadastro. Grave MAIÚSCULA sem acento (CERAMICA, não Cerâmica).</p>
        </label>

        <label className="md:col-span-3 block">
          <Label>Isolantes válidos (um por linha: TIPO: espessuras mm)</Label>
          <Textarea
            name="isolantes"
            defaultValue={isolantesParaTexto(produto)}
            placeholder={'EPS TRAPEZIO: 30, 50\nPIR: 30'}
            className="min-h-20"
          />
          <p className="text-xs text-gray-500 mt-1">Telha simples (sem isolante): deixe vazio. Um isolante só por item do pedido.</p>
        </label>

        <label className="md:col-span-6 flex items-center gap-2">
          <input type="checkbox" name="semi" defaultChecked={produto?.atributos.semi === true} className="h-4 w-4 accent-verde" />
          <span className="text-sm text-gray-700">Semi sanduíche (1 face de aço + isolante colado)</span>
        </label>

        <div className="md:col-span-6 flex justify-end">
          <Btn>{textoBotao}</Btn>
        </div>
      </form>
    </Card>
  )
}
