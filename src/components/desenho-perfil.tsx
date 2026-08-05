// DESENHO TÉCNICO DO PERFIL — SVG inline, sem biblioteca.
//
// Aparece no ORÇAMENTO do cliente, um por MODELO (Rodrigo, 04/08/2026: "todas
// as telhas do mesmo modelo e um desenho técnico mostrando qual é").
//
// Inline e sem dependência porque o orçamento é impresso: imagem externa não
// entra no PDF de quem imprime offline, e o sistema inteiro tem 6 dependências
// de produção — não vale uma sétima por um desenho.

import { ondaPath, ondasDoPerfil, type PerfilTelha } from '@/domain/perfil-telha'

const CINZA = '#9AA0A6'
const TRACO = '#111'

export function DesenhoPerfil({ perfil }: { perfil: PerfilTelha }) {
  const n = ondasDoPerfil(perfil)
  // Escala escolhida para o desenho caber na largura de um A4 impresso.
  const escala = 0.42
  const alturaOnda = perfil.alturaCotadaMm * escala
  const larguraDesenho = perfil.passoMm * escala * n
  const padTopo = 38
  const padLado = 26
  const alturaDesenho = alturaOnda + 16
  const w = larguraDesenho + padLado * 2
  const h = alturaDesenho + padTopo + 30

  const yBase = padTopo + alturaDesenho
  const inicio = `M ${padLado} ${yBase}`
  const onda = ondaPath(perfil, escala, alturaDesenho)
  const path = `${inicio} ${Array.from({ length: n }, () => onda).join(' ')}`

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      style={{ width: '100%', maxWidth: `${w}px`, height: 'auto' }}
      role="img"
      aria-label={`Perfil ${perfil.nome}`}
    >
      {/* Cota da largura TOTAL (a chapa aberta) */}
      <line x1={padLado} y1={12} x2={padLado + larguraDesenho} y2={12} stroke={CINZA} strokeWidth={1} />
      <text x={padLado + larguraDesenho / 2} y={9} textAnchor="middle" fontSize={13} fill={CINZA}>
        {perfil.larguraTotalMm}
      </text>

      {/* Cota da largura ÚTIL — a que o cliente usa para calcular quantas peças */}
      <line x1={padLado + 10} y1={26} x2={padLado + larguraDesenho - 10} y2={26} stroke={CINZA} strokeWidth={1} />
      <text x={padLado + larguraDesenho / 2} y={23} textAnchor="middle" fontSize={13} fill={CINZA}>
        {perfil.larguraUtilMm}
      </text>

      {/* Cota da ALTURA da onda */}
      <line x1={14} y1={padTopo} x2={14} y2={yBase} stroke={CINZA} strokeWidth={1} />
      <text
        x={11}
        y={padTopo + alturaDesenho / 2}
        textAnchor="middle"
        fontSize={13}
        fill={CINZA}
        transform={`rotate(-90 11 ${padTopo + alturaDesenho / 2})`}
      >
        {perfil.alturaCotadaMm}
      </text>

      {/* O perfil */}
      <path d={path} fill="none" stroke={TRACO} strokeWidth={2} strokeLinejoin="miter" />

      {/* Cota do PASSO (distância entre ondas) */}
      <line
        x1={padLado}
        y1={h - 12}
        x2={padLado + perfil.passoMm * escala}
        y2={h - 12}
        stroke={CINZA}
        strokeWidth={1}
      />
      <text x={padLado + (perfil.passoMm * escala) / 2} y={h - 16} textAnchor="middle" fontSize={13} fill={CINZA}>
        {perfil.passoMm}
      </text>
    </svg>
  )
}

/**
 * Bloco do perfil no orçamento: identificação + desenho.
 *
 * ⚠️ A IMAGEM REAL MANDA. Rodrigo (05/08/2026) enviou os desenhos técnicos
 * oficiais — com as cotas (1120, 980, 76…) e a norma — e foi explícito: "use
 * exatamente como estou mandando, não quero que crie outro".
 *
 * O SVG daqui é aproximação: acerta o formato da onda e nada mais. Num
 * orçamento que vai para a obra, é a COTA que responde a dúvida do cliente —
 * desenho sem número não serve para conferir.
 *
 * ⚠️ QUEM DECIDE É O SERVIDOR. `imagemSrc` só chega preenchido quando o arquivo
 * EXISTE em `public/perfis/` (a página confere com `fs`). Nada de `onError` no
 * cliente: esta página é IMPRESSA, e um fallback que depende de JavaScript
 * deixaria um quadrado vazio no papel de quem imprime antes do script rodar.
 *
 * ⚠️ `<img>` cru, não `next/image`: o next/image serve por uma rota de
 * otimização que pode não ter respondido na hora do print.
 */
export function BlocoPerfil({ perfil, imagemSrc }: { perfil: PerfilTelha; imagemSrc?: string | null }) {
  return (
    <div
      style={{
        breakInside: 'avoid',
        marginBottom: '3mm',
        paddingBottom: '2.5mm',
        borderBottom: '0.2mm solid #e5e7eb',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: '5mm' }}>
        <div style={{ flex: '0 0 62mm' }}>
          <p style={{ fontWeight: 800, fontSize: '9.5pt', margin: 0, lineHeight: 1.25 }}>{perfil.nome}</p>
          <p style={{ fontSize: '7.5pt', color: '#6b7280', margin: '0.6mm 0 0', lineHeight: 1.3 }}>
            {perfil.norma} · largura útil {perfil.larguraUtilMm} mm · altura {perfil.alturaCotadaMm} mm
          </p>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {imagemSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imagemSrc}
              alt={`Desenho técnico ${perfil.nome}`}
              style={{ width: '100%', maxWidth: '68mm', height: 'auto', display: 'block', marginLeft: 'auto' }}
            />
          ) : (
            <DesenhoPerfil perfil={perfil} />
          )}
        </div>
      </div>
    </div>
  )
}
