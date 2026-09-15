// O FORMULÁRIO DE CADASTRO DE LOGIN — o mesmo para o admin editando alguém (Equipe)
// e para a pessoa editando a si mesma (Meu cadastro). Um lugar só: se os dois
// divergissem, um deles acabaria aceitando senha que o outro recusa.

import { Input, Label } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { SENHA_MINIMA } from '@/domain/cadastro-usuario'

export function FormCadastro({
  acao,
  userId,
  nome,
  email,
  pedirSenhaAtual,
}: {
  acao: (fd: FormData) => Promise<void>
  /** Só na edição pelo admin. Em "Meu cadastro" o alvo vem da sessão, nunca do form. */
  userId?: string
  nome: string
  email: string | null
  /** Na própria conta, trocar e-mail ou senha pede a atual. */
  pedirSenhaAtual: boolean
}) {
  return (
    <form action={acao} className="space-y-4">
      {userId && <input type="hidden" name="user_id" value={userId} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <Label>Nome</Label>
          <Input name="nome" defaultValue={nome} required minLength={2} maxLength={80} autoComplete="name" />
        </label>
        <label className="block">
          <Label>E-mail de login</Label>
          <Input name="email" type="email" defaultValue={email ?? ''} required autoComplete="email" />
          <span className="mt-1 block text-[11px] text-gray-500">É com ele que se entra no sistema.</span>
        </label>
      </div>

      <fieldset className="rounded-lg border border-gray-200 p-3">
        <legend className="px-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">Trocar a senha</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <Label>Senha nova</Label>
            <Input name="senha" type="password" minLength={SENHA_MINIMA} maxLength={72} autoComplete="new-password" placeholder="Em branco mantém a atual" />
          </label>
          <label className="block">
            <Label>Confirmar a senha nova</Label>
            <Input name="confirmacao" type="password" maxLength={72} autoComplete="new-password" />
          </label>
        </div>
        <p className="mt-2 text-[11px] text-gray-500">Pelo menos {SENHA_MINIMA} caracteres.</p>
      </fieldset>

      {pedirSenhaAtual && (
        <label className="block sm:max-w-sm">
          <Label>Senha atual</Label>
          <Input name="senha_atual" type="password" autoComplete="current-password" />
          <span className="mt-1 block text-[11px] text-gray-500">Só é pedida para trocar o e-mail ou a senha.</span>
        </label>
      )}

      <div className="flex justify-end">
        <BtnSubmit pendingText="Salvando…">Salvar cadastro</BtnSubmit>
      </div>
    </form>
  )
}
