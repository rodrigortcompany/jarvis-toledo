'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase/browser'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setCarregando(true)
    const supabase = supabaseBrowser()
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
    setCarregando(false)
    if (error) {
      setErro('E-mail ou senha inválidos')
      return
    }
    router.push('/painel')
    router.refresh()
  }

  return (
    <main className="bg-toledo-verde min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="brand-rule rounded-t-2xl" />
        {/* Enter ENTRA: aqui não se salva nada, e é o que todo mundo espera (ver `enter-como-tab`). */}
        <form onSubmit={entrar} data-enter-envia className="bg-white rounded-b-2xl shadow-2xl p-8 space-y-5">
          <div className="flex flex-col items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/toledo-logo.png" alt="Toledo Metais" className="h-11 w-auto" />
            <p className="text-xs font-semibold uppercase tracking-widest text-verde mt-1">Sistema · OS</p>
            <p className="text-sm text-gray-500">Comercial · PCP · Logística</p>
          </div>

          <label className="block">
            <span className="text-sm font-medium text-gray-700">E-mail</span>
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-verde focus:border-verde"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-gray-700">Senha</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-verde focus:border-verde"
            />
          </label>

          {erro && <p className="text-sm text-red-600">{erro}</p>}

          <button
            type="submit"
            disabled={carregando}
            className="w-full rounded-lg bg-verde text-white font-semibold py-2.5 hover:bg-verde-escuro disabled:opacity-50 transition shadow-sm"
          >
            {carregando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        <p className="text-center text-xs text-white/40 mt-4">Toledo Metais · 16 anos</p>
      </div>
    </main>
  )
}
