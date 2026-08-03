import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // A tela de Documentação lê os .md de `docs/` do disco. Sem declarar aqui, os
  // arquivos não sobem no bundle da Vercel: funciona no Mac e some em produção.
  outputFileTracingIncludes: {
    '/painel/documentacao': ['./docs/**/*.md'],
    '/painel/documentacao/[secao]/[arquivo]': ['./docs/**/*.md'],
  },

  // Sistema interno: sem indexação + cabeçalhos de segurança.
  //
  // O sistema tem ações que mexem em dinheiro e em produção (marcar PAGO,
  // liberar pedido, mover OP). Sem X-Frame-Options, um site qualquer consegue
  // embutir o painel num iframe invisível e induzir a pessoa JÁ LOGADA a
  // clicar nessas ações sem perceber (clickjacking). Não usamos iframe em
  // lugar nenhum, então dá pra proibir por completo.
  //
  // Permissions-Policy: o microfone é usado SÓ pelo widget do Luís (ditado),
  // daí `self`. Câmera e geolocalização ninguém usa — ficam bloqueadas.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), geolocation=(), microphone=(self), payment=(), usb=()',
          },
        ],
      },
    ]
  },
}

export default nextConfig
