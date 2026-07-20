// Notificações → Histórico de envios (admin-only). Server Component: lista os
// últimos avisos disparados ao cliente final (uazapi), com status, cliente e erro.
// Só observa — não muta. Guard via guardNotif().

import Link from 'next/link'
import { db, fmtData } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio, type BadgeVariante } from '@/components/ui'
import { guardNotif } from '@/app/painel/notificacoes/shared'
import type { EnvioRow } from '@/app/painel/notificacoes/tipos'
import { eventoInfo } from '@/domain/notificacao'

// Status do envio → cor do Badge.
const STATUS_BADGE: Record<string, BadgeVariante> = {
  ENVIADO: 'verde',
  ERRO: 'vermelho',
  AGENDADO: 'azul',
  SEM_CANAL: 'amarelo',
  PENDENTE: 'cinza',
}

export default async function HistoricoEnviosPage() {
  await guardNotif()

  const { data, error } = await db()
    .from('toledo_notif_envios')
    .select(
      'id, evento, telefone, corpo, status, erro, agendado_para, enviado_em, teste, created_at, pedido:pedido_id(numero), cliente:cliente_id(nome)',
    )
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw new Error(`Erro ao carregar o histórico de envios: ${error.message}`)
  const envios = (data ?? []) as unknown as EnvioRow[]

  const total = envios.length
  const enviados = envios.filter((e) => e.status === 'ENVIADO').length
  const erros = envios.filter((e) => e.status === 'ERRO').length
  const agendados = envios.filter((e) => e.status === 'AGENDADO').length

  return (
    <div>
      <PageHeader
        titulo="Histórico de envios"
        sub="Os últimos avisos disparados ao cliente final por WhatsApp — quando, para quem e com qual resultado"
        acoes={
          <Link
            href="/painel/notificacoes"
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            ← Voltar
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Total" valor={String(total)} sub="últimos 100 registros" />
        <Kpi titulo="Enviados" valor={String(enviados)} sub="entregues ao uazapi" v="verde" />
        <Kpi titulo="Erros" valor={String(erros)} sub="falharam no envio" v="vermelho" />
        <Kpi titulo="Agendados" valor={String(agendados)} sub="aguardando disparo" v="azul" />
      </div>

      {envios.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum aviso enviado ainda. Assim que um pedido acionar um gatilho, o disparo aparece aqui." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Quando</Th>
              <Th>Evento</Th>
              <Th>Cliente</Th>
              <Th>Telefone</Th>
              <Th>Status</Th>
              <Th>Detalhe</Th>
            </tr>
          </thead>
          <tbody>
            {envios.map((e) => {
              const info = eventoInfo(e.evento)
              return (
                <tr key={e.id}>
                  <Td className="whitespace-nowrap text-gray-600 tnum">{fmtData(e.created_at, true)}</Td>

                  <Td className="text-grafite">
                    <span className="font-medium">{info?.rotulo ?? e.evento}</span>
                    {e.teste && (
                      <Badge v="roxo" className="ml-2">
                        Teste
                      </Badge>
                    )}
                  </Td>

                  <Td className="text-grafite">{e.cliente?.nome ?? '—'}</Td>

                  <Td className="whitespace-nowrap text-gray-600 tnum">{e.telefone ?? '—'}</Td>

                  <Td>
                    <Badge v={STATUS_BADGE[e.status] ?? 'cinza'}>{e.status}</Badge>
                  </Td>

                  <Td className="max-w-xs">
                    {e.erro ? (
                      <span className="block truncate text-red-700" title={e.erro}>
                        {e.erro}
                      </span>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
