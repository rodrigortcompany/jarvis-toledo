// CADASTRO DO CLIENTE NO GANHO — as gravações, fora da action.
//
// O Ganho (`moverEtapa`) valida com `domain/cadastro-do-cliente` e
// `domain/acordo-do-ganho` e grava por aqui. Separado da action porque a action
// pede login, e estas gravações só precisam do cliente de serviço — é o que deixa
// `qa/ganho-cadastro-nota.test.ts` provar a escrita no banco de verdade.
//
// ⚠️ ISOLAMENTO: quem chama já conferiu que a vendedora é dona do negócio, e o
// `clienteId` vem do PEDIDO desse negócio (lido no servidor), nunca do navegador.

import { auditar, db } from '@/lib/data'
import type { EnderecoDeEntrega } from '@/domain/acordo-do-ganho'
import type { CadastroNormalizado } from '@/domain/cadastro-do-cliente'

/**
 * Grava um endereço na ficha do cliente. Mesmo CEP + número + rua é o mesmo
 * endereço: atualiza em vez de duplicar a ficha a cada venda.
 *
 * ⚠️ CEP VAZIO É NULL, e se compara com `is null`: sem papel o CEP pode faltar,
 * e `eq('cep', '')` nunca acharia a linha — cada Ganho criaria uma cópia.
 */
export async function gravarEnderecoDoCliente(
  clienteId: string,
  end: EnderecoDeEntrega,
  rotulo: 'Entrega' | 'Cadastro',
): Promise<{ id: string } | { erro: string }> {
  const cep = end.cep || null
  let busca = db().from('toledo_enderecos').select('id, logradouro').eq('cliente_id', clienteId).eq('numero', end.numero)
  busca = cep ? busca.eq('cep', cep) : busca.is('cep', null)
  const { data: iguais, error: eBusca } = await busca
  if (eBusca) return { erro: `Erro ao ler os endereços do cliente: ${eBusca.message}` }
  const mesmo = ((iguais ?? []) as { id: string; logradouro: string | null }[]).find(
    (e) => String(e.logradouro ?? '').trim().toLowerCase() === end.logradouro.toLowerCase(),
  )
  const campos: Record<string, unknown> = {
    logradouro: end.logradouro,
    numero: end.numero,
    complemento: end.complemento ?? null,
    bairro: end.bairro,
    cidade: end.cidade,
    uf: end.uf,
    cep,
  }
  // O endereço da nota não tem referência; gravar por ele não apaga a da entrega.
  if (end.referencia) campos.referencia = end.referencia
  if (mesmo) {
    const { error } = await db().from('toledo_enderecos').update(campos).eq('id', mesmo.id)
    return error ? { erro: `Erro ao gravar o endereço: ${error.message}` } : { id: mesmo.id }
  }
  const { data: novo, error } = await db()
    .from('toledo_enderecos')
    .insert({ cliente_id: clienteId, rotulo, ...campos })
    .select('id')
    .single()
  if (error || !novo) return { erro: `Erro ao gravar o endereço: ${error?.message ?? 'sem retorno'}` }
  return { id: novo.id as string }
}

/**
 * A CARTEIRA VALE PELO DOCUMENTO TAMBÉM: o mesmo CNPJ com outro telefone não é
 * cliente novo — é o cliente da colega (a regra de `conflitoDeCarteira`).
 * Devolve a frase que barra, ou `null`.
 */
export async function conflitoDeDocumento(clienteId: string, vendedoraId: string | null, cadastro: CadastroNormalizado): Promise<string | null> {
  const { data } = await db().from('toledo_clientes').select('id, nome, vendedor_dono_id').eq('cpf_cnpj', cadastro.documento).neq('id', clienteId)
  const alheio = ((data ?? []) as { id: string; nome: string; vendedor_dono_id: string | null }[]).find(
    (c) => c.vendedor_dono_id && c.vendedor_dono_id !== vendedoraId,
  )
  if (!alheio) return null
  const { data: dona } = await db().from('toledo_profiles').select('nome').eq('user_id', alheio.vendedor_dono_id as string).maybeSingle()
  return `Este ${cadastro.tipo === 'PJ' ? 'CNPJ' : 'CPF'} já é do cliente ${alheio.nome}, da carteira de ${dona?.nome ?? 'outra vendedora'}. Uma vendedora não atende o cliente da outra — fale com a gestão.`
}

/**
 * Grava o cadastro para a nota: nome, tipo, documento, inscrição estadual,
 * e-mail e qual endereço é o da nota (`enderecoEntregaId` quando é o mesmo da
 * entrega).
 *
 * ⚠️ SEM O NÚMERO DO DOCUMENTO NA AUDITORIA: CPF não vai para
 * `toledo_auditoria` (regra do projeto). Registra QUE mudou e quais campos.
 */
export async function gravarCadastroParaNota(args: {
  clienteId: string
  cadastro: CadastroNormalizado
  enderecoEntregaId: string | null
  usuarioId: string
  negocioId: string
}): Promise<{ ok: true } | { erro: string }> {
  const { clienteId, cadastro } = args
  let enderecoCadastroId = args.enderecoEntregaId
  if (cadastro.endereco) {
    const gravado = await gravarEnderecoDoCliente(clienteId, { ...cadastro.endereco, referencia: '' }, 'Cadastro')
    if ('erro' in gravado) return gravado
    enderecoCadastroId = gravado.id
  }
  if (!enderecoCadastroId) return { erro: 'O cadastro para a nota ficou sem endereço.' }
  const campos = {
    nome: cadastro.nome,
    tipo: cadastro.tipo,
    cpf_cnpj: cadastro.documento,
    inscricao_estadual: cadastro.inscricaoEstadual,
    sem_inscricao_estadual: cadastro.semInscricaoEstadual,
    email: cadastro.email,
    endereco_cadastro_id: enderecoCadastroId,
  }
  const { error } = await db().from('toledo_clientes').update(campos).eq('id', clienteId)
  if (error) return { erro: `Erro ao gravar o cadastro do cliente: ${error.message}` }
  await auditar({
    usuario_id: args.usuarioId,
    acao: 'cliente.cadastro_para_nota',
    entidade: 'toledo_clientes',
    entidade_id: clienteId,
    depois: { tipo: cadastro.tipo, campos: Object.keys(campos), negocio_id: args.negocioId },
  })
  return { ok: true }
}
