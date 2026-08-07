'use server'

// CREDENCIAIS SIP DO PRÓPRIO RAMAL — para o discador dentro do Toledo OS.
//
// Rodrigo (07/08/2026): "quero dentro da própria tela do Toledo OS."
//
// A extensão do Chrome da API4COM é, no fundo, um webphone JsSIP registrado em
// `wss://<domínio>:6443`. Isso está no código da extensão deles, e é tudo que
// falta para o navegador ser o telefone — sem instalar nada.
//
// ⚠️ A SENHA SIP VAI PARA O NAVEGADOR. É inevitável: quem registra o ramal é o
// JavaScript da página. As defesas são o escopo e o alcance:
//   · devolve SÓ o ramal de QUEM PEDIU (nunca aceita ramal por parâmetro)
//   · quem não tem ramal cadastrado recebe `null`, não a lista de ninguém
//   · a senha é do RAMAL, não da conta API4COM: no pior caso alguém liga pelo
//     ramal, e toda ligação fica registrada com nome e hora
// Trocar a senha do ramal na central invalida o que vazou, sem derrubar o resto.

import { AcessoNegado, db, exigirPapel } from '@/lib/data'
import { credenciaisApi4com } from '@/lib/integracoes'

export interface CredenciaisSip {
  /** `wss://toledometaiscom.api4com.com:6443` */
  socket: string
  /** Domínio SIP = realm. */
  dominio: string
  /** O ramal (usuário SIP). */
  ramal: string
  senha: string
  nome: string
}

export async function minhasCredenciaisSip(): Promise<CredenciaisSip | null> {
  let userId: string
  let nome: string
  try {
    const { perfil } = await exigirPapel('vendedor', 'pcp', 'financeiro')
    userId = perfil.user_id
    nome = perfil.nome ?? ''
  } catch (e) {
    if (e instanceof AcessoNegado) return null
    return null
  }

  const { data: v } = await db().from('toledo_vendedores').select('ramal_api4com').eq('user_id', userId).maybeSingle()
  const ramal = String(v?.ramal_api4com ?? '').trim()
  if (!ramal) return null

  const cred = await credenciaisApi4com()
  if (!cred.ativo || !cred.token) return null

  // A senha do ramal vive na central, não no nosso banco — assim trocar por lá
  // vale na hora, sem precisar reconfigurar nada aqui.
  try {
    const r = await fetch('https://api.api4com.com/api/v1/extensions', {
      headers: { Authorization: cred.token },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    })
    if (!r.ok) return null
    const lista = (await r.json()) as { ramal?: string; senha?: string; domain?: string }[]
    // ⚠️ Casa pelo ramal DESTE usuário. Nunca aceitar o ramal por parâmetro:
    // seria entregar a senha de qualquer colega a quem pedisse.
    const meu = (Array.isArray(lista) ? lista : []).find((x) => String(x.ramal ?? '').trim() === ramal)
    if (!meu?.senha || !meu?.domain) return null

    return {
      socket: `wss://${meu.domain}:6443`,
      dominio: meu.domain,
      ramal,
      senha: meu.senha,
      nome: nome || ramal,
    }
  } catch {
    return null
  }
}
