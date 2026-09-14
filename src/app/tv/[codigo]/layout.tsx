// A PAREDE DA FÁBRICA ocupa a TELA INTEIRA, e é um mundo visual próprio.
//
// Esta rota fica FORA de `/painel`, então nenhum chrome do sistema (sidebar,
// cabeçalho, Luís) chega aqui — não há nada para esconder por seletor. 🔴 Se um
// dia for preciso esconder algo por CSS, use a classe da própria TV
// (`tv-cabecalho`) como exceção: no RastreIA, `header { display:none }`
// escondeu o cabeçalho da própria parede e só o navegador pegou (19/08).
//
// A paleta mora em `.parede-tv` e não no `@theme` do globals.css: é escura e
// gigante, só faz sentido aqui, e não pode vazar para o painel claro.
//
// 🔴 A PELE É A DA PAREDE DO RASTREIA, EM VERDE NEON (Rodrigo, 14/09/2026: "não
// está no mesmo estilo VISUAL (NEON VERDE) que deveria ficar"). O pedido
// original era "o mesmo visual desse nosso, nas cores da Toledo", e a primeira
// versão seguiu as regras do painel claro do Toledo (Archivo só, borda fina, sem
// brilho) — perdeu a sala de controle. Daqui para frente a parede segue
// `apps/rastreia/src/app/agencia/tv/[codigo]/page.tsx`: números em Bebas Neue com
// brilho, rótulos em JetBrains Mono caixa-alta espaçada, cartão de canto reto
// com fio de luz, malha de 48px, ponto "ao vivo" pulsando e barra da rotação
// brilhando no rodapé. O que é do Toledo: o verde da marca levado a neon, o
// dourado, a logo e o Archivo nas frases e nomes (leitura de longe).

import type { Metadata } from 'next'
import { Bebas_Neue, JetBrains_Mono } from 'next/font/google'

/**
 * 🔴 `no-referrer` também no layout, e não só em `page.tsx`: a URL de todo o
 * segmento carrega a credencial (`/tv/<CÓDIGO>`), e as telas de "não abriu"
 * (`not-found.tsx`, `error.tsx`) renderizam sob este layout sem passar pelo
 * `metadata` da página.
 */
export const metadata: Metadata = { referrer: 'no-referrer' }

/** Números e o título da tela — a mesma fonte dos números da parede do RastreIA. */
const bebas = Bebas_Neue({ weight: '400', subsets: ['latin'], variable: '--tv-fonte-numero', display: 'swap' })
/** Rótulos, relógio e o cromo (status, trilha) — caixa-alta espaçada, como no RastreIA. */
const mono = JetBrains_Mono({ weight: ['300', '400', '500', '700'], subsets: ['latin'], variable: '--tv-fonte-mono', display: 'swap' })

/**
 * Contraste MEDIDO (WCAG, luminância relativa) sobre as duas superfícies da
 * parede — fundo #050c08 e cartão #0a1510 (grafite quase preto puxado para o
 * verde, o equivalente do #060c1a/#0c1428 do RastreIA). Regra da parede: texto
 * ≥ 7:1.
 *
 *   --tv-texto   #ffffff               19,76:1 fundo · 18,62:1 cartão
 *   --tv-suave   branco a 70%            9,69:1 fundo ·  9,41:1 cartão
 *   --tv-verde   #4ef08a (neon)         13,32:1 fundo · 12,55:1 cartão
 *   --tv-ouro    #ffd974 (dourado)      14,52:1 fundo · 13,68:1 cartão
 *   --tv-perigo  #ff8a8a                 8,71:1 fundo ·  8,21:1 cartão
 *   --tv-fraco   branco a 40%            3,76:1 fundo ·  3,83:1 cartão
 *
 * 🔴 `--tv-fraco` NÃO PASSA em 7:1 e por isso NUNCA é cor de texto que precisa
 * ser lido — só separador e ponto inativo da trilha.
 *
 * O `-brilho` de cada cor é o halo do neon (`text-shadow`/`box-shadow`), nunca
 * cor de texto: brilho por sombra, não por `drop-shadow` — o filtro herdaria o
 * alpha do fundo e sumiria (lição do RastreIA).
 */
const PALETA = `
.parede-tv {
  --tv-fundo: #050c08;
  --tv-card: #0a1510;
  --tv-fio: rgba(110, 231, 160, 0.13);
  --tv-texto: #ffffff;
  --tv-suave: rgba(255, 255, 255, 0.70);
  --tv-fraco: rgba(255, 255, 255, 0.40);
  --tv-verde: #4ef08a;
  --tv-verde-brilho: rgba(78, 240, 138, 0.45);
  --tv-ouro: #ffd974;
  --tv-ouro-brilho: rgba(255, 217, 116, 0.40);
  --tv-perigo: #ff8a8a;
  --tv-perigo-brilho: rgba(255, 138, 138, 0.40);
  --tv-perigo-fundo: rgba(255, 138, 138, 0.08);
  --tv-perigo-lampejo: rgba(255, 138, 138, 0.16);
  background: var(--tv-fundo);
  color: var(--tv-texto);
}
.parede-tv .tv-num {
  font-family: var(--tv-fonte-numero), 'Bebas Neue', sans-serif;
  font-weight: 400;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
  /* Bebas tem um peso só: sem isto o navegador inventa um negrito borrado. */
  font-synthesis: none;
}
.parede-tv .tv-mono {
  font-family: var(--tv-fonte-mono), 'JetBrains Mono', ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
}
/* O ponto "ao vivo": a única coisa que respira na parede além da barra da
   rotação — é o que diz, de longe, que a tela não congelou. */
@keyframes tvPulso { 0%, 100% { opacity: 1 } 50% { opacity: .35 } }
.parede-tv .tv-pulso { animation: tvPulso 1.8s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .parede-tv .tv-pulso { animation: none } }
`

export default function ParedeTvLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`parede-tv ${bebas.variable} ${mono.variable} fixed inset-0 z-[9999] overflow-hidden`}>
      <style>{PALETA}</style>
      {/* Malha: dá escala e profundidade ao fundo chapado. 2,5% de opacidade —
          acima disso ela compete com o número, que é quem tem que ser lido. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />
      <div className="relative h-full min-h-0">{children}</div>
    </div>
  )
}
