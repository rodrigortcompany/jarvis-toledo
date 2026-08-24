import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // 🔴 O BUILD NÃO PODE QUEBRAR POR CAUSA DE UMA PASTA VIZINHA (24/08/2026).
  //
  // Este app nunca teve ESLint: o build sempre imprimiu "ESLint must be
  // installed in order to run during builds" e seguia. Às 11:28 de 24/08 alguém
  // instalou `eslint` em `JarvisOS/node_modules` — outro projeto, outra pasta,
  // nada a ver com o Toledo. O Next sobe a árvore de diretórios procurando, achou
  // aquele, e rodou SEM configuração: `console`, `process`, `Buffer`, `URL` e
  // `Request` viraram "not defined" e o `npm run build` passou a falhar. Com ele
  // falha o `deploy.sh`, que builda antes de publicar.
  //
  // Deixar assim é aceitar que instalar um pacote num projeto vizinho derruba a
  // publicação deste. A qualidade aqui é guardada por `tsc --noEmit` e por 1400+
  // testes, que rodam no `deploy.sh --check` — nenhum deles depende de o que
  // existe na pasta de cima.
  //
  // Se um dia o Toledo for ter lint de verdade, é com config PRÓPRIA neste
  // diretório e como passo explícito, nunca por herança acidental.
  eslint: { ignoreDuringBuilds: true },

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
