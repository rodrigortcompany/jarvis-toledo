import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { codigoPlausivel } from '@/domain/painel-tv'

// Rotas que respondem SEM sessão. Comparação EXATA, não `startsWith`: com
// prefixo, uma rota futura chamada /loginha ou /api/healthcheck nasceria
// pública sem ninguém perceber.
//
// /api/notif/cron entra aqui porque quem chama é um AGENDADOR (Vercel Cron ou
// cron do VPS), que não tem cookie de sessão — o middleware devolvia 307 pro
// login antes do handler rodar e as notificações D+7 nunca disparavam. A rota
// se autoprotege com NOTIF_CRON_SECRET, que é o modelo certo pra chamador de
// máquina.
// ⚠️ Igualdade EXATA, nunca startsWith (auditoria v4.8). Cada uma destas se
// autoprotege: o webhook da API4COM exige Bearer + timingSafeEqual e recusa
// tudo quando o segredo não está configurado. O do WhatsApp (roleta, 14/09/2026)
// segue o mesmo modelo, com o segredo em Configurações › Roleta do WhatsApp.
const ROTAS_PUBLICAS = ['/login', '/api/health', '/api/notif/cron', '/api/api4com/webhook', '/api/whatsapp/webhook']

/**
 * O layout do /painel precisa saber QUAL rota está sendo aberta pra checar a
 * permissão de tela, e Server Component não tem acesso ao pathname. O caminho
 * suportado é o middleware carimbar num header de REQUISIÇÃO, que o
 * `headers()` do RSC lê do outro lado.
 */
const HEADER_ROTA = 'x-toledo-rota'
/**
 * ⚠️ E o MÉTODO junto, que é o que torna o header acima seguro de usar como
 * base de autorização. Server action é um POST que pode ser disparado a partir
 * de QUALQUER rota — então a rota não diz nada sobre o que a ação faz. Só a
 * renderização de página (GET) pode ser autorizada pelo caminho.
 */
const HEADER_METODO = 'x-toledo-metodo'

/**
 * A parede da fábrica (`/tv/<CODIGO>`) e a rota de dados dela
 * (`/api/tv/<CODIGO>`) respondem sem sessão: a TV não tem login, o código é a
 * credencial de leitura.
 *
 * 🔴 A CONFERÊNCIA É ESTRITA DE PROPÓSITO. `startsWith('/tv')` abriria qualquer
 * coisa sob /tv, e aceitar qualquer segmento deixaria passar código de qualquer
 * tamanho. O código é a credencial: exatamente 6 caracteres do ALFABETO_TV,
 * conferidos pela MESMA função que o servidor usa (`codigoPlausivel`) — uma
 * regex copiada à mão aqui divergiria em silêncio do alfabeto do domínio (o do
 * RastreIA tem `L`, o do Toledo não).
 *
 * A rota de dados segue a mesma régua, e não `startsWith('/api/tv/')`: pelo
 * mesmo motivo do `ROTAS_PUBLICAS` acima (auditoria v4.8), uma rota futura
 * criada debaixo de /api/tv/ nasceria pública sem ninguém perceber. As duas
 * rotas liberadas aqui ainda se protegem sozinhas (rate limit por IP antes de
 * resolver o código, e 404 igual para código torto, inexistente ou desligado).
 */
export function ehRotaDaParedeTv(pathname: string): boolean {
  const segmento = /^\/(?:api\/)?tv\/([^/]+)$/.exec(pathname)?.[1]
  return segmento != null && codigoPlausivel(segmento)
}

/**
 * O caminho da parede em maiúscula, quando o código foi digitado em minúscula
 * (ou misturado) e a versão maiúscula é plausível. `null` para todo o resto.
 *
 * 🔴 Quem digita o link no controle remoto da TV quase sempre digita minúscula.
 * Sem isto, `/tv/abc234` não passa em `ehRotaDaParedeTv` e cai no redirect de
 * login — a TV da fábrica abrindo a tela de senha do ERP.
 *
 * SÓ `/tv/<código>`: a rota de dados é chamada pela própria parede, já com o
 * código em maiúscula, e sub-rota continua fechada. Não é oráculo: a
 * normalização depende só do FORMATO, que é público (o alfabeto está no
 * código-fonte), nunca de o código existir.
 */
export function paredeTvEmMaiuscula(pathname: string): string | null {
  const segmento = /^\/tv\/([^/]+)$/.exec(pathname)?.[1]
  if (segmento == null) return null
  const maiusculo = segmento.toUpperCase()
  return maiusculo !== segmento && codigoPlausivel(maiusculo) ? `/tv/${maiusculo}` : null
}

export async function middleware(request: NextRequest) {
  // Antes da sessão: a TV não tem cookie, e 308 mantém o método e é permanente
  // (o navegador da TV memoriza e não bate de novo no caminho minúsculo).
  const emMaiuscula = paredeTvEmMaiuscula(request.nextUrl.pathname)
  if (emMaiuscula) {
    const url = request.nextUrl.clone()
    url.pathname = emMaiuscula
    return NextResponse.redirect(url, 308)
  }

  const cabecalhos = new Headers(request.headers)
  cabecalhos.set(HEADER_ROTA, request.nextUrl.pathname)
  cabecalhos.set(HEADER_METODO, request.method)
  let response = NextResponse.next({ request: { headers: cabecalhos } })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          // Preserva o header da rota ao recriar a resposta no refresh de sessão.
          response = NextResponse.next({ request: { headers: cabecalhos } })
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        },
      },
    },
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl
  const publica = ROTAS_PUBLICAS.includes(pathname) || ehRotaDaParedeTv(pathname)

  if (!user && !publica) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }
  if (user && pathname === '/login') {
    const url = request.nextUrl.clone()
    url.pathname = '/painel'
    return NextResponse.redirect(url)
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)'],
}
