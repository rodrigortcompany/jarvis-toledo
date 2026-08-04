// ETAPAS DO FUNIL — ordem, nome, criação e desativação com destino dos leads.
// Só Kaique e Jefferson (guard nas actions). Server Component: lê a tabela e a
// contagem de negócios por etapa; as ações são forms com server action.

import Link from 'next/link'
import { db } from '@/lib/data'
import { Badge, Card, Input, PageHeader, Select, Tabela, Td, Th } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { guardComercial } from '@/app/painel/comercial/shared'
import { etapasAtivas, type EtapaConfig } from '@/domain/etapas-funil'
import { criarEtapa, desativarEtapa, reativarEtapa, renomearEtapa, reordenarEtapa } from './actions'

export default async function EtapasPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardComercial()
  const sp = await searchParams

  const [{ data: etapasData }, { data: negocios }] = await Promise.all([
    db().from('toledo_etapas_funil').select('*').order('ordem'),
    db().from('toledo_negocios').select('etapa').limit(5000),
  ])
  const etapas = (etapasData ?? []) as EtapaConfig[]

  // Contagem por etapa: é o número que decide se a desativação exige destino.
  const leadsPor = new Map<string, number>()
  for (const n of negocios ?? []) {
    const k = n.etapa as string
    leadsPor.set(k, (leadsPor.get(k) ?? 0) + 1)
  }

  const ativas = etapasAtivas(etapas)
  const inativas = etapas.filter((e) => !e.ativo)

  return (
    <div>
      <PageHeader
        titulo="Etapas do funil"
        sub="A ordem aqui é a ordem das colunas no funil de vendas"
        acoes={
          <Link
            href="/painel/comercial"
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            ← Voltar
          </Link>
        }
      />

      {sp.ok && <Card className="mb-4 border-green-300 bg-green-50 p-3 text-sm text-green-800">{sp.ok}</Card>}
      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}

      <Tabela>
        <thead>
          <tr>
            <Th>Ordem</Th>
            <Th>Etapa</Th>
            <Th className="text-right">Negócios</Th>
            <Th>Situação</Th>
            <Th>Ações</Th>
          </tr>
        </thead>
        <tbody>
          {ativas.map((e, i) => {
            const leads = leadsPor.get(e.chave) ?? 0
            const destinos = ativas.filter((x) => x.chave !== e.chave)
            return (
              <tr key={e.chave} className="align-top hover:bg-gray-50">
                <Td className="whitespace-nowrap">
                  <div className="flex items-center gap-1">
                    <form action={reordenarEtapa}>
                      <input type="hidden" name="chave" value={e.chave} />
                      <input type="hidden" name="direcao" value="cima" />
                      <BtnSubmit variante="fantasma" className="!px-2 !py-1" pendingText="…">
                        ↑
                      </BtnSubmit>
                    </form>
                    <form action={reordenarEtapa}>
                      <input type="hidden" name="chave" value={e.chave} />
                      <input type="hidden" name="direcao" value="baixo" />
                      <BtnSubmit variante="fantasma" className="!px-2 !py-1" pendingText="…">
                        ↓
                      </BtnSubmit>
                    </form>
                    <span className="ml-1 text-xs text-gray-400">{i + 1}º</span>
                  </div>
                </Td>

                <Td>
                  <form action={renomearEtapa} className="flex items-center gap-2">
                    <input type="hidden" name="chave" value={e.chave} />
                    <Input name="rotulo" defaultValue={e.rotulo} className="!w-56" />
                    <BtnSubmit variante="fantasma" className="!py-1 text-xs" pendingText="…">
                      Salvar
                    </BtnSubmit>
                  </form>
                  <span className="mt-0.5 block text-[11px] text-gray-400">{e.chave}</span>
                </Td>

                <Td className="text-right font-semibold">{leads}</Td>

                <Td>
                  {e.sistema ? (
                    <Badge v="roxo">Sistema</Badge>
                  ) : e.no_board ? (
                    <Badge v="verde">No funil</Badge>
                  ) : (
                    <Badge v="cinza">Terminal</Badge>
                  )}
                </Td>

                <Td>
                  {e.sistema ? (
                    // VENDIDO dispara a geração do orçamento; PERDIDO exige
                    // motivo. Não é proteção decorativa: sem elas o funil não
                    // fecha venda.
                    <span className="text-xs text-gray-400">O funil depende dela</span>
                  ) : (
                    <form action={desativarEtapa} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="chave" value={e.chave} />
                      {leads > 0 && (
                        <Select name="destino" className="!w-44" defaultValue="">
                          <option value="">Mover os {leads} para…</option>
                          {destinos.map((d) => (
                            <option key={d.chave} value={d.chave}>
                              {d.rotulo}
                            </option>
                          ))}
                        </Select>
                      )}
                      <BtnSubmit variante="perigo" className="!py-1 text-xs" pendingText="…">
                        Desativar
                      </BtnSubmit>
                    </form>
                  )}
                </Td>
              </tr>
            )
          })}
        </tbody>
      </Tabela>

      {/* Nova etapa */}
      <Card className="mt-6 p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">Nova etapa</h2>
        <form action={criarEtapa} className="flex flex-wrap items-center gap-2">
          <Input name="rotulo" placeholder="ex.: Pós-venda" className="!w-64" />
          <BtnSubmit pendingText="Criando…">Criar etapa</BtnSubmit>
        </form>
        <p className="mt-2 text-xs text-gray-400">
          Entra antes de Ganho e Perdido, que ficam sempre no fim — é onde o funil termina.
        </p>
      </Card>

      {inativas.length > 0 && (
        <Card className="mt-6 p-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">Desativadas</h2>
          <ul className="space-y-2">
            {inativas.map((e) => (
              <li key={e.chave} className="flex items-center justify-between text-sm">
                <span className="text-gray-600">
                  {e.rotulo} <span className="text-gray-400">· {leadsPor.get(e.chave) ?? 0} negócio(s)</span>
                </span>
                <form action={reativarEtapa}>
                  <input type="hidden" name="chave" value={e.chave} />
                  <BtnSubmit variante="fantasma" className="!py-1 text-xs" pendingText="…">
                    Reativar
                  </BtnSubmit>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
