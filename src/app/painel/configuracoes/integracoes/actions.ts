'use server'

// CREDENCIAIS DE INTEGRAÇÃO — só ADMIN.
//
// Rodrigo (06/08/2026): "deixa algum lugar em Configurações do sistema (ADM
// somente) pra colocar os tokens, acesso, etc".

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'

const ROTA = '/painel/configuracoes/integracoes'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

export async function salvarIntegracaoApi4com(formData: FormData): Promise<void> {
  let userId: string
  try {
    // ⚠️ SÓ ADMIN. Token de telefonia liga para qualquer número no mundo e a
    // conta é da Toledo — não é configuração de operação.
    userId = (await exigirPapel('admin')).perfil.user_id
  } catch {
    ir('erro', 'Só um administrador mexe nas integrações.')
  }

  const txt = (n: string) => String(formData.get(n) ?? '').trim()
  const token = txt('api4com_token')
  const segredo = txt('api4com_webhook_secret')
  const ativo = formData.get('api4com_ativo') === 'on'

  const { data: atual } = await db()
    .from('toledo_integracoes')
    .select('api4com_token, api4com_webhook_secret, api4com_ativo')
    .eq('id', 1)
    .maybeSingle()

  // ⚠️ CAMPO VAZIO NÃO APAGA O TOKEN. A tela nunca mostra o valor atual (só os
  // últimos dígitos), então o campo chega vazio em TODO salvamento — tratar
  // vazio como "apagar" derrubaria a telefonia sempre que alguém mudasse só o
  // interruptor de ligado/desligado.
  const patch: Record<string, unknown> = {
    id: 1,
    api4com_ativo: ativo,
    atualizado_em: new Date().toISOString(),
    atualizado_por: userId,
  }
  if (token) patch.api4com_token = token
  if (segredo) patch.api4com_webhook_secret = segredo

  if (ativo && !token && !atual?.api4com_token) {
    ir('erro', 'Para ativar, informe o token da API4COM.')
  }
  if (ativo && !segredo && !atual?.api4com_webhook_secret) {
    ir('erro', 'Para ativar, informe o segredo do webhook — sem ele a central não consegue registrar as ligações.')
  }

  const { error } = await db().from('toledo_integracoes').upsert(patch, { onConflict: 'id' })
  if (error) ir('erro', `Erro ao salvar: ${error.message}`)

  // ⚠️ A AUDITORIA NÃO GUARDA O SEGREDO — registra que MUDOU, não o valor.
  // Trilha de auditoria é lida por mais gente que a tela de integração.
  await auditar({
    usuario_id: userId,
    acao: 'config.integracao_api4com',
    entidade: 'toledo_integracoes',
    entidade_id: '1',
    antes: { ativo: Boolean(atual?.api4com_ativo), tinha_token: Boolean(atual?.api4com_token) },
    depois: { ativo, token_alterado: Boolean(token), segredo_alterado: Boolean(segredo) },
  })

  revalidatePath(ROTA)
  ir('ok', ativo ? 'Telefonia ativada.' : 'Configuração salva. Telefonia desligada.')
}

/**
 * Testa o token contra a API4COM de verdade.
 *
 * ⚠️ Vale mais que validar formato: token com a cara certa e sem permissão
 * falha só na hora em que a vendedora clicar em Ligar, na frente do cliente.
 */
export async function testarApi4com(): Promise<void> {
  try {
    await exigirPapel('admin')
  } catch {
    ir('erro', 'Só um administrador testa a integração.')
  }

  const { data } = await db().from('toledo_integracoes').select('api4com_token').eq('id', 1).maybeSingle()
  const token = String(data?.api4com_token ?? process.env.API4COM_TOKEN ?? '').trim()
  if (!token) ir('erro', 'Nenhum token salvo para testar.')

  try {
    // HEAD em accessTokens é o jeito da própria API4COM validar um token.
    const r = await fetch('https://api.api4com.com/api/v1/users/accessTokens', {
      method: 'HEAD',
      headers: { Authorization: token },
      signal: AbortSignal.timeout(15_000),
    })
    if (r.status === 401 || r.status === 403) ir('erro', 'A API4COM recusou o token (401). Confira se copiou inteiro.')
    if (!r.ok && r.status >= 500) ir('erro', `A central respondeu ${r.status} — tente de novo em instantes.`)
    ir('ok', `Token aceito pela API4COM (HTTP ${r.status}). Falta o ramal de cada vendedora para ligar.`)
  } catch (e) {
    // redirect() do Next lança — não pode ser confundido com falha de rede.
    if (e && typeof e === 'object' && 'digest' in e) throw e
    ir('erro', `Não consegui falar com a central: ${e instanceof Error ? e.message : 'erro de rede'}`)
  }
}
