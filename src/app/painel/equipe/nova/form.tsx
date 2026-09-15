'use client'

// Formulário de nova pessoa (Client Component): cria o login (auth + perfil)
// via criarPessoa. Só interação simples (useTransition + redirect no sucesso).
//
// O guard de admin vive na page.tsx ao lado — aqui é só a tela.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Btn, Card, Input, Label, PageHeader, Select } from '@/components/ui'
import { criarPessoa } from '@/app/painel/equipe/actions'
import { PAPEIS, type PapelValor } from '@/app/painel/equipe/papeis'
import { SENHA_MINIMA } from '@/domain/cadastro-usuario'

export function FormNovaPessoa() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [papel, setPapel] = useState<PapelValor>('vendedor')

  const dica = PAPEIS.find((p) => p.valor === papel)?.dica

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!nome.trim()) return setErro('Informe o nome da pessoa.')
    if (!email.trim().includes('@')) return setErro('Informe um e-mail válido para o login.')
    if (senha.length < SENHA_MINIMA) return setErro(`A senha precisa de pelo menos ${SENHA_MINIMA} caracteres.`)
    start(async () => {
      const r = await criarPessoa({ nome: nome.trim(), email: email.trim(), senha, papel })
      if (r.ok) {
        router.push(`/painel/equipe?ok=${encodeURIComponent(`${nome.trim()} já pode entrar com o e-mail e a senha.`)}`)
      } else {
        setErro(r.erro)
      }
    })
  }

  return (
    <div>
      <PageHeader titulo="Nova pessoa" sub="Cria o login e o papel de acesso ao painel" />

      <div className="max-w-lg">
        {erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{erro}</Card>}

        <Card className="p-5">
          <form onSubmit={enviar} className="space-y-4">
            <div>
              <Label>Nome</Label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="ex.: Maria Oliveira"
                autoFocus
              />
            </div>

            <div>
              <Label>E-mail (login)</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="pessoa@empresa.com.br"
                autoComplete="off"
              />
            </div>

            <div>
              <Label>Senha inicial</Label>
              <Input
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                placeholder={`mínimo ${SENHA_MINIMA} caracteres`}
                autoComplete="new-password"
              />
              <p className="mt-1 text-xs text-gray-400">
                A pessoa já entra com essa senha. Passe por um canal seguro; ela pode trocar depois.
              </p>
            </div>

            <div>
              <Label>Papel</Label>
              <Select value={papel} onChange={(e) => setPapel(e.target.value as PapelValor)}>
                {PAPEIS.map((p) => (
                  <option key={p.valor} value={p.valor}>
                    {p.rotulo}
                  </option>
                ))}
              </Select>
              {dica && <p className="mt-1 text-xs text-gray-500">{dica}</p>}
              <p className="mt-1 text-xs text-gray-400">
                O papel <b>Vendedor</b> é o único que entra no funil do CRM (vê apenas a própria carteira).
              </p>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <Btn type="submit" disabled={pending}>
                {pending ? 'Criando…' : 'Criar acesso'}
              </Btn>
              <Link href="/painel/equipe" className="text-sm text-gray-500 underline hover:text-gray-700">
                Cancelar
              </Link>
            </div>
          </form>
        </Card>
      </div>
    </div>
  )
}
