// Form de material (criar/editar) — Server Component.

import { Btn, Card, Input, Label, Select } from '@/components/ui'
import { CATEGORIAS_MATERIAL, UNIDADES_MATERIAL, type MaterialRow } from '@/app/painel/cadastros/shared'

export function FormMaterial({
  material,
  action,
  textoBotao,
}: {
  material?: MaterialRow
  action: (fd: FormData) => Promise<void>
  textoBotao: string
}) {
  return (
    <Card className="p-5">
      <form action={action} className="grid grid-cols-1 md:grid-cols-6 gap-4">
        {material && <input type="hidden" name="id" value={material.id} />}

        <label className="md:col-span-3 block">
          <Label>Nome do material *</Label>
          <Input name="nome" required defaultValue={material?.nome} placeholder="ex.: Bobina aço galvalume" />
        </label>

        <label className="md:col-span-2 block">
          <Label>Categoria *</Label>
          <Select name="categoria" required defaultValue={material?.categoria ?? ''}>
            <option value="" disabled>
              Escolha…
            </option>
            {CATEGORIAS_MATERIAL.map((c) => (
              <option key={c.valor} value={c.valor}>
                {c.rotulo}
              </option>
            ))}
          </Select>
        </label>

        <label className="block">
          <Label>Unidade *</Label>
          <Select name="unidade" required defaultValue={material?.unidade ?? 'kg'}>
            {UNIDADES_MATERIAL.map((u) => (
              <option key={u.valor} value={u.valor}>
                {u.rotulo}
              </option>
            ))}
          </Select>
        </label>

        <label className="md:col-span-2 block">
          <Label>Peso por unidade (kg)</Label>
          <Input
            name="peso_kg_por_unidade"
            inputMode="decimal"
            defaultValue={material?.peso_kg_por_unidade != null ? String(material.peso_kg_por_unidade) : ''}
            placeholder="bobina/cola em kg = 1"
          />
          <p className="text-xs text-gray-500 mt-1">
            Obrigatório para material usado em receita — sem ele o peso da carga não fecha.
          </p>
        </label>

        <label className="md:col-span-2 block">
          <Label>Custo de referência (R$/unidade)</Label>
          <Input
            name="custo_referencia"
            inputMode="decimal"
            defaultValue={material?.custo_referencia != null ? String(material.custo_referencia) : ''}
            placeholder="usado quando não há custo médio"
          />
        </label>

        <label className="md:col-span-2 block">
          <Label>Custo médio (R$/unidade)</Label>
          <Input
            name="custo_medio"
            inputMode="decimal"
            defaultValue={material?.custo_medio != null ? String(material.custo_medio) : ''}
            placeholder="recalculado nas entradas de estoque"
          />
        </label>

        <label className="md:col-span-2 block">
          <Label>Mínimo em bobinas</Label>
          <Input
            name="min_bobinas"
            inputMode="decimal"
            defaultValue={material?.min_bobinas != null ? String(material.min_bobinas) : ''}
            placeholder="ex.: 4"
          />
        </label>

        <label className="md:col-span-2 block">
          <Label>Mínimo em kg</Label>
          <Input
            name="min_kg"
            inputMode="decimal"
            defaultValue={material?.min_kg != null ? String(material.min_kg) : ''}
            placeholder="ex.: 20.000"
          />
          <p className="text-xs text-gray-500 mt-1">Abaixo do mínimo o estoque marca BAIXO (vermelho) — hora de repor.</p>
        </label>

        <div className="md:col-span-6 flex justify-end">
          <Btn>{textoBotao}</Btn>
        </div>
      </form>
    </Card>
  )
}
