/**
 * MASCOTE DO LUÍS — o "bonequinho" do assistente (ADENDO A5).
 *
 * Desenhado em SVG e não importado como PNG de propósito:
 *  · fica nítido em qualquer tamanho (é usado de 24 px na bolha a 40 px no botão);
 *  · não vira mais um arquivo pra carregar no chat flutuante;
 *  · segue a paleta da marca por variável, então muda com o design system.
 *
 * Identidade (pedido do Rodrigo): operário de CAPACETE VERDE, ÓCULOS de proteção
 * e CAMISA TOLEDO. Cara amigável — ele é o colega que sabe onde está a informação,
 * não um robô.
 *
 * Variantes:
 *  · `emFundoEscuro` (botão flutuante verde) → ganha um disco creme atrás, senão
 *    o capacete verde some no verde do botão;
 *  · `compacto` → RECORTA só a cabeça. Abaixo de ~28 px o desenho inteiro vira
 *    borrão: ombros, gola e botão viram sujeira e o rosto some. Conferido no
 *    navegador em 16/24/42/160 px antes de subir. Mesmo desenho, outro viewBox —
 *    nada de manter dois arquivos que um dia divergem.
 */

const VERDE = '#23803e'
const VERDE_ESCURO = '#1a6330'
const VERDE_CLARO = '#2f9e4f'
const GRAFITE = '#23272a'
const DOURADO = '#ffd974'
const PELE = '#f2c9a0'
const PELE_SOMBRA = '#dfae82'
const CREME = '#f7f3eb'

export function MascoteLuis({
  className,
  emFundoEscuro = false,
  compacto = false,
}: {
  className?: string
  emFundoEscuro?: boolean
  /** Use em tamanhos pequenos (≤ 28 px): mostra só a cabeça, que continua legível. */
  compacto?: boolean
}) {
  return (
    <svg
      viewBox={compacto ? '15 4 34 34' : '0 0 64 64'}
      className={className}
      role="img"
      aria-label="Luís, assistente do Toledo OS"
    >
      {/* Disco de fundo — só quando está sobre o verde da marca */}
      {emFundoEscuro && <circle cx="32" cy={compacto ? 21 : 32} r="32" fill={CREME} />}

      {/* ── Ombros / camisa Toledo ── */}
      <path d="M12 64c0-9.9 9-16.5 20-16.5S52 54.1 52 64H12z" fill={GRAFITE} />
      {/* gola verde */}
      <path d="M26 48.4l6 7 6-7c-1.9-.9-3.9-1.4-6-1.4s-4.1.5-6 1.4z" fill={VERDE} />
      {/* botão dourado — o detalhe que dá "uniforme" */}
      <circle cx="32" cy="59" r="1.6" fill={DOURADO} />

      {/* ── Pescoço ── */}
      <path d="M27 41h10v7c0 1.4-2.2 2.5-5 2.5s-5-1.1-5-2.5v-7z" fill={PELE_SOMBRA} />

      {/* ── Cabeça ── */}
      <ellipse cx="32" cy="32" rx="13" ry="13.5" fill={PELE} />
      {/* orelhas */}
      <ellipse cx="19.2" cy="33" rx="2.3" ry="3.1" fill={PELE_SOMBRA} />
      <ellipse cx="44.8" cy="33" rx="2.3" ry="3.1" fill={PELE_SOMBRA} />

      {/* ── Sorriso ── */}
      <path d="M27 38.5c1.5 2.2 3.1 3.3 5 3.3s3.5-1.1 5-3.3" stroke={GRAFITE} strokeWidth="1.9" strokeLinecap="round" fill="none" />

      {/* ── Óculos de proteção ── */}
      <g>
        {/* ponte */}
        <path d="M29.4 30.6h5.2" stroke={GRAFITE} strokeWidth="1.7" strokeLinecap="round" />
        {/* hastes até a orelha */}
        <path d="M20.6 30.4h2.6M43.4 30.4h-2.6" stroke={GRAFITE} strokeWidth="1.7" strokeLinecap="round" />
        {/* lentes */}
        <rect x="22.6" y="26.6" width="7.4" height="7.4" rx="3.7" fill="#cfe8ff" fillOpacity="0.85" stroke={GRAFITE} strokeWidth="1.8" />
        <rect x="34" y="26.6" width="7.4" height="7.4" rx="3.7" fill="#cfe8ff" fillOpacity="0.85" stroke={GRAFITE} strokeWidth="1.8" />
        {/* olhos por trás da lente */}
        <circle cx="26.3" cy="30.3" r="1.5" fill={GRAFITE} />
        <circle cx="37.7" cy="30.3" r="1.5" fill={GRAFITE} />
        {/* brilho do vidro */}
        <path d="M24.2 28.4l2-1.2M35.6 28.4l2-1.2" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" opacity="0.9" />
      </g>

      {/* ── Capacete ── */}
      <g>
        {/* aba */}
        <path d="M13.5 24.5c0-2 1.4-3.2 3.4-3.2h30.2c2 0 3.4 1.2 3.4 3.2 0 1.5-1.2 2.3-3 2.3H16.5c-1.8 0-3-.8-3-2.3z" fill={VERDE_ESCURO} />
        {/* casco */}
        <path d="M17.5 21.8C17.5 13.6 24 7.5 32 7.5s14.5 6.1 14.5 14.3H17.5z" fill={VERDE} />
        {/* crista central */}
        <path d="M30.4 8c1-.3 2-.5 3.2-.5v14h-3.2V8z" fill={VERDE_CLARO} />
        {/* brilho */}
        <path d="M22.4 20.4c.3-5.4 3.4-9.4 7.4-10.7-3.1 2.4-4.9 6.2-5.2 10.7h-2.2z" fill="#ffffff" opacity="0.28" />
      </g>
    </svg>
  )
}
