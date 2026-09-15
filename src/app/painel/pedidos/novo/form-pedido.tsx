'use client'

// Form do pedido manual — Client Component (interação viva: itens dinâmicos,
// área/peso em tempo real). Cálculo é 100% do domain (area.ts) — o form só
// exibe; o servidor recalcula a autoridade final em prepararItens().

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Badge, Btn, Card, Input, Label, Select, Textarea } from '@/components/ui'
import { Aviso } from '@/components/aviso'
import { avisoComprimentoMm, avisoDetalheMm, cmDeMm, lerMm, mascararMm, metrosDeMm, mmDoComprimento } from '@/domain/milimetros'
import {
  areaItem,
  areaMedida,
  COMPRIMENTO_MAX_M,
  comprimentoEfetivoM,
  comprimentoTotal,
  motivoDoComprimento,
  round2,
  validarComprimento,
  type Medida,
} from '@/domain/area'
import { rotuloCorSuperior, temDuasFacesDeBobina } from '@/domain/faces-produto'
import { valorItemVenda } from '@/domain/precificacao'
import { criarPedidoManual } from '@/app/painel/pedidos/actions'
import { validarContatoMinimo } from '@/domain/contato-obrigatorio'
import {
  numForm,
  pesoM2Escolhido,
  type ItemPayload,
  type MedidaPayload,
  type NovoPedidoPayload,
  type PesoProdutoInfo,
  type ProdutoOpcao,
} from '@/app/painel/pedidos/tipos'

interface MedidaForm {
  quantidade: string
  comprimento: string
  pingadeira: 'SEM' | 'COM'
  pingadeira_tamanho: string
  /** REMONTE (cascata): ponta vazia = sem remonte. */
  remonte_posicao: '' | 'SUPERIOR' | 'INFERIOR'
  remonte_tamanho: string
  remonte_pingadeira: boolean
}

interface ItemForm {
  produto_id: string
  cor_superior: string
  cor_inferior: string
  acabamento_forro: string
  isolante: string // "TIPO|ESPESSURA" ou ''
  pintura_face: '' | 'SUPERIOR' | 'INFERIOR' | 'ELETROSTATICA'
  /** Vem do orçamento; segue até a folha de produção. */
  eletrostatica_superior: string
  eletrostatica_inferior: string
  pintura_cor: string
  com_filme: boolean
  preco_m2: string
  desconto: string
  observacoes: string
  medidas: MedidaForm[]
  /** Preço de tabela do orçamento (R$/m) — mostrado como sugestão. */
  precoSugerido?: number | null
  /** Mínimo do orçamento (R$/m) — abaixo disso não salva. */
  precoPiso?: number | null
}

const MEDIDA_VAZIA: MedidaForm = {
  quantidade: '',
  comprimento: '',
  pingadeira: 'SEM',
  pingadeira_tamanho: '',
  remonte_posicao: '',
  remonte_tamanho: '',
  remonte_pingadeira: false,
}

/**
 * 🔴 OS CAMPOS DE MEDIDA SÃO MILÍMETROS desde 15/09/2026 (Rodrigo: "TODAS AS
 * MEDIDAS ... tudo em mm"). O payload segue em metro e centímetro, como o banco:
 * a conversão é aqui, e só aqui.
 */
const metrosDoCampo = (texto: string): number | null => {
  const mm = lerMm(texto)
  return mm == null ? null : metrosDeMm(mm)
}
const cmDoCampo = (texto: string): number | null => {
  const mm = lerMm(texto)
  return mm == null ? null : cmDeMm(mm)
}

/** A primeira medida digitada em metro/centímetro no campo de mm, com o endereço dela. */
function avisoDeMm(m: MedidaForm): string | null {
  return (
    avisoComprimentoMm(lerMm(m.comprimento)) ??
    (m.pingadeira === 'COM' ? avisoDetalheMm(lerMm(m.pingadeira_tamanho), 'pingadeira') : null) ??
    (m.remonte_posicao !== '' ? avisoDetalheMm(lerMm(m.remonte_tamanho), 'remonte') : null)
  )
}

/** Campos de remonte prontos para o payload (a ponta é o interruptor da cascata). */
function remonteDaMedida(m: MedidaForm) {
  return {
    remonte: m.remonte_posicao !== '',
    remonte_posicao: m.remonte_posicao === '' ? null : m.remonte_posicao,
    remonte_tamanho_cm: m.remonte_posicao === '' ? null : cmDoCampo(m.remonte_tamanho),
    remonte_pingadeira: m.remonte_posicao !== '' && m.remonte_pingadeira,
  }
}

function itemVazio(produtoId: string): ItemForm {
  return {
    produto_id: produtoId,
    cor_superior: '',
    cor_inferior: '',
    acabamento_forro: '',
    isolante: '',
    pintura_face: '',
    eletrostatica_superior: '',
    eletrostatica_inferior: '',
    pintura_cor: '',
    com_filme: false,
    preco_m2: '',
    desconto: '',
    observacoes: '',
    medidas: [{ ...MEDIDA_VAZIA }],
    precoSugerido: null,
    precoPiso: null,
  }
}

function fmt(n: number, casas = 2): string {
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(n)
}

export function FormPedido({
  produtos,
  clientes,
  precos,
  pesos,
  negocioId = null,
  clientePreSelecionadoId = null,
  contatoPreSelecionado = null,
  itensIniciais = null,
}: {
  produtos: ProdutoOpcao[]
  clientes: { id: string; nome: string; telefone: string | null }[]
  precos: Record<string, number>
  pesos: Record<string, PesoProdutoInfo>
  /** Se veio da conversão VENDIDO → PEDIDO (CRM), vincula o pedido ao negócio. */
  negocioId?: string | null
  /** Cliente cadastrado do negócio — pré-seleciona no modo "já cadastrado". */
  clientePreSelecionadoId?: string | null
  /** Sem cliente cadastrado no negócio: pré-preenche o cadastro rápido. */
  contatoPreSelecionado?: { nome: string | null; telefone: string | null; cidade: string | null } | null
  /** Itens já preenchidos a partir dos produtos do orçamento (Ganhar → pedido). */
  itensIniciais?: ItemForm[] | null
}) {
  const router = useRouter()
  const [pendente, startTransition] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  // Conversão VENDIDO → PEDIDO: pré-seleção vinda do negócio do CRM.
  const clientePreExiste = Boolean(clientePreSelecionadoId && clientes.some((c) => c.id === clientePreSelecionadoId))

  const [modoCliente, setModoCliente] = useState<'existente' | 'novo'>(
    clientePreExiste ? 'existente' : contatoPreSelecionado?.nome ? 'novo' : clientes.length > 0 ? 'existente' : 'novo',
  )
  const [clienteId, setClienteId] = useState(clientePreExiste ? clientePreSelecionadoId! : '')
  const [clienteNome, setClienteNome] = useState(!clientePreExiste ? contatoPreSelecionado?.nome ?? '' : '')
  const [clienteTelefone, setClienteTelefone] = useState(!clientePreExiste ? contatoPreSelecionado?.telefone ?? '' : '')
  const [retira, setRetira] = useState(false)
  const [endereco, setEndereco] = useState({ logradouro: '', numero: '', bairro: '', cidade: contatoPreSelecionado?.cidade ?? '', uf: '', cep: '' })
  const [previsao, setPrevisao] = useState('')
  const [frete, setFrete] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [itens, setItens] = useState<ItemForm[]>(
    itensIniciais && itensIniciais.length > 0 ? itensIniciais : [itemVazio(produtos[0]?.id ?? '')],
  )

  const produtoPorId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos])

  function mudarItem(idx: number, patch: Partial<ItemForm>) {
    setItens((xs) => xs.map((x, i) => (i === idx ? { ...x, ...patch } : x)))
  }
  function mudarMedida(idx: number, mIdx: number, patch: Partial<MedidaForm>) {
    setItens((xs) =>
      xs.map((x, i) => (i === idx ? { ...x, medidas: x.medidas.map((m, j) => (j === mIdx ? { ...m, ...patch } : m)) } : x)),
    )
  }

  // ── Cálculo vivo (domain/area) ────────────────────────────────────────────
  interface CalcItem {
    piso: number | null
    praticado: number | null
    furouPiso: boolean
    area: number
    telhas: number
    peso: number | null
    valor: number
    preco: number | null
    errosComprimento: (string | null)[]
  }
  const calc: CalcItem[] = itens.map((item) => {
    const produto = produtoPorId.get(item.produto_id)
    const errosComprimento: (string | null)[] = []
    // ⚠️ Guardamos as medidas VÁLIDAS e calculamos área/metros com as MESMAS
    // funções do servidor (domain/area). A tela fazia a conta por conta
    // própria — somava a área arredondando medida a medida e multiplicava o
    // preço pela ÁREA, enquanto o servidor grava METRO LINEAR × preço. Numa
    // telha de 0,92 m de largura útil, a vendedora lia R$ 4.600 e o sistema
    // cobrava R$ 5.000 do cliente. Preview que mente é pior que preview nenhum.
    const medidasValidas: Medida[] = []
    let telhas = 0
    for (const m of item.medidas) {
      const q = numForm(m.quantidade)
      const c = metrosDoCampo(m.comprimento)
      let erroC: string | null = null
      // ⚠️ SEM O `&& produto`: o teto de 10 m da casa não depende de haver
      // produto escolhido. Enquanto dependia, digitar o comprimento antes de
      // escolher o produto passava sem conferência nenhuma.
      if (c != null) {
        const v = validarComprimento(c, {
          comprimento_max_produto_m: produto?.comprimento_max_m ?? null,
          maior_carroceria_ativa_m: null,
        })
        if (!v.ok) erroC = motivoDoComprimento(v)
      }
      if (!erroC && m.comprimento.replace(/\D/g, '').length > 0) erroC = avisoComprimentoMm(lerMm(m.comprimento))
      errosComprimento.push(erroC)
      if (q != null && q > 0 && c != null && c > 0 && produto) {
        medidasValidas.push({
          quantidade: q,
          comprimento_m: c,
          largura_especial_cm: null,
          // A pingadeira soma ao metro cobrado (5,00 + 3 cm = 5,03) — o preview
          // tem que mostrar o mesmo total que o servidor vai gravar.
          pingadeira: m.pingadeira === 'COM',
          pingadeira_tamanho_cm: m.pingadeira === 'COM' ? cmDoCampo(m.pingadeira_tamanho) : null,
          // O remonte soma ao metro cobrado — o preview TEM que mostrar o mesmo
          // total que o servidor grava (preview que mente já custou caro aqui).
          ...remonteDaMedida(m),
        })
        telhas += q
      }
    }
    const area = produto ? areaItem(medidasValidas, produto.largura_util_m) : 0
    const metros = comprimentoTotal(medidasValidas)
    const isolante = item.isolante
      ? { tipo: item.isolante.split('|')[0], espessura_mm: Number(item.isolante.split('|')[1]) }
      : null
    const kgM2 = pesoM2Escolhido(pesos[item.produto_id], isolante)
    const preco = numForm(item.preco_m2) ?? precos[item.produto_id] ?? null
    const desconto = numForm(item.desconto) ?? 0
    // Piso do orçamento: o praticado (já com desconto) não pode cair abaixo.
    // Mesma checagem roda no servidor lendo o piso do banco — aqui é só pra
    // pessoa ver na hora, em vez de descobrir ao salvar.
    const piso = item.precoPiso ?? null
    const praticado = preco != null ? preco * (1 - Math.min(Math.max(desconto, 0), 100) / 100) : null
    const furouPiso = piso != null && praticado != null && praticado + 0.005 < piso
    return {
      piso,
      praticado,
      furouPiso,
      area,
      telhas,
      // Peso e valor por METRO LINEAR — idêntico a prepararItens (shared.ts).
      // O número guardado no catálogo é por metro, apesar do nome herdado.
      peso: kgM2 != null ? round2(metros * kgM2) : null,
      valor: valorItemVenda(metros, preco, desconto),
      preco,
      errosComprimento,
    }
  })
  // Não deixa avançar abaixo do mínimo (Rodrigo, 31/07). O servidor barra de
  // novo lendo o piso do banco — aqui é pra não digitar tudo e levar erro no fim.
  const algumFurouPiso = calc.some((c) => c.furouPiso)
  const totalArea = round2(calc.reduce((a, c) => a + c.area, 0))
  const totalTelhas = calc.reduce((a, c) => a + c.telhas, 0)
  const totalPeso = calc.some((c) => c.peso == null) ? null : round2(calc.reduce((a, c) => a + (c.peso ?? 0), 0))
  const totalValor = round2(calc.reduce((a, c) => a + c.valor, 0))
  const freteNum = numForm(frete) ?? 0

  // ── Submit ────────────────────────────────────────────────────────────────
  function enviar() {
    setErro(null)
    if (modoCliente === 'existente' && !clienteId) return setErro('Escolha o cliente (ou cadastre um novo).')
    // CONTATO MÍNIMO (Rodrigo, 04/08/2026): nome, WhatsApp e cidade obrigatórios
    // no cadastro novo. O servidor revalida — isto é para a pessoa saber ANTES
    // de preencher o orçamento inteiro.
    if (modoCliente === 'novo') {
      const vc = validarContatoMinimo({ nome: clienteNome, telefone: clienteTelefone, cidade: endereco.cidade })
      if (!vc.ok) return setErro(vc.erro)
    } else if (!endereco.cidade.trim()) {
      return setErro('Informe a cidade — é o que define frete e agrupamento de carga.')
    }
    if (calc.some((c) => c.errosComprimento.some(Boolean))) return setErro('Há medida com comprimento acima do máximo do produto — corrija antes de salvar.')

    const itensPayload: ItemPayload[] = []
    for (let i = 0; i < itens.length; i++) {
      const item = itens[i]
      if (!item.produto_id) return setErro(`Item ${i + 1}: escolha o produto.`)
      const medidas: MedidaPayload[] = []
      for (let j = 0; j < item.medidas.length; j++) {
        const m = item.medidas[j]
        if (!m.quantidade.trim() && !m.comprimento.trim()) continue // linha em branco
        const q = numForm(m.quantidade)
        const c = metrosDoCampo(m.comprimento)
        if (q == null || q <= 0 || !Number.isInteger(q)) return setErro(`Item ${i + 1}, medida ${j + 1}: quantidade de telhas inválida.`)
        if (c == null || c <= 0) return setErro(`Item ${i + 1}, medida ${j + 1}: comprimento inválido.`)
        const avisoMm = avisoDeMm(m)
        if (avisoMm) return setErro(`Item ${i + 1}, medida ${j + 1}: ${avisoMm}`)
        medidas.push({
          quantidade: q,
          comprimento_m: c,
          largura_especial_cm: null,
          pingadeira: m.pingadeira === 'COM',
          pingadeira_tamanho_cm: m.pingadeira === 'COM' ? cmDoCampo(m.pingadeira_tamanho) : null,
          // Remonte só viaja no payload: não entra em área nem em metro linear
          // (ver domain/remonte). Quem lê é a folha do PCP.
          ...remonteDaMedida(m),
        })
      }
      if (medidas.length === 0) return setErro(`Item ${i + 1}: adicione ao menos uma medida (quantidade × comprimento).`)
      const [tipoIso, espIso] = item.isolante ? item.isolante.split('|') : [null, null]
      itensPayload.push({
        produto_id: item.produto_id,
        cor: item.cor_superior.trim() || null,
        cor_superior: item.cor_superior.trim() || null,
        cor_inferior: item.cor_inferior.trim() || null,
        acabamento_forro: item.acabamento_forro.trim() || null,
        isolante_tipo: tipoIso,
        isolante_espessura_mm: espIso != null ? Number(espIso) : null,
        pintura_face: item.pintura_face || null,
        pintura_cor: item.pintura_face && item.pintura_face !== 'ELETROSTATICA' ? item.pintura_cor.trim() || null : item.pintura_cor.trim() || null,
        eletrostatica_superior: item.eletrostatica_superior.trim() || null,
        eletrostatica_inferior: item.eletrostatica_inferior.trim() || null,
        com_filme: item.com_filme,
        observacoes: item.observacoes.trim() || null,
        preco_m2: numForm(item.preco_m2),
        desconto_pct: numForm(item.desconto) ?? 0,
        medidas,
      })
    }

    const payload: NovoPedidoPayload = {
      negocio_id: negocioId ?? null,
      cliente: modoCliente === 'existente' ? { id: clienteId } : { novo: { nome: clienteNome.trim(), telefone: clienteTelefone.trim() || null } },
      cliente_retira: retira,
      // ⚠️ Mesmo quando o cliente RETIRA, a cidade viaja: ela é dado do cliente
      // (de onde ele é), não só endereço de entrega. O servidor continua não
      // criando endereço de entrega quando retira — só lê a cidade.
      endereco: retira
        ? { logradouro: null, numero: null, bairro: null, cidade: endereco.cidade.trim() || null, uf: null, cep: null }
        : {
            logradouro: endereco.logradouro.trim() || null,
            numero: endereco.numero.trim() || null,
            bairro: endereco.bairro.trim() || null,
            cidade: endereco.cidade.trim() || null,
            uf: endereco.uf.trim() || null,
            cep: endereco.cep.trim() || null,
          },
      // A data que o comercial promete é a MÁXIMA (Kaique: "você não pode passar do
      // dia 15"). Vai também em previsao_entrega para não quebrar recebíveis/PDF que
      // já leem dessa coluna; a data REAL quem lança é o PCP (data_prevista_pcp).
      previsao_entrega: previsao || null,
      data_maxima_entrega: previsao || null,
      valor_frete: freteNum,
      observacoes: observacoes.trim() || null,
      itens: itensPayload,
    }

    startTransition(async () => {
      const r = await criarPedidoManual(payload)
      if (r.ok) router.push(`/painel/pedidos/${r.id}?ok=${encodeURIComponent(negocioId ? 'Venda confirmada — orçamento criado. Vai virar pedido quando o financeiro liberar.' : 'Orçamento criado.')}`)
      else setErro(r.erro)
    })
  }

  return (
    <div className="space-y-4 max-w-5xl">
      <Aviso msg={erro ? { ok: false, texto: erro } : null} aoFechar={() => setErro(null)} />

      {/* ── Cliente ── */}
      <Card className="p-4">
        <h2 className="font-bold text-sm uppercase tracking-wide text-gray-600 mb-3">Cliente</h2>
        <div className="flex gap-4 mb-3 text-sm">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={modoCliente === 'existente'} onChange={() => setModoCliente('existente')} disabled={clientes.length === 0} />
            Já cadastrado
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={modoCliente === 'novo'} onChange={() => setModoCliente('novo')} />
            Cadastro rápido
          </label>
        </div>
        {modoCliente === 'existente' ? (
          <div className="max-w-md">
            <Label>Cliente</Label>
            <Select value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              <option value="">— escolha —</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                  {c.telefone ? ` · ${c.telefone}` : ''}
                </option>
              ))}
            </Select>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3 max-w-2xl">
            <div>
              <Label>Nome *</Label>
              <Input value={clienteNome} onChange={(e) => setClienteNome(e.target.value)} placeholder="Nome do cliente" />
            </div>
            <div>
              <Label>WhatsApp *</Label>
              <Input value={clienteTelefone} onChange={(e) => setClienteTelefone(e.target.value)} placeholder="(19) 99909-0592" />
            </div>
          </div>
        )}
      </Card>

      {/* ── Entrega ── */}
      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-sm uppercase tracking-wide text-gray-600">Entrega</h2>
          <label className="flex items-center gap-1.5 text-sm font-semibold">
            <input type="checkbox" checked={retira} onChange={(e) => setRetira(e.target.checked)} />
            CLIENTE RETIRA
          </label>
        </div>
        {!retira && (
          <div className="grid sm:grid-cols-6 gap-3">
            <div className="sm:col-span-3">
              <Label>Logradouro</Label>
              <Input value={endereco.logradouro} onChange={(e) => setEndereco({ ...endereco, logradouro: e.target.value })} />
            </div>
            <div>
              <Label>Nº</Label>
              <Input value={endereco.numero} onChange={(e) => setEndereco({ ...endereco, numero: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label>Bairro</Label>
              <Input value={endereco.bairro} onChange={(e) => setEndereco({ ...endereco, bairro: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label>Cidade *</Label>
              <Input value={endereco.cidade} onChange={(e) => setEndereco({ ...endereco, cidade: e.target.value })} />
            </div>
            <div>
              <Label>UF</Label>
              <Input value={endereco.uf} onChange={(e) => setEndereco({ ...endereco, uf: e.target.value })} maxLength={2} placeholder="MG" />
            </div>
            <div>
              <Label>CEP</Label>
              <Input value={endereco.cep} onChange={(e) => setEndereco({ ...endereco, cep: e.target.value })} placeholder="38400-000" />
            </div>
          </div>
        )}
        <div className="grid sm:grid-cols-3 gap-3 mt-3 max-w-2xl">
          <div>
            <Label>Data máxima de entrega</Label>
            <Input type="date" value={previsao} onChange={(e) => setPrevisao(e.target.value)} />
            <p className="text-xs text-gray-500 mt-1">O prazo prometido ao cliente. O PCP não pode passar disso.</p>
          </div>
          <div>
            <Label>Frete (R$)</Label>
            <Input value={frete} onChange={(e) => setFrete(e.target.value)} placeholder="0,00" inputMode="decimal" />
          </div>
        </div>
      </Card>

      {/* ── Itens ── */}
      {itens.map((item, idx) => {
        const produto = produtoPorId.get(item.produto_id)
        const c = calc[idx]
        const isolantes = (produto?.isolantes ?? []).flatMap((iso) => iso.espessuras_mm.map((e) => ({ tipo: iso.tipo, esp: e })))
        return (
          <Card key={idx} className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-sm uppercase tracking-wide text-gray-600">Item {idx + 1}</h2>
              {itens.length > 1 && (
                <Btn type="button" variante="perigo" className="!py-1 !px-2 text-xs" onClick={() => setItens((xs) => xs.filter((_, i) => i !== idx))}>
                  Remover item
                </Btn>
              )}
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <Label>Produto *</Label>
                <Select
                  value={item.produto_id}
                  onChange={(e) => mudarItem(idx, { produto_id: e.target.value, cor_superior: '', cor_inferior: '', isolante: '' })}
                >
                  {produtos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </Select>
                {produto && (
                  <p className="text-xs text-gray-400 mt-1">
                    {/* O NÚMERO QUE VALE, não o do cadastro. Os produtos trazem
                        12 m, mas a fábrica para em 10 — dizer 12 aqui é
                        prometer o que o próprio sistema recusa depois. */}
                    Largura útil {mmDoComprimento(produto.largura_util_m)} · comprimento máx{' '}
                    {mmDoComprimento(Math.min(COMPRIMENTO_MAX_M, produto.comprimento_max_m))}
                  </p>
                )}
              </div>
              <div>
                {/* REGRA DO KAIQUE (áudio 30/07): trapézio é chapa ÚNICA, sai
                    de uma bobina só — logo tem UMA cor. "Cor superior" sem
                    inferior confunde, então o rótulo muda junto. */}
                <Label>{rotuloCorSuperior(produto?.tipo)}</Label>
                {produto && produto.cores.length > 0 ? (
                  <Select value={item.cor_superior} onChange={(e) => mudarItem(idx, { cor_superior: e.target.value })}>
                    <option value="">— sem cor —</option>
                    {produto.cores.map((cor) => (
                      <option key={cor} value={cor}>
                        {cor}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input value={item.cor_superior} onChange={(e) => mudarItem(idx, { cor_superior: e.target.value })} placeholder="Ex.: BRANCO" />
                )}
              </div>
              {/* Só sanduíche e forro têm a segunda chapa. Numa telha simples
                  este campo não existe fisicamente. */}
              {temDuasFacesDeBobina(produto?.tipo) && (
                <div>
                  <Label>Cor inferior</Label>
                  {produto && produto.cores.length > 0 ? (
                    <Select value={item.cor_inferior} onChange={(e) => mudarItem(idx, { cor_inferior: e.target.value })}>
                      <option value="">— sem cor —</option>
                      {produto.cores.map((cor) => (
                        <option key={cor} value={cor}>
                          {cor}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input value={item.cor_inferior} onChange={(e) => mudarItem(idx, { cor_inferior: e.target.value })} placeholder="Ex.: BRANCO" />
                  )}
                </div>
              )}
              <div>
                <Label>Acabamento forro</Label>
                <Input value={item.acabamento_forro} onChange={(e) => mudarItem(idx, { acabamento_forro: e.target.value })} placeholder="Ex.: LISO / FRISADO" />
              </div>
              <div>
                <Label>Isolante (único por item)</Label>
                {isolantes.length > 0 ? (
                  <Select value={item.isolante} onChange={(e) => mudarItem(idx, { isolante: e.target.value })}>
                    <option value="">— sem isolante —</option>
                    {isolantes.map((iso) => (
                      <option key={`${iso.tipo}|${iso.esp}`} value={`${iso.tipo}|${iso.esp}`}>
                        {iso.tipo} {iso.esp} mm
                      </option>
                    ))}
                  </Select>
                ) : (
                  <p className="text-xs text-gray-400 pt-2">Produto sem isolantes cadastrados</p>
                )}
              </div>
              <div>
                <Label>Pintura</Label>
                <Select value={item.pintura_face} onChange={(e) => mudarItem(idx, { pintura_face: e.target.value as ItemForm['pintura_face'] })}>
                  <option value="">— sem pintura —</option>
                  <option value="SUPERIOR">Superior</option>
                  <option value="INFERIOR">Inferior</option>
                  <option value="ELETROSTATICA">Eletrostática (cor do aço)</option>
                </Select>
              </div>
              {item.pintura_face && (
                <div>
                  <Label>Cor da pintura</Label>
                  <Input value={item.pintura_cor} onChange={(e) => mudarItem(idx, { pintura_cor: e.target.value })} placeholder="CERÂMICA" />
                </div>
              )}
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={item.com_filme} onChange={(e) => mudarItem(idx, { com_filme: e.target.checked })} />
                  Com filme plástico
                </label>
              </div>
            </div>

            {/* Medidas: quantidade × comprimento + pingadeira POR MEDIDA */}
            <div className="mt-4">
              <Label>Medidas para produção (pingadeira é POR MEDIDA)</Label>
              <div className="space-y-2">
                {item.medidas.map((m, mIdx) => {
                  const q = numForm(m.quantidade)
                  const comp = metrosDoCampo(m.comprimento)
                  const medidaLinha: Medida = {
                    quantidade: q ?? 0,
                    comprimento_m: comp ?? 0,
                    largura_especial_cm: null,
                    pingadeira: m.pingadeira === 'COM',
                    pingadeira_tamanho_cm: m.pingadeira === 'COM' ? cmDoCampo(m.pingadeira_tamanho) : null,
                    ...remonteDaMedida(m),
                  }
                  const areaLinha =
                    q != null && q > 0 && comp != null && comp > 0 && produto
                      ? areaMedida(medidaLinha, produto.largura_util_m)
                      : null
                  // Quanto de chapa esta linha realmente consome/cobra.
                  const efetivo = comprimentoEfetivoM(medidaLinha)
                  const somouPingadeira = comp != null && efetivo > comp
                  const erroC = c.errosComprimento[mIdx]
                  return (
                    <div key={mIdx}>
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          className="!w-24"
                          value={m.quantidade}
                          onChange={(e) => mudarMedida(idx, mIdx, { quantidade: e.target.value })}
                          placeholder="Qtd"
                          inputMode="numeric"
                        />
                        <span className="text-gray-400 text-sm">telhas ×</span>
                        <Input
                          className="!w-28 tnum"
                          value={m.comprimento}
                          onChange={(e) => mudarMedida(idx, mIdx, { comprimento: mascararMm(e.target.value) })}
                          placeholder="4.850"
                          inputMode="numeric"
                          aria-label="Comprimento em milímetros"
                        />
                        <span className="text-gray-400 text-sm">mm</span>
                        <Select
                          className="!w-44"
                          value={m.pingadeira}
                          onChange={(e) =>
                            mudarMedida(idx, mIdx, {
                              pingadeira: e.target.value as 'COM' | 'SEM',
                              ...(e.target.value === 'SEM' ? { pingadeira_tamanho: '' } : {}),
                            })
                          }
                        >
                          <option value="SEM">SEM pingadeira</option>
                          <option value="COM">COM pingadeira</option>
                        </Select>
                        {m.pingadeira === 'COM' && (
                          <Input
                            className="!w-32"
                            value={m.pingadeira_tamanho}
                            onChange={(e) => mudarMedida(idx, mIdx, { pingadeira_tamanho: mascararMm(e.target.value) })}
                            placeholder="pingadeira mm"
                            inputMode="numeric"
                            title="Tamanho da pingadeira em mm"
                          />
                        )}
                        {/* A vendedora precisa ver que a pingadeira entrou na conta —
                            senão parece que digitou 5,00 e o sistema cobrou outra coisa. */}
                        {somouPingadeira && (
                          <span
                            className="rounded bg-green-50 px-1.5 py-0.5 text-[11px] font-bold text-green-700"
                            title="Comprimento cobrado = telha + pingadeira"
                          >
                            = {mmDoComprimento(efetivo)}
                          </span>
                        )}
                        <span className={`text-sm font-semibold ${m.pingadeira === 'COM' ? 'text-green-700' : 'text-red-700'}`}>
                          {areaLinha != null ? `${fmt(areaLinha)} m²` : '—'}
                        </span>
                        {item.medidas.length > 1 && (
                          <button
                            type="button"
                            className="text-gray-400 hover:text-red-700 text-sm px-1"
                            onClick={() => mudarItem(idx, { medidas: item.medidas.filter((_, j) => j !== mIdx) })}
                            title="Remover medida"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                      {/* REMONTE — cascata (Rodrigo, 31/07/2026): ponta →
                          medida em cm → tem pingadeira. Escolher a ponta é o
                          "sim"; voltar para "Sem remonte" apaga o resto, e é
                          por isso que os campos seguintes só existem depois. */}
                      <div className="mt-1 flex flex-wrap items-center gap-2 pl-1">
                        <Select
                          className="!w-44"
                          value={m.remonte_posicao}
                          onChange={(e) =>
                            mudarMedida(idx, mIdx, {
                              remonte_posicao: e.target.value as '' | 'SUPERIOR' | 'INFERIOR',
                              ...(e.target.value === '' ? { remonte_tamanho: '', remonte_pingadeira: false } : {}),
                            })
                          }
                          title="Remonte: dobra feita pelo desenho"
                        >
                          <option value="">Sem remonte</option>
                          <option value="SUPERIOR">Remonte SUPERIOR</option>
                          <option value="INFERIOR">Remonte INFERIOR</option>
                        </Select>
                        {m.remonte_posicao !== '' && (
                          <>
                            <Input
                              className="!w-28"
                              value={m.remonte_tamanho}
                              onChange={(e) => mudarMedida(idx, mIdx, { remonte_tamanho: mascararMm(e.target.value) })}
                              placeholder="remonte mm"
                              inputMode="numeric"
                              title="Tamanho do remonte em mm"
                            />
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-600">
                              <input
                                type="checkbox"
                                checked={m.remonte_pingadeira}
                                onChange={(e) => mudarMedida(idx, mIdx, { remonte_pingadeira: e.target.checked })}
                              />
                              com pingadeira
                            </label>
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700">
                              PCP: acompanhar pelo desenho
                            </span>
                          </>
                        )}
                      </div>
                      {erroC && <p className="text-xs text-red-700 font-semibold mt-0.5">{erroC}</p>}
                    </div>
                  )
                })}
              </div>
              <Btn type="button" variante="fantasma" className="mt-2 !py-1 text-xs" onClick={() => mudarItem(idx, { medidas: [...item.medidas, { ...MEDIDA_VAZIA }] })}>
                + Medida
              </Btn>
            </div>

            <div className="grid sm:grid-cols-4 gap-3 mt-4">
              <div>
                {/* É por METRO LINEAR, como no CRM. O rótulo dizia m² e é
                    exatamente assim que se digita o número errado. */}
                <Label>Preço R$/m — metro linear (vazio = tabela)</Label>
                <Input
                  value={item.preco_m2}
                  onChange={(e) => mudarItem(idx, { preco_m2: e.target.value })}
                  placeholder={
                    item.precoSugerido != null
                      ? fmt(item.precoSugerido)
                      : precos[item.produto_id] != null
                        ? fmt(precos[item.produto_id])
                        : 'sem tabela'
                  }
                  inputMode="decimal"
                  className={c.furouPiso ? '!border-red-400 !ring-red-200' : undefined}
                />
                {/* Sugerido e mínimo do orçamento, na cara de quem digita. */}
                {(item.precoSugerido != null || c.piso != null) && (
                  <p className="mt-1 text-[11px] text-gray-500">
                    {item.precoSugerido != null && <>sugerido R$ {fmt(item.precoSugerido)}/m</>}
                    {item.precoSugerido != null && c.piso != null && ' · '}
                    {c.piso != null && <>mínimo R$ {fmt(c.piso)}/m</>}
                  </p>
                )}
                {c.furouPiso && (
                  <p className="mt-1 text-[11px] font-bold text-red-700">
                    R$ {fmt(c.praticado ?? 0)}/m fica abaixo do mínimo de R$ {fmt(c.piso ?? 0)}/m.
                  </p>
                )}
              </div>
              <div>
                <Label>Desconto %</Label>
                <Input value={item.desconto} onChange={(e) => mudarItem(idx, { desconto: e.target.value })} placeholder="0" inputMode="decimal" />
              </div>
              <div className="sm:col-span-2">
                <Label>Observações do item</Label>
                <Input value={item.observacoes} onChange={(e) => mudarItem(idx, { observacoes: e.target.value })} />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 mt-3 text-sm">
              <Badge v="azul">{fmt(c.area)} m²</Badge>
              <Badge v="cinza">{c.telhas} telhas</Badge>
              <Badge v={c.peso != null ? 'cinza' : 'amarelo'}>{c.peso != null ? `${fmt(c.peso)} kg` : 'peso: receita incompleta'}</Badge>
              <Badge v={c.preco != null ? 'verde' : 'amarelo'}>{c.preco != null ? `R$ ${fmt(c.valor)}` : 'sem preço na tabela'}</Badge>
            </div>
          </Card>
        )
      })}

      <Btn type="button" variante="fantasma" onClick={() => setItens((xs) => [...xs, itemVazio(produtos[0]?.id ?? '')])}>
        + Adicionar item
      </Btn>

      {/* ── Totais + salvar ── */}
      <Card className="p-4">
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Observações do pedido</Label>
            <Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="Aparecem no PDF de produção" />
          </div>
          <div className="text-sm space-y-1 sm:text-right">
            <p>
              <span className="text-gray-500">Área total:</span> <strong>{fmt(totalArea)} m²</strong> · {totalTelhas} telhas
            </p>
            <p>
              <span className="text-gray-500">Peso estimado:</span> <strong>{totalPeso != null ? `${fmt(totalPeso)} kg` : '—'}</strong>
            </p>
            <p>
              <span className="text-gray-500">Produtos:</span> R$ {fmt(totalValor)} · <span className="text-gray-500">Frete:</span> R$ {fmt(freteNum)}
            </p>
            <p className="text-lg font-extrabold">Total: R$ {fmt(round2(totalValor + freteNum))}</p>
          </div>
        </div>
        {algumFurouPiso && (
          <p className="mt-3 rounded-lg border border-red-300 bg-red-50 p-2.5 text-sm font-semibold text-red-800">
            Tem item abaixo do preço mínimo. Ajuste o preço ou o desconto para salvar.
          </p>
        )}
        <div className="flex justify-end mt-4">
          <Btn type="button" onClick={enviar} disabled={pendente || algumFurouPiso}>
            {pendente ? 'Salvando…' : 'Salvar orçamento'}
          </Btn>
        </div>
      </Card>
    </div>
  )
}
