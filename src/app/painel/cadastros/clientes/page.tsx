// Cadastros → Clientes: lista com telefones e cidades dos endereços.

import Link from 'next/link'
import { db } from '@/lib/data'
import { Badge, Card, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardCadastros, type ClienteRow } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs, LinkBtn } from '@/app/painel/cadastros/partes'

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  const svc = db()
  const [rClientes, rEnderecos] = await Promise.all([
    svc.from('toledo_clientes').select('*').order('nome'),
    svc.from('toledo_enderecos').select('cliente_id, cidade, uf'),
  ])
  if (rClientes.error) throw new Error(`Erro ao carregar clientes: ${rClientes.error.message}`)
  const clientes = (rClientes.data ?? []) as unknown as ClienteRow[]

  const cidadesPorCliente = new Map<string, string[]>()
  for (const e of rEnderecos.data ?? []) {
    if (!e.cidade) continue
    const rot = e.uf ? `${e.cidade}/${e.uf}` : String(e.cidade)
    const lista = cidadesPorCliente.get(String(e.cliente_id)) ?? []
    if (!lista.includes(rot)) lista.push(rot)
    cidadesPorCliente.set(String(e.cliente_id), lista)
  }

  return (
    <div>
      <PageHeader
        titulo="Clientes"
        sub="Clientes com telefones e endereços de entrega — janela e condições de descarga"
        acoes={<LinkBtn href="/painel/cadastros/clientes/novo">+ Novo cliente</LinkBtn>}
      />
      <CadastrosTabs ativa="clientes" />
      <Banner erro={sp.erro} ok={sp.ok} />

      {clientes.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum cliente cadastrado ainda." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Cliente</Th>
              <Th>Tipo</Th>
              <Th>CPF/CNPJ</Th>
              <Th>Telefones</Th>
              <Th>E-mail</Th>
              <Th>Cidades de entrega</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {clientes.map((c) => (
              <tr key={c.id}>
                <Td className="font-medium">
                  <Link href={`/painel/cadastros/clientes/${c.id}`} className="hover:text-verde">
                    {c.nome}
                  </Link>
                </Td>
                <Td>
                  <Badge v={c.tipo === 'PJ' ? 'roxo' : 'cinza'}>{c.tipo}</Badge>
                </Td>
                <Td className="text-gray-500">{c.cpf_cnpj ?? '—'}</Td>
                <Td className="text-gray-600 whitespace-nowrap">{c.telefones.join(' · ') || '—'}</Td>
                <Td className="text-gray-500">{c.email ?? '—'}</Td>
                <Td className="text-gray-500 text-xs">
                  {cidadesPorCliente.get(c.id)?.join(', ') ?? <Badge v="amarelo">SEM ENDEREÇO</Badge>}
                </Td>
                <Td>
                  <Link href={`/painel/cadastros/clientes/${c.id}`} className="text-sm font-semibold text-verde hover:underline">
                    Editar
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
