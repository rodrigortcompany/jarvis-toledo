// CONFIGURAÇÕES › INTEGRAÇÕES — tokens e acessos externos. SÓ ADMIN.
//
// Rodrigo (06/08/2026): "deixa algum lugar em Configurações do sistema (ADM
// somente) pra colocar os tokens, acesso, etc".

import Link from 'next/link'
import { db, exigirPapel } from '@/lib/data'
import { redirect } from 'next/navigation'
import { Badge, Card, Input, Label, PageHeader } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { AvisoDeRota } from '@/components/aviso'
import { mascarar } from '@/lib/integracoes'
import { salvarIntegracaoApi4com, testarApi4com } from './actions'

export default async function IntegracoesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  // ⚠️ Guard no SERVIDOR. Esconder o item de menu não protege nada: a rota é
  // alcançável digitando o endereço.
  try {
    await exigirPapel('admin')
  } catch {
    redirect('/sem-acesso')
  }
  const sp = await searchParams

  const { data } = await db()
    .from('toledo_integracoes')
    .select('api4com_token, api4com_webhook_secret, api4com_ativo, atualizado_em')
    .eq('id', 1)
    .maybeSingle()

  const tokenSalvo = mascarar(data?.api4com_token as string | null)
  const segredoSalvo = mascarar(data?.api4com_webhook_secret as string | null)
  const ativo = Boolean(data?.api4com_ativo)
  const doAmbiente = Boolean(process.env.API4COM_TOKEN) && !data?.api4com_token

  return (
    <div>
      <PageHeader titulo="Integrações" sub="Tokens e acessos de sistemas externos — somente administrador" />
      <AvisoDeRota ok={sp.ok} erro={sp.erro} />

      <Card className="max-w-3xl p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/api4com-marca.png" alt="API4COM" className="mb-1.5 h-7 w-auto" />
            <h2 className="sr-only">API4COM — telefonia</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              Ligar para o lead com um clique e registrar a chamada (quem ligou, quem atendeu, duração e gravação).
            </p>
          </div>
          <Badge v={ativo ? 'verde' : 'cinza'}>{ativo ? 'Ativa' : 'Desligada'}</Badge>
        </div>

        <form action={salvarIntegracaoApi4com} className="space-y-4">
          <label className="block">
            <Label>Token de acesso</Label>
            <Input
              name="api4com_token"
              type="password"
              autoComplete="off"
              placeholder={tokenSalvo ? `Salvo: ${tokenSalvo} — preencha só para trocar` : 'Cole o token da API4COM'}
            />
            <span className="mt-1 block text-[11px] text-gray-400">
              Gerado em <code>POST /api/v1/users/accessTokens</code> com <code>{'{ "ttl": -1 }'}</code> (não expira).
            </span>
          </label>

          <label className="block">
            <Label>Segredo do webhook</Label>
            <Input
              name="api4com_webhook_secret"
              type="password"
              autoComplete="off"
              placeholder={segredoSalvo ? `Salvo: ${segredoSalvo} — preencha só para trocar` : 'Invente um valor longo e aleatório'}
            />
            <span className="mt-1 block text-[11px] text-gray-400">
              Vai no cabeçalho <code>Authorization: Bearer …</code> que a central manda de volta. Sem ele, o endereço do
              webhook recusa tudo.
            </span>
          </label>

          <label className="flex items-center gap-2">
            <input type="checkbox" name="api4com_ativo" defaultChecked={ativo} className="h-4 w-4 rounded border-gray-300" />
            <span className="text-sm font-medium text-gray-700">Telefonia ligada</span>
          </label>

          <p className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-[11px] leading-relaxed text-gray-500">
            Campo em branco <strong>mantém</strong> o que já está salvo — a tela nunca mostra o valor inteiro de volta,
            só os últimos dígitos. Para trocar, cole o novo; para apagar, fale com o suporte.
            {doAmbiente && (
              <>
                {' '}
                <strong className="text-amber-700">
                  Hoje o token vem da variável de ambiente do servidor. Salvar aqui passa a valer no lugar dela.
                </strong>
              </>
            )}
          </p>

          <div className="flex flex-wrap justify-end gap-2">
            <BtnSubmit pendingText="Salvando…">Salvar</BtnSubmit>
          </div>
        </form>

        <form action={testarApi4com} className="mt-3 flex justify-end border-t border-gray-100 pt-3">
          <BtnSubmit variante="fantasma" pendingText="Testando…">
            Testar conexão
          </BtnSubmit>
        </form>
      </Card>

      <Card className="mt-4 max-w-3xl p-5">
        <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-gray-500">Depois de salvar</h3>
        <ol className="list-inside list-decimal space-y-1.5 text-sm text-gray-600">
          <li>
            Registrar o webhook na central apontando para{' '}
            <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">
              https://toledo.rtcompany.com.br/api/api4com/webhook
            </code>{' '}
            — o comando pronto está em <code>docs/API4COM.md</code>.
          </li>
          <li>
            Cadastrar o <strong>ramal</strong> de cada vendedora em{' '}
            <Link href="/painel/comercial/vendedores" className="text-verde-escuro underline">
              Cadências &amp; Vendedoras
            </Link>
            . Sem ramal, o botão de ligar continua desabilitado — a central toca no ramal antes de discar para o cliente.
          </li>
        </ol>
      </Card>
    </div>
  )
}
