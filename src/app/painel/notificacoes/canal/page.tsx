// Notificações → Canal (admin-only). Configura a conexão com a uazapi (base_url,
// instância, token, remetente) e liga/desliga o canal. Traz também um "Testar
// envio" que dispara uma mensagem real pela instância configurada. Server Component.

import Link from 'next/link'
import { db } from '@/lib/data'
import { Btn, Card, Input, Label, PageHeader, Textarea } from '@/components/ui'
import { guardNotif } from '@/app/painel/notificacoes/shared'
import { salvarConfig, enviarTesteAction } from '@/app/painel/notificacoes/actions'
import type { ConfigRow } from '@/app/painel/notificacoes/tipos'

export default async function CanalPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardNotif()
  const sp = await searchParams

  const { data } = await db()
    .from('toledo_notif_config')
    .select('base_url, instancia, token, numero_remetente, ativo')
    .eq('id', 1)
    .maybeSingle()
  const cfg = (data ?? null) as ConfigRow | null

  return (
    <div>
      <PageHeader
        titulo="Canal WhatsApp (uazapi)"
        sub="Conecte a instância que envia os avisos automáticos aos clientes — e faça um teste antes de ligar."
        acoes={
          <Link
            href="/painel/notificacoes"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            ← Voltar
          </Link>
        }
      />

      {sp.erro && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>
      )}
      {sp.ok && (
        <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>
      )}

      {/* FORM 1 — Configuração da instância */}
      <Card className="mb-6 p-5">
        <h2 className="text-sm font-bold text-grafite">Conexão</h2>
        <p className="mt-1 mb-4 text-xs text-gray-500">
          Dados da sua instância uazapi. O token fica guardado com segurança e nunca aparece nas telas do cliente.
        </p>

        <form action={salvarConfig} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="md:col-span-2 block">
            <Label>URL base (base_url)</Label>
            <Input name="base_url" defaultValue={cfg?.base_url ?? ''} placeholder="https://sua-instancia.uazapi.com" />
            <p className="mt-1 text-xs text-gray-500">Endereço do servidor uazapi, sem barra no final.</p>
          </label>

          <label className="block">
            <Label>Instância</Label>
            <Input name="instancia" defaultValue={cfg?.instancia ?? ''} placeholder="nome-da-instancia" />
            <p className="mt-1 text-xs text-gray-500">O identificador da instância na uazapi.</p>
          </label>

          <label className="block">
            <Label>Token</Label>
            <Input type="password" name="token" defaultValue={cfg?.token ?? ''} placeholder="••••••••••••" autoComplete="off" />
            <p className="mt-1 text-xs text-gray-500">Chave de acesso da instância. Fica oculta por segurança.</p>
          </label>

          <label className="md:col-span-2 block">
            <Label>Número remetente</Label>
            <Input name="numero_remetente" defaultValue={cfg?.numero_remetente ?? ''} placeholder="55DDD9XXXXXXXX" />
            <p className="mt-1 text-xs text-gray-500">Número da Toledo que aparece como remetente — só informativo.</p>
          </label>

          <label className="md:col-span-2 flex items-start gap-2.5">
            <input
              type="checkbox"
              name="ativo"
              defaultChecked={cfg?.ativo ?? false}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde"
            />
            <span className="text-sm text-gray-700">
              <span className="font-medium text-grafite">Canal ativo — pode enviar.</span>
              <span className="block text-xs text-gray-500">
                Desmarcado, nenhum aviso automático sai. Deixe ligado só depois de testar abaixo.
              </span>
            </span>
          </label>

          <div className="md:col-span-2 flex justify-end">
            <Btn>Salvar canal</Btn>
          </div>
        </form>
      </Card>

      {/* FORM 2 — Testar envio */}
      <Card className="p-5">
        <h2 className="text-sm font-bold text-grafite">Testar envio</h2>
        <p className="mt-1 mb-4 text-xs text-gray-500">
          Manda uma mensagem real pela instância. Só funciona com o canal <b>configurado e ativo</b> — salve acima primeiro.
        </p>

        <form action={enviarTesteAction} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block">
            <Label>Telefone de destino</Label>
            <Input name="telefone" required placeholder="55DDD9..." inputMode="numeric" />
            <p className="mt-1 text-xs text-gray-500">Com código do país e DDD, só números.</p>
          </label>

          <label className="md:col-span-2 block">
            <Label>Mensagem (opcional)</Label>
            <Textarea name="corpo" placeholder="Deixe em branco para enviar uma mensagem de teste padrão." />
          </label>

          <div className="md:col-span-2 flex justify-end">
            <Btn variante="secundario">Enviar teste</Btn>
          </div>
        </form>
      </Card>
    </div>
  )
}
