// Cadastros → Máquinas → Editar + MUDAR STATUS operacional (ADENDO A1) +
// histórico de status (EVENTO_STATUS entidade 'maquina') + inativar/reativar.

import { notFound } from 'next/navigation'
import { db, fmtData } from '@/lib/data'
import { Badge, Btn, Card, Input, Label, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardCadastros, infoStatusMaquina, STATUS_MAQUINA, type MaquinaRow } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { alternarAtivoMaquina, atualizarMaquina, mudarStatusMaquina } from '@/app/painel/cadastros/actions'
import { FormMaquina } from '@/app/painel/cadastros/maquinas/form'

interface EventoRow {
  id: string
  de: string | null
  para: string
  motivo: string | null
  ts: string
  usuario: { nome: string } | null
}

export default async function EditarMaquinaPage({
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
  const [{ data: maquina }, rEventos] = await Promise.all([
    svc.from('toledo_maquinas').select('*').eq('id', id).maybeSingle(),
    svc
      .from('toledo_eventos_status')
      .select('id, de, para, motivo, ts, usuario:toledo_profiles(nome)')
      .eq('entidade', 'maquina')
      .eq('entidade_id', id)
      .order('ts', { ascending: false })
      .limit(20),
  ])
  if (!maquina) notFound()
  const mq = maquina as unknown as MaquinaRow
  const eventos = (rEventos.data ?? []) as unknown as EventoRow[]
  const st = infoStatusMaquina(mq.status_operacional)

  return (
    <div>
      <PageHeader
        titulo={mq.nome}
        sub={`Máquina · ${st.rotulo.toLowerCase()} desde ${fmtData(mq.status_desde, true)}`}
        acoes={
          <div className="flex items-center gap-2">
            <Badge v={st.v}>{st.rotulo}</Badge>
            {mq.ativo ? <Badge v="verde">ATIVA</Badge> : <Badge v="vermelho">INATIVA</Badge>}
          </div>
        }
      />
      <CadastrosTabs ativa="maquinas" />
      <Banner erro={sp.erro} ok={sp.ok} />

      {/* ── Mudar status operacional (A1) ── */}
      <Card className="p-5 mb-4">
        <div className="flex items-start justify-between gap-4 flex-wrap mb-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Status operacional</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Está <Badge v={st.v}>{st.rotulo}</Badge> desde {fmtData(mq.status_desde, true)}
              {mq.status_motivo ? <> — motivo: {mq.status_motivo}</> : null}. Máquina QUEBRADA ou EM MANUTENÇÃO não
              recebe ordem de produção nova.
            </p>
          </div>
        </div>
        <form action={mudarStatusMaquina} className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <input type="hidden" name="id" value={mq.id} />
          <label className="md:col-span-2 block">
            <Label>Novo status</Label>
            <Select name="status_operacional" defaultValue={mq.status_operacional}>
              {STATUS_MAQUINA.map((s) => (
                <option key={s.valor} value={s.valor}>
                  {s.rotulo}
                </option>
              ))}
            </Select>
          </label>
          <label className="md:col-span-3 block">
            <Label>Motivo (obrigatório quando não está operando)</Label>
            <Input name="status_motivo" placeholder="ex.: rolamento travado / manutenção preventiva" />
          </label>
          <div>
            <Btn>Mudar status</Btn>
          </div>
        </form>
      </Card>

      <FormMaquina maquina={mq} action={atualizarMaquina} textoBotao="Salvar máquina" />

      {/* ── Histórico de status ── */}
      <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mt-6 mb-2">
        Histórico de status <span className="normal-case font-normal text-gray-400">(últimos 20)</span>
      </h2>
      {eventos.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma mudança de status registrada ainda." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Quando</Th>
              <Th>De</Th>
              <Th>Para</Th>
              <Th>Motivo</Th>
              <Th>Quem</Th>
            </tr>
          </thead>
          <tbody>
            {eventos.map((e) => {
              const de = e.de ? infoStatusMaquina(e.de) : null
              const para = infoStatusMaquina(e.para)
              return (
                <tr key={e.id}>
                  <Td className="whitespace-nowrap">{fmtData(e.ts, true)}</Td>
                  <Td>{de ? <Badge v={de.v}>{de.rotulo}</Badge> : '—'}</Td>
                  <Td>
                    <Badge v={para.v}>{para.rotulo}</Badge>
                  </Td>
                  <Td className="text-gray-600">{e.motivo ?? '—'}</Td>
                  <Td className="text-gray-500">{e.usuario?.nome ?? '—'}</Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}

      <Card className="p-5 mt-4 flex items-center justify-between gap-4 flex-wrap">
        <p className="text-sm text-gray-500">
          {mq.ativo
            ? 'Inativar tira a máquina da distribuição de ordens — use QUEBRADA/MANUTENÇÃO para parada temporária.'
            : 'Reativar volta a máquina para a distribuição de ordens.'}
        </p>
        <form action={alternarAtivoMaquina}>
          <input type="hidden" name="id" value={mq.id} />
          <input type="hidden" name="ativo" value={mq.ativo ? '0' : '1'} />
          <Btn variante={mq.ativo ? 'perigo' : 'secundario'}>{mq.ativo ? 'Inativar máquina' : 'Reativar máquina'}</Btn>
        </form>
      </Card>
    </div>
  )
}
