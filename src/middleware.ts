import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'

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
// tudo quando o segredo não está configurado.
const ROTAS_PUBLICAS = ['/login', '/api/health', '/api/notif/cron', '/api/api4com/webhook']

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

export async function middleware(request: NextRequest) {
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
  const publica = ROTAS_PUBLICAS.includes(pathname)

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
