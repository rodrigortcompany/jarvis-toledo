'use client'

import { usePathname } from 'next/navigation'
import Script from 'next/script'

// Microsoft Clarity: mapa de clique, mapa de rolagem, rage click e dead click.
//
// PRIVACIDADE — E POR QUE A PRIMEIRA TENTATIVA NÃO PROTEGIA NADA.
//
// A versão original chamava `clarity("set","maskMode","mask")` achando que isso
// forçava o modo estrito. **Não existe API de JavaScript para mascarar.** O
// verbo `set` da Clarity serve só para CUSTOM TAG: aquela chamada criava uma
// etiqueta chamada `maskMode` com o valor `mask` e ia embora — a gravação
// continuava no modo padrão.
//
// E o padrão (`Balanced`) mascara, nas palavras da própria Microsoft, apenas
// "números e endereços de e-mail". Nome de cliente, cidade, descrição de
// produto, número de pedido escrito por extenso — tudo isso **subiria legível**
// para a Microsoft. O Toledo OS é o ERP de uma empresa real: essa era a diferença
// entre um mapa de calor e um vazamento da carteira de clientes.
//
// O que funciona de verdade são os atributos de HTML, e eles têm duas
// propriedades que a configuração do painel não tem:
//
//   1. `data-clarity-mask="true"` vale para o nó **e todos os filhos**;
//   2. ele **sobrepõe** o que estiver marcado no painel da Clarity.
//
// Ou seja: a proteção fica no código, versionada e revisável, e não depende de
// ninguém lembrar de marcar Strict no painel — nem sobrevive a alguém desmarcar.
// A marcação mora no `<body>` (ver `app/layout.tsx`), então **nasce tudo
// mascarado**.
//
// Para liberar algum trecho depois, é `data-clarity-unmask="true"` naquele
// elemento, um a um e de propósito. Esconder demais se corrige; gravar o que não
// devia, não.
//
// O que continua funcionando com tudo mascarado: mapa de clique, mapa de
// rolagem, rage click, dead click e o caminho que a pessoa fez entre as telas —
// que é exatamente para o que a ferramenta entrou aqui. O texto vira ▪▪▪.
const CLARITY = process.env.NEXT_PUBLIC_CLARITY_ID || 'y5w65kmi6t'

export function Clarity() {
  const caminho = usePathname()
  // 🔴 A PAREDE DA TV FICA DE FORA. A Clarity grava a URL de cada página, e na
  // parede a URL é `/tv/<CÓDIGO>` — o código é a CREDENCIAL de leitura dos
  // painéis (faturamento incluído). Mascarar o texto não mascara a URL: ele ia
  // parar no painel da Microsoft. De quebra, uma TV ligada 24h viraria uma
  // sessão gigante gravada sem ninguém olhando.
  if (!CLARITY || caminho?.startsWith('/tv/')) return null
  return (
    <Script id="ms-clarity" strategy="afterInteractive">
      {`(function(c,l,a,r,i,t,y){
c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
})(window,document,"clarity","script","${CLARITY}");
window.clarity && window.clarity("consent");`}
    </Script>
  )
}
