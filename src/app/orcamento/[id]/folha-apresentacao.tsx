// A PRIMEIRA PÁGINA DO ORÇAMENTO COMPLETO — a Toledo Metais antes do preço.
//
// 🔴 PEDIDO DO RODRIGO (14/09/2026): "uma página mais completa ... primeira
// página mostrando empresa, prova social, quanto tempo no mercado ... e depois a
// segunda página com a questão dos valores". Referência: a proposta da
// SegEnergy — capa escura com o título grande e os dados do cliente, e a prova
// social em cartões com o número em destaque.
//
// Todo dado institucional vem de `domain/apresentacao-toledo`, com a fonte ao
// lado. Este arquivo só desenha: nada de número digitado aqui.
//
// ⚠️ UMA FOLHA A4 (296 mm, 1 de folga), com `break-after: page`: o orçamento começa
// sempre no topo da segunda folha, e a capa não pode empurrar a prova social
// para uma página a mais.

import { ANO_DE_FUNDACAO, APRESENTACAO_TOLEDO, anosDeMercado, notaGoogle } from '@/domain/apresentacao-toledo'

const VERDE = '#23803e'
const CINZA = '#5b6166'
const GRAFITE = '#23272a'
const DOURADO = '#ffd974'
/** verde-vapor (DESIGN.md). */
const VERDE_CLARO = '#e9f3ec'

export interface DadosDaApresentacao {
  clienteNome: string
  /** "ORC-10012" / "PED-10012", quando já há documento. */
  numeroDoc: string | null
  ehPedido: boolean
  /** Já formatadas (dd/mm/aaaa). */
  emitidaEm: string
  validaAte: string | null
  atendimento: string | null
  /** ISO do dia do documento — é dele que saem os anos de mercado. */
  hojeISO: string
}

export function FolhaApresentacao({ d }: { d: DadosDaApresentacao }) {
  const anos = anosDeMercado(d.hojeISO)
  const a = APRESENTACAO_TOLEDO
  return (
    <div className="orc-folha orc-apresentacao" data-pagina="apresentacao">
      {/* ── CAPA ─────────────────────────────────────────────────────────── */}
      <div
        style={{
          background: `linear-gradient(155deg, ${GRAFITE} 0%, #1a5e2e 100%)`,
          color: '#fff',
          padding: '13mm 16mm 10mm',
          // 118 (era 132): os três depoimentos completos precisam do espaço, e a
          // capa continua dominando a folha.
          height: '118mm',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/toledo-logo-branca.png" alt="Toledo Metais" style={{ height: '13mm', width: 'auto', display: 'block', alignSelf: 'flex-start' }} />

        <div style={{ marginTop: 'auto' }}>
          <span
            style={{
              display: 'inline-block',
              background: DOURADO,
              color: GRAFITE,
              fontSize: '8.5pt',
              fontWeight: 800,
              letterSpacing: '.06em',
              padding: '1.2mm 3.2mm',
              borderRadius: '9999px',
            }}
          >
            {anos} ANOS NO MERCADO · ITAPIRA/SP
          </span>
          <h1 style={{ fontSize: '34pt', fontWeight: 800, lineHeight: 1.04, margin: '4mm 0 0', letterSpacing: '-.01em' }}>
            {d.ehPedido ? 'PEDIDO' : 'PROPOSTA COMERCIAL'}
          </h1>
          <p style={{ fontSize: '12pt', lineHeight: 1.45, margin: '2.5mm 0 0', maxWidth: '140mm', color: 'rgba(255,255,255,.86)' }}>
            {/* "Proposta preparada", não "telhas fabricadas para": numa proposta
                ainda não aceita, nada foi fabricado. */}
            Proposta preparada pela Toledo Metais para <strong style={{ color: '#fff' }}>{d.clienteNome}</strong>.
          </p>
        </div>

        <dl
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto 1fr',
            columnGap: '5mm',
            rowGap: '1.4mm',
            margin: '8mm 0 0',
            fontSize: '10pt',
          }}
        >
          <Dado rotulo="CLIENTE" valor={d.clienteNome} />
          {d.numeroDoc && <Dado rotulo={d.ehPedido ? 'PEDIDO' : 'ORÇAMENTO'} valor={d.numeroDoc} />}
          <Dado rotulo="DATA" valor={d.validaAte ? `${d.emitidaEm} · válida até ${d.validaAte}` : d.emitidaEm} />
          {d.atendimento && <Dado rotulo="ATENDIMENTO" valor={d.atendimento} />}
          <Dado rotulo="CONTATO" valor={a.telefone} />
        </dl>
      </div>

      {/* ── PROVA SOCIAL ─────────────────────────────────────────────────── */}
      <div style={{ padding: '8mm 16mm 9mm', display: 'flex', flexDirection: 'column', height: '178mm' }}>
        <h2 style={{ textAlign: 'center', fontSize: '15pt', fontWeight: 800, color: VERDE, margin: 0, letterSpacing: '.01em' }}>
          POR QUE A TOLEDO METAIS
        </h2>
        <p style={{ textAlign: 'center', fontSize: '10pt', color: CINZA, margin: '1.5mm 0 0' }}>{a.modernidade}</p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4mm', marginTop: '5mm' }}>
          <Numero destaque={`${anos} anos`} rotulo={`no mercado · desde ${ANO_DE_FUNDACAO}`} />
          <Numero destaque={a.metrosFabricados.destaque} rotulo={a.metrosFabricados.rotulo} />
          <Numero
            destaque={
              <>
                {notaGoogle(a.google.nota)} <Estrela />
              </>
            }
            rotulo={`+${a.google.avaliacoes} avaliações no Google`}
          />
        </div>

        <h3 style={{ fontSize: '11pt', fontWeight: 800, color: VERDE, margin: '6mm 0 0' }}>Nossas linhas</h3>
        {/* Numa linha só: a quinta linha de produto quebrando sozinha custava a
            folga entre os depoimentos e o rodapé (medido no PDF, 14/09/2026). */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.6mm', marginTop: '2mm' }}>
          {a.produtos.map((p) => (
            <span
              key={p}
              style={{
                border: `1px solid ${VERDE}`,
                background: VERDE_CLARO,
                color: '#1a5e2e',
                fontSize: '8.5pt',
                fontWeight: 700,
                padding: '1mm 2.6mm',
                borderRadius: '9999px',
              }}
            >
              {p}
            </span>
          ))}
        </div>

        <h3 style={{ fontSize: '11pt', fontWeight: 800, color: VERDE, margin: '6mm 0 0' }}>O que dizem os clientes</h3>
        {/* Três colunas (Rodrigo, 14/09/2026: "nessa parte pegar 3"). O nome do
            cliente fica embaixo, no fim do cartão, para as três assinaturas se
            alinharem mesmo com textos de tamanhos diferentes. */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '3mm', margin: '2mm 0 4mm' }}>
          {a.depoimentos.map((dep) => (
            <figure
              key={dep.autor}
              style={{
                margin: 0,
                background: VERDE_CLARO,
                borderLeft: `1.2mm solid ${VERDE}`,
                borderRadius: '8px',
                padding: '3mm 3.2mm',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <blockquote style={{ margin: 0, fontSize: '9pt', lineHeight: 1.4, color: '#14181a' }}>“{dep.texto}”</blockquote>
              <figcaption style={{ fontSize: '8.5pt', color: CINZA, marginTop: 'auto', paddingTop: '2mm' }}>
                <strong>{dep.autor}</strong>
                {dep.fonte && ` · ${dep.fonte}`}
              </figcaption>
            </figure>
          ))}
        </div>

        <footer
          style={{
            marginTop: 'auto',
            paddingTop: '4mm',
            borderTop: '1px solid #e6e9eb',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6mm',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/toledo-logo.png" alt="" style={{ height: '8mm', width: 'auto', display: 'block' }} />
          <span style={{ fontSize: '9pt', color: CINZA, textAlign: 'right' }}>
            {a.endereco} · {a.telefone} · {a.instagram}
          </span>
        </footer>
      </div>
    </div>
  )
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <>
      <dt style={{ fontWeight: 800, color: DOURADO, letterSpacing: '.03em' }}>{rotulo}</dt>
      <dd style={{ margin: 0, color: '#fff' }}>{valor}</dd>
    </>
  )
}

function Numero({ destaque, rotulo }: { destaque: React.ReactNode; rotulo: string }) {
  return (
    <div style={{ border: `1px solid ${VERDE}`, borderRadius: '12px', padding: '4.5mm 3mm', textAlign: 'center' }}>
      <div style={{ fontSize: '21pt', fontWeight: 800, color: VERDE, lineHeight: 1.1, whiteSpace: 'nowrap' }}>{destaque}</div>
      <div style={{ fontSize: '9.5pt', color: CINZA, marginTop: '1.5mm', lineHeight: 1.3 }}>{rotulo}</div>
    </div>
  )
}

/** Estrela desenhada: Arial não tem o ★, e o impresso não pode depender da fonte de fallback. */
function Estrela() {
  return (
    // `inline-block`: o reset do Tailwind deixa todo svg em bloco, e a estrela
    // caía para a linha de baixo do "4,8" (visto no navegador).
    <svg aria-label="estrelas" viewBox="0 0 24 24" style={{ display: 'inline-block', width: '0.8em', height: '0.8em', verticalAlign: '-0.05em', fill: DOURADO, stroke: '#e0a92e', strokeWidth: 1 }}>
      <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z" />
    </svg>
  )
}
