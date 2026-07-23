// Form de máquina (criar/editar) — Server Component. ADENDO A1: os MODELOS de
// fabricação (tipos_produto) ficam explícitos em checkboxes, sem texto livre.

import { Btn, Card, Input, Label } from '@/components/ui'
import { TIPOS_PRODUTO, type MaquinaRow } from '@/app/painel/cadastros/shared'

export function FormMaquina({
  maquina,
  action,
  textoBotao,
}: {
  maquina?: MaquinaRow
  action: (fd: FormData) => Promise<void>
  textoBotao: string
}) {
  const marcados = new Set(maquina?.tipos_produto ?? [])
  return (
    <Card className="p-5">
      <form action={action} className="grid grid-cols-1 md:grid-cols-6 gap-4">
        {maquina && <input type="hidden" name="id" value={maquina.id} />}

        <label className="md:col-span-3 block">
          <Label>Nome da máquina *</Label>
          <Input name="nome" required defaultValue={maquina?.nome} placeholder="ex.: Perfiladeira Trapézio 25/40" />
        </label>

        <label className="block">
          <Label>Largura útil da telha (m)</Label>
          <Input
            name="largura_util_m"
            inputMode="decimal"
            defaultValue={maquina?.largura_util_m != null ? String(maquina.largura_util_m) : ''}
            placeholder="ex.: 0,98"
          />
        </label>

        <label className="block">
          <Label>Largura de bobina (m)</Label>
          <Input
            name="largura_bobina_aceita"
            inputMode="decimal"
            defaultValue={maquina?.largura_bobina_aceita != null ? String(maquina.largura_bobina_aceita) : ''}
            placeholder="ex.: 1,19"
          />
        </label>

        <label className="block">
          <Label>Capacidade (m²/dia)</Label>
          <Input
            name="capacidade_m2_dia"
            inputMode="decimal"
            defaultValue={maquina?.capacidade_m2_dia != null ? String(maquina.capacidade_m2_dia) : ''}
            placeholder="ex.: 800"
          />
        </label>

        <fieldset className="md:col-span-6">
          <Label>Modelos de fabricação — quais telhas esta máquina roda? *</Label>
          <div className="flex flex-wrap gap-x-6 gap-y-2 mt-1">
            {TIPOS_PRODUTO.map((t) => (
              <label key={t.valor} className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  name="tipos_produto"
                  value={t.valor}
                  defaultChecked={marcados.has(t.valor)}
                  className="h-4 w-4 accent-verde"
                />
                {t.rotulo}
              </label>
            ))}
          </div>
          <p className="text-xs text-gray-500 mt-2">
            O PCP usa isso pra sugerir a máquina certa na hora de distribuir a ordem de produção — e a capacidade m²/dia
            alimenta a previsão de prazo.
          </p>
        </fieldset>

        <div className="md:col-span-6 flex justify-end">
          <Btn>{textoBotao}</Btn>
        </div>
      </form>
    </Card>
  )
}
