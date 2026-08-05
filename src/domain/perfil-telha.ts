/**
 * PERFIS DE TELHA — as cotas do desenho técnico de cada modelo.
 *
 * ORIGEM (Rodrigo, 04/08/2026): "tem como adicionar o desenho do formato da
 * telha e especificações no orçamento? (separando por MODELO) todas as telhas
 * do mesmo modelo e um desenho técnico mostrando qual é."
 *
 * Números tirados dos desenhos que ele enviou — NADA aqui é estimado. Modelo
 * sem desenho oficial simplesmente não aparece no orçamento: telha é peça de
 * encaixe, e um desenho "mais ou menos" vira obra que não fecha.
 *
 * ⚠️ `alturaCotada` pode divergir do nome. O TM 40/1020 tem 40 no nome e 38 na
 * cota do desenho — mantido como veio, porque quem confere na obra mede a peça,
 * não lê o nome.
 */

export interface PerfilTelha {
  /** Chave = `maquina` em toledo_precos_matriz / toledo_maquinas. */
  maquina: string
  nome: string
  /** Largura total da chapa, em mm (a bobina aberta). */
  larguraTotalMm: number
  /** Largura ÚTIL depois do traspasse, em mm. */
  larguraUtilMm: number
  /** Altura da onda, em mm — a cota do desenho. */
  alturaCotadaMm: number
  /** Largura do topo da onda, em mm. */
  topoMm: number
  /** Distância entre duas ondas (passo), em mm. */
  passoMm: number
  /** Norma que rege o perfil. */
  norma: string
}

export const PERFIS: PerfilTelha[] = [
  {
    maquina: 'TM25/1020',
    nome: 'Telha Trapezoidal — TM 25/1020',
    larguraTotalMm: 1068,
    larguraUtilMm: 1020,
    alturaCotadaMm: 25,
    topoMm: 25,
    passoMm: 110,
    norma: 'NBR 14514',
  },
  {
    maquina: 'TM40/980',
    nome: 'Telha Trapezoidal — TM 40/980',
    larguraTotalMm: 1050,
    larguraUtilMm: 980,
    alturaCotadaMm: 40,
    topoMm: 32,
    passoMm: 100,
    norma: 'NBR 14513',
  },
  {
    maquina: 'TM40/1020',
    nome: 'Telha Trapezoidal — TM 40/1020',
    larguraTotalMm: 1086,
    larguraUtilMm: 1020,
    // 38 na cota, 40 no nome — o desenho manda (ver cabeçalho).
    alturaCotadaMm: 38,
    topoMm: 35,
    passoMm: 141,
    norma: 'NBR 14514',
  },
  {
    maquina: 'TM100/952',
    nome: 'Telha Trapezoidal — TM 100/952',
    larguraTotalMm: 994,
    larguraUtilMm: 952,
    alturaCotadaMm: 100,
    topoMm: 27,
    passoMm: 296,
    norma: 'NBR 14514',
  },
]

/** Perfil pela máquina. `undefined` quando não há desenho oficial. */
export function perfilDaMaquina(maquina: string | null | undefined): PerfilTelha | undefined {
  const k = String(maquina ?? '').trim().toUpperCase().replace(/\s+/g, '')
  return PERFIS.find((p) => p.maquina.toUpperCase().replace(/\s+/g, '') === k)
}

/**
 * Path SVG de UM período da onda, em coordenadas de desenho.
 *
 * A onda é desenhada da esquerda para a direita: vale → sobe → topo → desce.
 * A inclinação é derivada da altura (aba a 60% da altura) porque os desenhos
 * não cotam o ângulo — é a proporção que faz o traço PARECER a telha, e o
 * documento é ilustrativo: quem produz usa a cota, não o traço.
 */
export function ondaPath(p: PerfilTelha, escala: number, alturaDesenho: number): string {
  const passo = p.passoMm * escala
  const topo = p.topoMm * escala
  const aba = Math.min((p.alturaCotadaMm * 0.6) * escala, Math.max(0, (passo - topo) / 2))
  const vale = Math.max(0, passo - topo - aba * 2)
  const y0 = alturaDesenho
  const y1 = alturaDesenho - p.alturaCotadaMm * escala
  return `l ${vale} 0 l ${aba} ${y1 - y0} l ${topo} 0 l ${aba} ${y0 - y1}`
}

/** Quantas ondas cabem na largura útil (mínimo 2, para o desenho ler como telha). */
export function ondasDoPerfil(p: PerfilTelha): number {
  return Math.max(2, Math.round(p.larguraUtilMm / p.passoMm))
}

/**
 * CAMINHO DA IMAGEM DO PERFIL — o desenho técnico real, com cotas e norma.
 *
 * ORIGEM (Rodrigo, 05/08/2026): "sobre a foto de cada modelo no
 * orçamento/pedido, segue exatamente como deve ficar. Não quero que crie outro,
 * use exatamente como estou mandando."
 *
 * ⚠️ O SVG que eu desenhei é aproximação: mostra o formato da onda, mas não tem
 * as cotas (1120, 980, 76…) nem a norma NBR. Num orçamento que vai para uma
 * obra, é a COTA que responde a dúvida do cliente — o desenho bonito sem número
 * não serve para conferir nada.
 *
 * O nome sai da máquina: `TM25/1020` → `/perfis/tm25-1020.png`. Sem tabela
 * de-para: cadastrar uma máquina nova e soltar o arquivo com o nome certo já
 * liga a imagem.
 */
export function imagemDoPerfil(maquina: string | null | undefined): string | null {
  const m = String(maquina ?? '').trim()
  if (!m) return null
  const slug = m
    .toLowerCase()
    .replace(/\//g, '-')
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9-]/g, '')
  return slug ? `/perfis/${slug}.png` : null
}

/**
 * Modelo como a Toledo escreve no material oficial: `TM25/1020` → `TM 25/1020`.
 *
 * No banco a máquina não tem espaço (é chave de junção com a matriz de preço);
 * nos desenhos técnicos e no catálogo dela tem. Quem lê o orçamento reconhece a
 * segunda forma — é a que está no site e no PDF que o cliente já recebeu.
 */
export function modeloPorExtenso(maquina: string | null | undefined): string | null {
  const m = String(maquina ?? '').trim().toUpperCase().replace(/\s+/g, '')
  if (!m) return null
  return m.replace(/^TM/, 'TM ')
}

/**
 * Nome do produto COM O MODELO na frente do tipo.
 *
 * PEDIDO (Rodrigo, 05/08/2026): "nessa parte, precisa ficar o MODELO da telha,
 * na frente do tipo do produto."
 *
 * ⚠️ "Telha Semi Termo" sozinho não fecha um pedido: a mesma telha existe em
 * TM 25/1020, TM 40/980 e TM 40/1020, com perfis, larguras e preços diferentes.
 * O orçamento é o documento que o cliente leva para a obra e usa para comparar
 * com o concorrente — sem o modelo, ele compara duas coisas que não são a mesma.
 *
 * Sem máquina (item livre, produto legado) devolve só o nome: melhor um nome
 * incompleto que um travessão solto no papel.
 */
export function nomeComModelo(nome: string | null | undefined, maquina: string | null | undefined): string {
  const n = String(nome ?? '').trim()
  const m = modeloPorExtenso(maquina)
  if (!n) return m ?? 'Produto'
  if (!m) return n
  // Não repete quando o cadastro antigo já traz a máquina no nome
  // ("Telha Trapézio Galvalume - TM 25/1020").
  const normalizado = n.toUpperCase().replace(/\s+/g, '')
  if (normalizado.includes(m.replace(/\s+/g, ''))) return n
  return `${n} — ${m}`
}
