/**
 * MASCOTE DO LUÍS — o "bonequinho" do assistente (ADENDO A5).
 *
 * A arte é do Rodrigo (recebida em 29/07/2026): operário 3D de capacete verde,
 * óculos de proteção e camisa Toledo, dentro de um anel verde da marca.
 * Substituiu o desenho em SVG que eu tinha feito como provisório.
 *
 * Dois recortes, gerados do mesmo arquivo original:
 *  · `rosto` (padrão) — capacete + cara, enquadramento fechado. É o que serve
 *    de 24 px (bolha de mensagem) a 40 px (botão flutuante). O corpo e o anel
 *    viram sujeira abaixo de ~48 px, e a bolha é justamente onde ele mais
 *    aparece;
 *  · `completo` — o círculo inteiro com o anel verde, pra uso grande (≥ 64 px).
 *
 * Conferido no navegador em 16/24/36/72/150 px, sobre card branco E sobre o
 * verde da marca, antes de subir. Tentei também recortar o fundo cinza pra ele
 * flutuar: o degradê é suave demais e o preenchimento vazou pra dentro do
 * rosto — o fundo fica, e funciona bem nas duas superfícies.
 *
 * `<img>` puro de propósito: `next/image` não é usado em lugar nenhum deste
 * app, e puxá-lo só por causa daqui traria o pipeline do sharp junto.
 */

const ARTE = {
  rosto: { src: '/luis-rosto.png', tamanho: 128 },
  completo: { src: '/luis-mascote.png', tamanho: 256 },
} as const

export function MascoteLuis({
  className,
  variante = 'rosto',
}: {
  className?: string
  /** `rosto` para qualquer coisa abaixo de ~48 px; `completo` para uso grande. */
  variante?: keyof typeof ARTE
}) {
  const arte = ARTE[variante]
  return (
    <img
      src={arte.src}
      width={arte.tamanho}
      height={arte.tamanho}
      alt="Luizinho, assistente do Toledo OS"
      className={className}
      draggable={false}
    />
  )
}
