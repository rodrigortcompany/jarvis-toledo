// Novo pedido MANUAL — PLANO 1.3 (origem MANUAL) + calculadora anti-erro (2.3):
// isolante ÚNICO por item, pingadeira POR MEDIDA, área em tempo real (domain),
// comprimento ≤ comprimento_max_m. Mutação: pcp/financeiro.

import Link from 'next/link'
import { db } from '@/lib/data'
import { Card, PageHeader } from '@/components/ui'
import { campoMmDeCm, campoMmDeMetros } from '@/domain/milimetros'
import { carregarCatalogoReceitas, diaSP, guardCriarOrcamento, montarPesoInfo } from '@/app/painel/pedidos/shared'
import { normalizarProdutoOpcao, type PesoProdutoInfo, type ProdutoOpcao } from '@/app/painel/pedidos/tipos'
import { FormPedido } from '@/app/painel/pedidos/novo/form-pedido'

export async function TelaNovoOrcamento({
  searchParams,
}: {
  searchParams: Promise<{ negocio?: string }>
}) {
  await guardCriarOrcamento()

  const sp = await searchParams
  const negocioId = typeof sp.negocio === 'string' && sp.negocio.trim() ? sp.negocio.trim() : null

  const [rProdutos, rClientes, rPrecos, cat, rNegocio, rNegProd] = await Promise.all([
    db()
      .from('toledo_produtos')
      .select('id, nome, tipo, largura_util_m, comprimento_max_m, peso_extra_fixo_kg_m2, atributos')
      .eq('ativo', true)
      // Peça por unidade (parafuso, cumieira) entra pelo orçamento do negócio: esta
      // tela só sabe medida, e `prepararItens` a recusaria no envio (15/09/2026).
      .eq('unidade_venda', 'M')
      .order('nome'),
    db().from('toledo_clientes').select('id, nome, telefones').order('nome').limit(500),
    db().from('toledo_tabela_preco').select('produto_id, preco_m2, vigencia_inicio, vigencia_fim'),
    carregarCatalogoReceitas(),
    negocioId
      ? db().from('toledo_negocios').select('cliente_id, contato_nome, contato_telefone, cidade').eq('id', negocioId).maybeSingle()
      : Promise.resolve({ data: null }),
    negocioId
      // ⚠️ `preco_metro`, NÃO `preco_m2`. A coluna foi renomeada quando a venda
      // virou METRO LINEAR (migration 024) e esta query ficou pedindo a antiga:
      // o PostgREST erra a consulta INTEIRA, `data` volta null e o pedido nascia
      // SEM MEDIDAS E SEM PREÇO — a vendedora redigitava tudo, e quando não
      // redigitava saía pedido de valor ZERO (foi o que travou o 10007).
      ? db().from('toledo_negocio_produtos').select('produto_id, acabamento, medidas, preco_metro, preco_cheio, preco_piso, desconto_pct, espessura_mm, eletrostatica_superior, eletrostatica_inferior').eq('negocio_id', negocioId).order('created_at')
      : Promise.resolve({ data: [] }),
  ])

  const produtos: ProdutoOpcao[] = (rProdutos.data ?? []).map(normalizarProdutoOpcao)

  // Preço vigente por produto (mais recente que já começou e não venceu)
  const hoje = diaSP()
  const precos: Record<string, number> = {}
  const ordenados = [...(rPrecos.data ?? [])].sort((a, b) => String(b.vigencia_inicio).localeCompare(String(a.vigencia_inicio)))
  for (const p of ordenados) {
    if (String(p.vigencia_inicio) > hoje) continue
    if (p.vigencia_fim != null && String(p.vigencia_fim) < hoje) continue
    if (precos[p.produto_id] == null) precos[p.produto_id] = Number(p.preco_m2)
  }

  // kg/m² pré-calculado (peso em tempo real no client, autoridade continua no server)
  const pesos: Record<string, PesoProdutoInfo> = {}
  for (const p of rProdutos.data ?? []) {
    pesos[p.id] = montarPesoInfo(cat, { id: p.id, peso_extra_fixo_kg_m2: p.peso_extra_fixo_kg_m2 })
  }

  const clientes = (rClientes.data ?? []).map((c) => ({
    id: c.id as string,
    nome: c.nome as string,
    telefone: (c.telefones as string[] | null)?.[0] ?? null,
  }))

  // ── Conversão VENDIDO → PEDIDO (duplo check): o negócio do CRM pré-preenche o cliente ──
  const negocio = (rNegocio.data ?? null) as
    | { cliente_id: string | null; contato_nome: string | null; contato_telefone: string | null; cidade: string | null }
    | null
  const clientePreSelecionadoId = negocio?.cliente_id ?? null

  // Garante o cliente do negócio no seletor mesmo se estiver fora do top-500 carregado.
  if (clientePreSelecionadoId && !clientes.some((c) => c.id === clientePreSelecionadoId)) {
    const { data: cliDoNegocio } = await db()
      .from('toledo_clientes')
      .select('id, nome, telefones')
      .eq('id', clientePreSelecionadoId)
      .maybeSingle()
    if (cliDoNegocio) {
      clientes.unshift({
        id: cliDoNegocio.id as string,
        nome: cliDoNegocio.nome as string,
        telefone: (cliDoNegocio.telefones as string[] | null)?.[0] ?? null,
      })
    }
  }

  // Sem cliente cadastrado no negócio → usa o contato para o cadastro rápido.
  const contatoPreSelecionado = negocio
    ? { nome: negocio.contato_nome, telefone: negocio.contato_telefone, cidade: negocio.cidade }
    : null

  // Produtos do orçamento → itens já preenchidos no pedido (Ganhar → pedido). As
  // medidas mapeiam limpo; o acabamento (texto livre) vai pra observação do item, pra
  // vendedora estruturar cor/isolante/pintura no duplo check. Item livre (sem produto
  // do catálogo) é ignorado — a vendedora adiciona manualmente se precisar.
  const produtoAtivo = new Set(produtos.map((p) => p.id))
  const produtoPorId = new Map(produtos.map((p) => [p.id, p]))

  /**
   * EPS do orçamento → isolante do item ("TIPO|ESPESSURA").
   *
   * A cascata do orçamento já perguntou a espessura; sem trazer pra cá, o item
   * nasce SEM isolante e a produção roda sem consumir isopor — achado rodando o
   * fluxo (pedido 10008 baixou bobina e cola, e nenhum EPS). Só resolve quando
   * a espessura casa em UM tipo do produto; com ambiguidade, deixa em branco
   * pra pessoa escolher em vez de eu chutar EPS ou PIR.
   */
  function isolanteDoOrcamento(produtoId: string, espessura: number | null): string {
    if (espessura == null) return ''
    const opcoes = (produtoPorId.get(produtoId)?.isolantes ?? []).filter((iso) => iso.espessuras_mm.includes(espessura))
    return opcoes.length === 1 ? `${opcoes[0].tipo}|${espessura}` : ''
  }
  const itensIniciais = ((rNegProd.data ?? []) as {
    produto_id: string | null
    acabamento: string | null
    medidas: unknown
    preco_metro: number | string | null
    preco_cheio: number | string | null
    preco_piso: number | string | null
    desconto_pct: number | string | null
    espessura_mm: number | null
    eletrostatica_superior: string | null
    eletrostatica_inferior: string | null
  }[])
    .filter((np) => np.produto_id && produtoAtivo.has(np.produto_id))
    .map((np) => {
      const meds = Array.isArray(np.medidas)
        ? (np.medidas as { quantidade: number; comprimento_m: number; pingadeira: boolean; tamanho_pingadeira_cm?: number | null }[])
        : []
      const medidas =
        meds.length > 0
          ? meds.map((m) => ({
              quantidade: String(m.quantidade ?? ''),
              // Em mm, como o campo (15/09/2026): 5,4 m chega "5.400".
              comprimento: campoMmDeMetros(m.comprimento_m),
              pingadeira: (m.pingadeira ? 'COM' : 'SEM') as 'SEM' | 'COM',
              pingadeira_tamanho: m.pingadeira ? campoMmDeCm(m.tamanho_pingadeira_cm) : '',
              // Remonte ainda não existe no produto do funil — entra aqui, no
              // orçamento, que é onde a medida final é fechada.
              remonte_posicao: '' as '' | 'SUPERIOR' | 'INFERIOR',
              remonte_tamanho: '',
              remonte_pingadeira: false,
            }))
          : [
              {
                quantidade: '',
                comprimento: '',
                pingadeira: 'SEM' as 'SEM' | 'COM',
                pingadeira_tamanho: '',
                remonte_posicao: '' as '' | 'SUPERIOR' | 'INFERIOR',
                remonte_tamanho: '',
                remonte_pingadeira: false,
              },
            ]
      return {
        produto_id: np.produto_id as string,
        cor_superior: '',
        cor_inferior: '',
        acabamento_forro: '',
        isolante: isolanteDoOrcamento(np.produto_id as string, np.espessura_mm),
        pintura_face: '' as '' | 'SUPERIOR' | 'INFERIOR' | 'ELETROSTATICA',
        pintura_cor: '',
        eletrostatica_superior: np.eletrostatica_superior ?? '',
        eletrostatica_inferior: np.eletrostatica_inferior ?? '',
        com_filme: false,
        preco_m2: np.preco_metro != null ? String(np.preco_metro) : '',
        // Sugerido e mínimo vêm do orçamento (matriz, na faixa de metragem).
        // A tela mostra os dois e barra abaixo do piso; o servidor relê do
        // banco e barra de novo (a tela é sugestão).
        precoSugerido: np.preco_cheio != null ? Number(np.preco_cheio) : null,
        precoPiso: np.preco_piso != null ? Number(np.preco_piso) : null,
        desconto: np.desconto_pct != null && Number(np.desconto_pct) > 0 ? String(np.desconto_pct) : '',
        observacoes: np.acabamento ?? '',
        medidas,
      }
    })

  return (
    <>
      <PageHeader
        titulo={negocioId ? 'Confirmar venda → novo orçamento' : 'Novo orçamento manual'}
        sub="Isolante único por item · pingadeira por medida · área em m² em tempo real"
        acoes={
          <Link href="/painel/orcamentos" className="text-sm text-gray-500 hover:text-gray-700 underline">
            ← Voltar para orçamentos
          </Link>
        }
      />
      {negocioId && (
        <Card className="p-3 mb-4 border-amber-300 bg-amber-50 text-sm text-amber-900">
          <strong>Confirmando a venda do negócio.</strong> Confira o pedido com atenção — este é o duplo check antes de mandar para a produção (PCP).
          {itensIniciais.length > 0
            ? ' Os produtos do orçamento já vieram preenchidos — confira o acabamento (cor / isolante / pintura) de cada item.'
            : ''}
          {negocio?.contato_nome ? ` Contato do negócio: ${negocio.contato_nome}.` : ''}
        </Card>
      )}
      {produtos.length === 0 ? (
        <p className="text-sm text-red-700">Nenhum produto ativo no catálogo — cadastre produtos em Cadastros antes de criar pedidos.</p>
      ) : (
        <FormPedido
          produtos={produtos}
          clientes={clientes}
          precos={precos}
          pesos={pesos}
          negocioId={negocioId}
          clientePreSelecionadoId={clientePreSelecionadoId}
          contatoPreSelecionado={contatoPreSelecionado}
          itensIniciais={itensIniciais.length > 0 ? itensIniciais : null}
        />
      )}
    </>
  )
}
