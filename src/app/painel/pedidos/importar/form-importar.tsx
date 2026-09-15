'use client'

// Fluxo do importador (client): entrada (PDF/texto) → parse no domínio puro →
// preview editável (casar produto, conferir cliente/medidas) → importarPedido.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Badge, Btn, Card, Input, Label, Select, Textarea } from '@/components/ui'
import { Aviso } from '@/components/aviso'
import { parsearPedidoVenda, type ImportacaoExtraida, type ItemExtraido } from '@/domain/importador'
import { areaItem } from '@/domain/area'
import { extrairTextoPdf, importarPedido } from '@/app/painel/pedidos/actions'
import type { ImportacaoPayload, ItemPayload, ProdutoOpcao } from '@/app/painel/pedidos/tipos'
import { mmDosCm, qtdTam } from '@/domain/milimetros'

function normalizar(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim()
}

/** Casa a telha do PDF com o produto cadastrado por sobreposição de palavras. */
function melhorProduto(nome: string, produtos: ProdutoOpcao[]): string {
  const alvo = new Set(normalizar(nome).split(/\s+/).filter((w) => w.length > 2))
  let melhor = produtos[0]?.id ?? ''
  let score = -1
  for (const p of produtos) {
    const palavras = normalizar(p.nome).split(/\s+/)
    const s = palavras.filter((w) => alvo.has(w)).length
    if (s > score) {
      score = s
      melhor = p.id
    }
  }
  return melhor
}

interface ItemEdit extends ItemExtraido {
  produto_id: string
}

export function FormImportar({ produtos }: { produtos: ProdutoOpcao[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [dados, setDados] = useState<ImportacaoExtraida | null>(null)
  const [itens, setItens] = useState<ItemEdit[]>([])
  const [usarNumero, setUsarNumero] = useState(true)
  const [retira, setRetira] = useState(false)

  function carregar(extraido: ImportacaoExtraida) {
    setDados(extraido)
    setRetira(extraido.cliente_retira)
    setItens(extraido.itens.map((it) => ({ ...it, produto_id: melhorProduto(it.produto_nome, produtos) })))
  }

  function lerArquivo(formData: FormData) {
    setErro(null)
    start(async () => {
      const arq = formData.get('arquivo')
      let txt = texto.trim()
      if (arq instanceof File && arq.size > 0) {
        const r = await extrairTextoPdf(formData)
        if (!r.ok) {
          setErro(r.erro)
          return
        }
        txt = r.texto
        setTexto(txt)
      }
      if (!txt) {
        setErro('Envie o PDF do pedido de venda ou cole o texto abaixo.')
        return
      }
      carregar(parsearPedidoVenda(txt))
    })
  }

  function confirmar() {
    if (!dados) return
    setErro(null)
    const semProduto = itens.find((i) => !i.produto_id)
    if (semProduto) {
      setErro('Escolha o produto cadastrado para cada telha antes de importar.')
      return
    }
    const payloadItens: ItemPayload[] = itens.map((i) => ({
      produto_id: i.produto_id,
      cor: i.cor,
      isolante_tipo: i.isolante?.tipo ?? null,
      isolante_espessura_mm: i.isolante?.espessura_mm ?? null,
      pintura_face: i.pintura?.face ?? null,
      pintura_cor: i.pintura?.cor ?? null,
      com_filme: i.com_filme,
      observacoes: null,
      preco_m2: null,
      desconto_pct: 0,
      medidas: i.medidas.map((m) => ({
        quantidade: m.quantidade,
        comprimento_m: m.comprimento_m,
        largura_especial_cm: m.largura_especial_cm,
        pingadeira: m.pingadeira,
      })),
    }))

    const payload: ImportacaoPayload = {
      numero_erp: dados.numero_erp,
      usar_numero_erp: usarNumero,
      cliente: { nome: dados.cliente.nome ?? '', cpf_cnpj: dados.cliente.cpf_cnpj, telefone: dados.telefone },
      vendedor_nome: dados.vendedor,
      data_venda: dados.data_venda,
      data_prevista: dados.data_prevista,
      cliente_retira: retira,
      endereco: dados.endereco
        ? {
            logradouro: dados.endereco.logradouro,
            numero: dados.endereco.numero,
            bairro: dados.endereco.bairro,
            cidade: dados.endereco.cidade,
            uf: dados.endereco.uf,
            cep: dados.endereco.cep,
          }
        : null,
      observacoes: retira ? 'CLIENTE RETIRA' : null,
      itens: payloadItens,
      complementos: dados.complementos.map((c) => ({ nome: c.nome, quantidade: c.quantidade, unidade: c.unidade })),
    }

    start(async () => {
      const r = await importarPedido(payload)
      if (r.ok) router.push(`/painel/pedidos/${r.id}?ok=${encodeURIComponent('Orçamento importado do ERP.')}`)
      else setErro(r.erro)
    })
  }

  function setCliente(campo: 'nome' | 'cpf_cnpj', v: string) {
    setDados((d) => (d ? { ...d, cliente: { ...d.cliente, [campo]: v } } : d))
  }

  // ── Entrada ──
  if (!dados) {
    return (
      <div className="max-w-2xl">
        <Aviso msg={erro ? { ok: false, texto: erro } : null} aoFechar={() => setErro(null)} />
        <Card className="p-5">
          <form action={lerArquivo} className="space-y-4">
            <div>
              <Label>PDF do pedido de venda (Olist Tiny)</Label>
              <input type="file" name="arquivo" accept="application/pdf" className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-900 file:px-3 file:py-2 file:text-white file:font-semibold hover:file:bg-gray-800" />
            </div>
            <div className="text-center text-xs text-gray-400">ou cole o texto do pedido</div>
            <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Cole aqui o texto do pedido de venda…" className="min-h-40 font-mono text-xs" />
            <Btn type="submit" disabled={pending}>{pending ? 'Lendo…' : 'Ler pedido'}</Btn>
          </form>
        </Card>
      </div>
    )
  }

  // ── Preview editável ──
  return (
    <div className="space-y-5">
      <Aviso msg={erro ? { ok: false, texto: erro } : null} aoFechar={() => setErro(null)} />
      {dados.avisos.length > 0 && (
        <Card className="p-3 border-amber-300 bg-amber-50 text-sm text-amber-800">
          <b>Confira:</b>
          <ul className="list-disc pl-5 mt-1 space-y-0.5">{dados.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </Card>
      )}

      <Card className="p-5">
        <h2 className="font-semibold mb-3 text-sm uppercase tracking-wide text-gray-500">Cliente</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label>Nome</Label><Input value={dados.cliente.nome ?? ''} onChange={(e) => setCliente('nome', e.target.value)} /></div>
          <div><Label>CPF / CNPJ</Label><Input value={dados.cliente.cpf_cnpj ?? ''} onChange={(e) => setCliente('cpf_cnpj', e.target.value)} /></div>
          <div><Label>Telefone</Label><Input value={dados.telefone ?? ''} onChange={(e) => setDados((d) => (d ? { ...d, telefone: e.target.value } : d))} /></div>
          <div><Label>Vendedor (ERP)</Label><Input value={dados.vendedor ?? ''} onChange={(e) => setDados((d) => (d ? { ...d, vendedor: e.target.value } : d))} /></div>
        </div>
        <div className="flex flex-wrap items-center gap-4 mt-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={retira} onChange={(e) => setRetira(e.target.checked)} /> Cliente retira</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={usarNumero} onChange={(e) => setUsarNumero(e.target.checked)} /> Usar nº do ERP {dados.numero_erp ? `(${dados.numero_erp})` : ''}</label>
          {dados.data_prevista && <span className="text-gray-500">Previsão: {dados.data_prevista}</span>}
        </div>
        {!retira && dados.endereco && (
          <p className="text-xs text-gray-500 mt-3">
            Entrega: {[dados.endereco.logradouro, dados.endereco.numero, dados.endereco.bairro, dados.endereco.cidade, dados.endereco.uf].filter(Boolean).join(', ')}
          </p>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="font-semibold mb-3 text-sm uppercase tracking-wide text-gray-500">Telhas — casar com o catálogo</h2>
        <div className="space-y-4">
          {itens.map((it, idx) => {
            const prod = produtos.find((p) => p.id === it.produto_id)
            const area = prod ? areaItem(it.medidas.map((m) => ({ quantidade: m.quantidade, comprimento_m: m.comprimento_m, largura_especial_cm: m.largura_especial_cm })), prod.largura_util_m) : 0
            return (
              <div key={idx} className="rounded-lg border border-gray-200 p-4">
                <p className="text-xs text-gray-400 mb-1">Do PDF: <span className="text-gray-600">{it.produto_nome}</span></p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <Label>Produto cadastrado</Label>
                    <Select
                      value={it.produto_id}
                      onChange={(e) => setItens((arr) => arr.map((x, i) => (i === idx ? { ...x, produto_id: e.target.value } : x)))}
                    >
                      <option value="">Selecione…</option>
                      {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                    </Select>
                  </div>
                  <div className="text-sm text-gray-600">
                    {it.isolante && <Badge v="azul" className="mr-1">{it.isolante.tipo} {it.isolante.espessura_mm} MM</Badge>}
                    {it.pintura && <Badge v="laranja" className="mr-1">PINTURA {it.pintura.face}{it.pintura.cor ? ` ${it.pintura.cor}` : ''}</Badge>}
                    {it.com_filme && <Badge v="azul">COM FILME</Badge>}
                    <span className="ml-2 font-semibold">{area.toFixed(2)} m²</span>
                  </div>
                </div>
                <ul className="mt-2 text-sm space-y-0.5">
                  {it.medidas.map((m, k) => (
                    <li key={k} className={m.pingadeira ? 'text-green-700' : 'text-red-700'}>
                      {qtdTam(m.quantidade, m.comprimento_m)}
                      {m.largura_especial_cm != null ? ` (de ${mmDosCm(m.largura_especial_cm)})` : ''} {m.pingadeira ? 'COM' : 'SEM'} PINGADEIRA
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
        {dados.complementos.length > 0 && (
          <p className="text-xs text-gray-500 mt-3">Complementos no PDF (não geram telha): {dados.complementos.map((c) => c.nome).join(', ')}</p>
        )}
      </Card>

      <div className="flex items-center gap-3">
        <Btn onClick={confirmar} disabled={pending}>{pending ? 'Importando…' : 'Importar pedido'}</Btn>
        <button onClick={() => { setDados(null); setItens([]) }} className="text-sm text-gray-500 underline hover:text-gray-700">Recomeçar</button>
      </div>
    </div>
  )
}
