'use server'

// Equipe (Fase 2 / CRM) — server actions administrativas. O admin cria os logins
// do time (auth user + perfil), alterna ativo e troca papel. Admin-only.
// CONVENTIONS #1: exigirPapel no topo. #2: auditar() em toda mutação.

// `server-only` além do 'use server': este arquivo lê a SERVICE ROLE KEY pra
// falar com a Admin API do Auth. Se alguém tirar o 'use server' num refactor,
// o build QUEBRA aqui em vez de a chave escorregar pro bundle do navegador.
import 'server-only'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { AcessoNegado, auditar, db, exigirPapel } from '@/lib/data'
import { authAdmin } from '@/lib/auth-admin'
import { lerEdicaoCadastro, validarEmail, validarNome, validarSenhaNova } from '@/domain/cadastro-usuario'
import { auditoriaDoCadastro, salvarCadastro } from '@/lib/cadastro-usuario'
import { emailDoLogin } from '@/lib/auth-admin'
import type { Perfil } from '@/lib/supabase/server'
import { guardEquipe } from '@/app/painel/crm/shared'
import { papelValido } from '@/app/painel/equipe/papeis'
import { credenciaisApi4com } from '@/lib/integracoes'
import { nomeParaApi4com, proximoRamalLivre, senhaDeRamal } from '@/domain/ramal'
import type { NovaVendedoraPayload, ResultadoCRM } from '@/app/painel/crm/tipos'
import { randomBytes } from 'node:crypto'

const ROTA = '/painel/equipe'

// ── Criar pessoa (auth user + perfil) ───────────────────────────────────────

export async function criarPessoa(payload: NovaVendedoraPayload): Promise<ResultadoCRM> {
  try {
    // ⚠️ exigirPapel('admin') com o argumento: SEM ele a checagem é desligada
    // e qualquer usuário logado poderia criar login e escolher o papel.
    const { perfil } = await exigirPapel('admin')
    // Mesma regra da edição de cadastro (domain/cadastro-usuario): criar e editar
    // não podem aceitar senhas diferentes.
    const vNome = validarNome(payload.nome)
    if (!vNome.ok) return { ok: false, erro: vNome.erro }
    const vEmail = validarEmail(payload.email)
    if (!vEmail.ok) return { ok: false, erro: vEmail.erro }
    const vSenha = validarSenhaNova(payload.senha)
    if (!vSenha.ok) return { ok: false, erro: vSenha.erro }
    const nome = vNome.valor
    const email = vEmail.valor
    const senha = vSenha.valor
    if (!papelValido(payload.papel)) return { ok: false, erro: 'Selecione um papel válido.' }

    // 1) Cria o usuário no Supabase Auth já confirmado (login liberado na hora).
    const admin = authAdmin()
    const { data: criado, error: authErr } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
    })
    if (authErr || !criado?.user) {
      const m = authErr?.message ?? ''
      if (/already|registered|exist|duplicate/i.test(m)) {
        return { ok: false, erro: 'Já existe um acesso com esse e-mail.' }
      }
      return { ok: false, erro: `Não deu pra criar o acesso: ${m || 'erro no Auth'}.` }
    }
    const userId = criado.user.id

    // 2) Cria o perfil Toledo. Se falhar, remove o auth user pra não deixar órfão.
    const insert = { user_id: userId, nome, papel: payload.papel, ativo: true }
    const { error: perfilErr } = await db().from('toledo_profiles').insert(insert)
    if (perfilErr) {
      await admin.auth.admin.deleteUser(userId).catch(() => {})
      if (/duplicate|unique|already/i.test(perfilErr.message)) {
        return { ok: false, erro: 'Essa pessoa já tem um perfil cadastrado.' }
      }
      return { ok: false, erro: `Acesso criado, mas falhou o perfil: ${perfilErr.message}.` }
    }

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'equipe.criar_pessoa',
      entidade: 'profile',
      entidade_id: userId,
      depois: { nome, papel: payload.papel, email },
    })
    revalidatePath(ROTA)
    return { ok: true, id: userId }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, erro: e.message }
    return { ok: false, erro: `Falha ao criar pessoa: ${e instanceof Error ? e.message : 'erro'}` }
  }
}

// ── Editar cadastro (nome, e-mail, senha) ────────────────────────────────────

/**
 * O ADMIN EDITA TUDO (Rodrigo, 14/09/2026: "coloque função de editar usuário
 * (nome, email, senha), o adm edita tudo").
 *
 * Senha digitada pelo admin, diferente de `redefinirSenha` (que gera uma): aqui é
 * para quando a pessoa está do lado e escolhe. Não pede a senha atual de ninguém —
 * é o admin; a própria pessoa troca a dela em "Meu cadastro", e lá a atual é pedida.
 */
export async function editarCadastroPessoa(fd: FormData): Promise<void> {
  const { perfil } = await guardEquipe() // admin
  const userId = String(fd.get('user_id') ?? '')
  const destino = `${ROTA}/${userId}`
  if (!userId) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não informada.')}`)

  const { data: alvo } = await db().from('toledo_profiles').select('user_id, nome').eq('user_id', userId).maybeSingle()
  if (!alvo) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não encontrada.')}`)
  const emailAtual = await emailDoLogin(userId)

  const lido = lerEdicaoCadastro(
    { nome: fd.get('nome'), email: fd.get('email'), senha: fd.get('senha'), confirmacao: fd.get('confirmacao') },
    { nome: alvo!.nome as string, email: emailAtual },
  )
  if (!lido.ok) redirect(`${destino}?erro=${encodeURIComponent(lido.erro)}`)
  const e = lido.valor
  if (!e.mudouNome && !e.mudouEmail && !e.senha) redirect(`${destino}?ok=${encodeURIComponent('Nada mudou.')}`)

  const r = await salvarCadastro(userId, e)
  if (!r.ok) redirect(`${destino}?erro=${encodeURIComponent(r.erro)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'equipe.editar_cadastro',
    entidade: 'profile',
    entidade_id: userId,
    ...auditoriaDoCadastro({ nome: alvo!.nome as string, email: emailAtual }, e),
  })
  revalidatePath(ROTA)
  revalidatePath(destino)
  const partes = [e.mudouNome && 'nome', e.mudouEmail && 'e-mail', e.senha && 'senha'].filter(Boolean).join(', ')
  redirect(`${destino}?ok=${encodeURIComponent(`Cadastro de ${e.nome} salvo (${partes}).${e.mudouEmail ? ` O login agora é ${e.email}.` : ''}`)}`)
}

// ── Ativar / desativar acesso ────────────────────────────────────────────────

export async function alternarAtivoPessoa(fd: FormData): Promise<void> {
  const { perfil } = await guardEquipe() // admin (redireciona /sem-acesso se não for)
  const userId = String(fd.get('user_id') ?? '')
  const ativar = String(fd.get('ativar') ?? '') === 'true'
  if (!userId) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não informada.')}`)

  const { data: alvo } = await db()
    .from('toledo_profiles')
    .select('user_id, nome, ativo')
    .eq('user_id', userId)
    .maybeSingle()
  if (!alvo) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não encontrada.')}`)

  // Trava de segurança: o admin logado não pode desativar o próprio acesso.
  if (userId === perfil.user_id && !ativar) {
    redirect(`${ROTA}?erro=${encodeURIComponent('Você não pode desativar o seu próprio acesso.')}`)
  }
  if (alvo!.ativo === ativar) redirect(ROTA) // nada a fazer

  const { error } = await db().from('toledo_profiles').update({ ativo: ativar }).eq('user_id', userId)
  if (error) redirect(`${ROTA}?erro=${encodeURIComponent(`Erro ao atualizar: ${error.message}`)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'equipe.alternar_ativo',
    entidade: 'profile',
    entidade_id: userId,
    antes: { ativo: alvo!.ativo },
    depois: { ativo: ativar },
  })
  revalidatePath(ROTA)
  redirect(`${ROTA}?ok=${encodeURIComponent(ativar ? `Acesso de ${alvo!.nome} reativado.` : `Acesso de ${alvo!.nome} desativado.`)}`)
}

// ── Trocar papel ─────────────────────────────────────────────────────────────

export async function mudarPapel(fd: FormData): Promise<void> {
  const { perfil } = await guardEquipe() // admin
  const userId = String(fd.get('user_id') ?? '')
  const papel = String(fd.get('papel') ?? '')
  if (!userId) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não informada.')}`)
  if (!papelValido(papel)) redirect(`${ROTA}?erro=${encodeURIComponent('Papel inválido.')}`)

  const { data: alvo } = await db()
    .from('toledo_profiles')
    .select('user_id, nome, papel')
    .eq('user_id', userId)
    .maybeSingle()
  if (!alvo) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não encontrada.')}`)

  // Trava: o admin logado não pode remover o próprio acesso de administrador
  // (evita se trancar pra fora da gestão da equipe).
  if (userId === perfil.user_id && papel !== 'admin') {
    redirect(`${ROTA}?erro=${encodeURIComponent('Você não pode tirar o seu próprio acesso de administrador.')}`)
  }
  if (alvo!.papel === papel) redirect(ROTA) // sem mudança

  const { error } = await db().from('toledo_profiles').update({ papel }).eq('user_id', userId)
  if (error) redirect(`${ROTA}?erro=${encodeURIComponent(`Erro ao atualizar: ${error.message}`)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'equipe.mudar_papel',
    entidade: 'profile',
    entidade_id: userId,
    antes: { papel: alvo!.papel },
    depois: { papel },
  })
  revalidatePath(ROTA)
  redirect(`${ROTA}?ok=${encodeURIComponent(`Papel de ${alvo!.nome} atualizado.`)}`)
}

// ── Redefinir senha ──────────────────────────────────────────────────────────

/**
 * Gera uma senha nova para a pessoa e devolve UMA VEZ, para o admin repassar.
 *
 * PEDIDO (Rodrigo, 07/08/2026): "precisa ter como RESETAR senha, alguma coisa
 * assim".
 *
 * ⚠️ GERADA, não digitada pelo admin. Senha escolhida à mão vira "toledo123"
 * em todo mundo — e uma senha que o admin inventa é uma senha que ele lembra,
 * o que significa que ele pode entrar como a vendedora depois. Aleatória, ele
 * repassa e esquece.
 *
 * ⚠️ APARECE UMA VEZ E NÃO É GUARDADA. Vai na mensagem da tela e some no
 * próximo carregamento; a auditoria registra QUE mudou, nunca o valor.
 *
 * ⚠️ NÃO deslogo a pessoa das sessões abertas de propósito: se ela estiver no
 * meio de uma ligação ou montando um orçamento, derrubar na hora custa o
 * trabalho. A senha nova vale do próximo login em diante.
 */
export async function redefinirSenha(fd: FormData): Promise<void> {
  const { perfil } = await guardEquipe() // admin
  const userId = String(fd.get('user_id') ?? '')
  if (!userId) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não informada.')}`)

  const { data: alvo } = await db()
    .from('toledo_profiles')
    .select('user_id, nome, ativo')
    .eq('user_id', userId)
    .maybeSingle()
  if (!alvo) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não encontrada.')}`)

  // Senha forte e legível de ditar por telefone: sem 0/O e 1/l, que viram erro
  // de digitação quando alguém repassa no WhatsApp ou lê em voz alta.
  const alfabeto = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const bytes = randomBytes(10)
  const nova = `Toledo@${Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join('')}`

  const { error } = await authAdmin().auth.admin.updateUserById(userId, { password: nova })
  if (error) {
    redirect(`${ROTA}?erro=${encodeURIComponent(`Não deu pra trocar a senha: ${error.message}`)}`)
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'equipe.redefinir_senha',
    entidade: 'profile',
    entidade_id: userId,
    // Registra o ATO, nunca a senha: a trilha é lida por mais gente que esta tela.
    depois: { alvo: alvo!.nome, senha_alterada: true },
  })

  revalidatePath(ROTA)
  redirect(
    `${ROTA}?ok=${encodeURIComponent(
      `Senha de ${alvo!.nome} redefinida: ${nova} — anote agora, ela não aparece de novo. Peça para trocar no primeiro acesso.`,
    )}`,
  )
}

// ── RAMAL NA API4COM ────────────────────────────────────────────────────────

/**
 * Cria o ramal da vendedora na central e vincula ao usuário.
 *
 * Rodrigo, 21/08/2026: "cada vendedor tem que ter um ramal mesmo, obrigatório"
 * — porque o painel de ligações POR vendedora só existe se a ligação nascer
 * separada. Ver `domain/ramal` para a regra do número.
 *
 * 🔴 ISTO GASTA DINHEIRO DO CLIENTE. Desde agosto de 2025 a API4COM cobra
 * mensalidade por ramal (o pré-pago por minuto acabou). Por isso:
 *   · é AÇÃO EXPLÍCITA, nunca efeito colateral de salvar um cadastro;
 *   · a tela diz o número e o custo ANTES do clique;
 *   · se o usuário já tem ramal, esta função recusa em vez de criar um segundo.
 *
 * ⚠️ A LISTA DA CENTRAL É A FONTE DO NÚMERO, não o nosso banco. Alguém pode ter
 * criado um ramal à mão no painel deles; escolher o próximo número por um
 * contador nosso criaria duplicata na central e o webphone registraria no ramal
 * de outra pessoa.
 */
export async function criarRamalApi4com(formData: FormData): Promise<void> {
  const userId = String(formData.get('user_id') ?? '').trim()
  const destino = `/painel/equipe/${userId}`
  if (!userId) redirect('/painel/equipe')

  let perfil: Perfil
  try {
    perfil = (await guardEquipe()).perfil
  } catch {
    redirect(`${destino}?erro=${encodeURIComponent('Sem permissão para criar ramal.')}`)
  }

  const { data: vend } = await db()
    .from('toledo_vendedores')
    .select('user_id, apelido, email_comercial, ramal_api4com')
    .eq('user_id', userId)
    .maybeSingle()
  if (!vend) redirect(`${destino}?erro=${encodeURIComponent('Vendedor não encontrado.')}`)
  if (String(vend.ramal_api4com ?? '').trim()) {
    redirect(`${destino}?erro=${encodeURIComponent('Este usuário já tem ramal. Um segundo ramal seria uma mensalidade a mais.')}`)
  }

  const { data: prof } = await db().from('toledo_profiles').select('nome').eq('user_id', userId).maybeSingle()
  const nome = String(prof?.nome ?? vend.apelido ?? '').trim()

  const cred = await credenciaisApi4com()
  if (!cred.ativo || !cred.token) {
    redirect(`${destino}?erro=${encodeURIComponent('Integração API4COM desligada ou sem token. Configure em Configurações › Integrações.')}`)
  }

  // 1. O que já existe na CENTRAL — é ela que dita o próximo número livre.
  let ocupados: string[] = []
  try {
    const r = await fetch('https://api.api4com.com/api/v1/extensions', {
      headers: { Authorization: cred.token },
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    })
    if (!r.ok) throw new Error(`a central respondeu ${r.status}`)
    const lista = (await r.json()) as { ramal?: string }[]
    ocupados = (Array.isArray(lista) ? lista : []).map((x) => String(x.ramal ?? ''))
  } catch (e) {
    // ⚠️ NÃO CRIAR ÀS CEGAS. Sem ler a central não dá para saber o número livre,
    // e chutar cria duplicata — o webphone registraria no ramal de outra pessoa.
    redirect(`${destino}?erro=${encodeURIComponent(`Não deu para ler os ramais da central (${e instanceof Error ? e.message : 'erro'}). Nada foi criado.`)}`)
  }

  const ramal = proximoRamalLivre(ocupados)
  if (!ramal) redirect(`${destino}?erro=${encodeURIComponent('A faixa de ramais (1000–1999) está cheia.')}`)

  // 2. Cria na central.
  const { first_name, last_name } = nomeParaApi4com(nome)
  const senha = senhaDeRamal()
  const email = String(vend.email_comercial ?? '').trim() || `${ramal}@toledometais.com`

  let criado: { id?: number; ramal?: string } | null = null
  try {
    const r = await fetch('https://api.api4com.com/api/v1/extensions', {
      method: 'POST',
      headers: { Authorization: cred.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ramal, senha, first_name, last_name, email_address: email, gravar_audio: 1 }),
      signal: AbortSignal.timeout(25_000),
    })
    const corpo = await r.text()
    if (!r.ok) throw new Error(`${r.status} — ${corpo.slice(0, 200)}`)
    criado = JSON.parse(corpo) as { id?: number; ramal?: string }
  } catch (e) {
    redirect(`${destino}?erro=${encodeURIComponent(`A central recusou criar o ramal: ${e instanceof Error ? e.message : 'erro'}`)}`)
  }

  // 3. Vincula. Se ESTE passo falhar, o ramal existe lá e não aqui — por isso a
  // mensagem diz o número, para dar para colar à mão sem criar um segundo (e
  // pagar duas mensalidades pela mesma pessoa).
  const { error: eVinc } = await db().from('toledo_vendedores').update({ ramal_api4com: ramal }).eq('user_id', userId)
  if (eVinc) {
    redirect(`${destino}?erro=${encodeURIComponent(`Ramal ${ramal} FOI criado na central, mas não vinculou aqui: ${eVinc.message}. Cole o número no cadastro à mão — não crie outro.`)}`)
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'equipe.criar_ramal_api4com',
    entidade: 'toledo_vendedores',
    entidade_id: userId,
    depois: { ramal, id_na_central: criado?.id ?? null },
  })

  revalidatePath(destino)
  revalidatePath('/painel/equipe')
  redirect(`${destino}?ok=${encodeURIComponent(`Ramal ${ramal} criado e vinculado. A senha fica na central — o webphone busca sozinho.`)}`)
}
