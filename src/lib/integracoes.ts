/**
 * CREDENCIAIS DE INTEGRAÇÃO — leitura no servidor, nunca no cliente.
 *
 * Rodrigo (06/08/2026): "deixa algum lugar em Configurações do sistema (ADM
 * somente) pra colocar os tokens".
 *
 * ⚠️ ESTE MÓDULO É SERVER-ONLY. Nada aqui pode virar import de componente
 * client — um `'use client'` acima da cadeia levaria o token para o bundle do
 * navegador, e aí ele estaria publicado para sempre.
 *
 * PRECEDÊNCIA: o que o admin gravou na tela MANDA; a variável de ambiente é
 * fallback. Assim quem já configurou no Vercel continua funcionando, e trocar
 * o token na tela não exige deploy.
 */

import { db } from '@/lib/data'

export interface CredenciaisApi4com {
  token: string | null
  webhookSecret: string | null
  ativo: boolean
}

export async function credenciaisApi4com(): Promise<CredenciaisApi4com> {
  const { data } = await db()
    .from('toledo_integracoes')
    .select('api4com_token, api4com_webhook_secret, api4com_ativo')
    .eq('id', 1)
    .maybeSingle()

  const limpo = (v: unknown): string | null => {
    const s = String(v ?? '').trim()
    return s || null
  }
  const doBanco = limpo(data?.api4com_token)
  const segredoBanco = limpo(data?.api4com_webhook_secret)

  return {
    token: doBanco ?? limpo(process.env.API4COM_TOKEN),
    webhookSecret: segredoBanco ?? limpo(process.env.API4COM_WEBHOOK_SECRET),
    // Desligado explicitamente na tela desliga de verdade, mesmo com token
    // válido — é o botão de pânico se a central começar a discar errado.
    ativo: data ? Boolean(data.api4com_ativo) : Boolean(process.env.API4COM_TOKEN),
  }
}

/**
 * Como o segredo aparece na tela: `••••••••3f2a`.
 *
 * ⚠️ Mostrar o valor inteiro num campo de formulário o coloca no HTML, no
 * histórico do navegador e em qualquer print de tela. Os últimos dígitos bastam
 * para o admin reconhecer QUAL token está lá sem poder copiá-lo de volta.
 */
export function mascarar(valor: string | null | undefined): string | null {
  const s = String(valor ?? '').trim()
  if (!s) return null
  return s.length <= 4 ? '••••' : `••••••••${s.slice(-4)}`
}
