// A PAREDE DA FÁBRICA — casca de servidor. Pública, sem sessão (ver
// `ehRotaDaParedeTv` no middleware): quem tem o código vê os painéis ligados.
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { podePassarTv, resolverCodigoTv } from '@/app/painel/painel-tv/shared'
import { montarDadosTv } from '@/app/api/tv/[codigo]/payload'
import { Parede } from '@/app/tv/[codigo]/parede'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Toledo Metais · Painel TV',
  robots: { index: false, follow: false },
  // 🔴 A URL desta página carrega a credencial (`/tv/<CÓDIGO>`). Sem isto, um
  // recurso externo que a página puxe um dia receberia o código no `Referer`.
  referrer: 'no-referrer',
}

export default async function ParedeTvPage({ params }: { params: Promise<{ codigo: string }> }) {
  // 🔴 O RATE LIMIT VEM ANTES DE RESOLVER O CÓDIGO, aqui também. Sem isso a
  // própria página vira o caminho para varrer códigos (404 × 200), contornando
  // o limite que a rota de dados aplica. Estourou: a MESMA resposta de código
  // errado — um 429 aqui diria "você acertou o formato, tente mais devagar".
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'sem-ip'
  if (!(await podePassarTv(ip))) notFound()

  const { codigo } = await params
  // 🔴 Erro de banco LANÇA daqui e cai no `error.tsx` deste segmento (a mesma
  // tela de "tentando de novo"), nunca no `notFound()` — ver `resolverCodigoTv`.
  const config = await resolverCodigoTv(codigo)
  if (!config) notFound()

  // 🔴 A primeira pintura sai daqui, já com os números: TV que liga na tomada
  // não pode ficar em tela vazia esperando o primeiro fetch do navegador.
  const inicial = await montarDadosTv(config)
  return <Parede inicial={inicial} codigo={config.codigo} />
}
