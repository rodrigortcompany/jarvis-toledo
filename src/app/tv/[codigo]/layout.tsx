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

import type { Metadata } from 'next'

/**
 * 🔴 `no-referrer` também no layout, e não só em `page.tsx`: a URL de todo o
 * segmento carrega a credencial (`/tv/<CÓDIGO>`), e as telas de "não abriu"
 * (`not-found.tsx`, `error.tsx`) renderizam sob este layout sem passar pelo
 * `metadata` da página.
 */
export const metadata: Metadata = { referrer: 'no-referrer' }

/**
 * Contraste MEDIDO (WCAG, luminância relativa) sobre as duas superfícies da
 * parede — fundo #121416 e cartão #1b1e20. Regra da parede: texto ≥ 7:1.
 *
 *   --tv-texto   #ffffff               18,46:1 fundo · 16,76:1 cartão
 *   --tv-suave   branco a 70%           9,39:1 fundo ·  8,80:1 cartão
 *   --tv-verde   #5fd48a                9,91:1 fundo ·  8,99:1 cartão
 *   --tv-ouro    #ffd974               13,57:1 fundo · 12,31:1 cartão
 *   --tv-perigo  #ff8a8a                8,14:1 fundo ·  7,38:1 cartão
 *   --tv-fraco   branco a 45%           4,54:1 fundo ·  4,41:1 cartão
 *
 * 🔴 `--tv-fraco` NÃO PASSA em 7:1 e por isso NUNCA é cor de texto — só de
 * enfeite que não se lê (ponto inativo da trilha, a barra da rotação na borda
 * do cabeçalho — 3,46:1 sobre o fio, traço de cromo).
 *
 * 🔴 `--tv-perigo` era #ff6b6b no plano: medido, dá 6,04:1 sobre o cartão, e é
 * justamente sobre o cartão que aparece o nome da máquina parada — o texto que
 * mais precisa ser lido de longe. Clareado até #ff8a8a (7,38:1).
 */
const PALETA = `
.parede-tv {
  --tv-fundo: #121416;
  --tv-card: #1b1e20;
  --tv-fio: rgba(255, 255, 255, 0.10);
  --tv-texto: #ffffff;
  --tv-suave: rgba(255, 255, 255, 0.70);
  --tv-fraco: rgba(255, 255, 255, 0.45);
  --tv-verde: #5fd48a;
  --tv-ouro: #ffd974;
  --tv-perigo: #ff8a8a;
  background: var(--tv-fundo);
  color: var(--tv-texto);
}
`

export default function ParedeTvLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="parede-tv fixed inset-0 z-[9999] overflow-hidden">
      <style>{PALETA}</style>
      {/* Malha: dá escala ao fundo chapado. 2,5% de opacidade — acima disso ela
          compete com o número, que é quem tem que ser lido. */}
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
