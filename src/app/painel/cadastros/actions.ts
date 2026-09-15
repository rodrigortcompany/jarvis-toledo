'use server'

// Módulo CADASTROS — server actions (CONVENTIONS: exigirPapel no topo,
// auditar() em toda mutação; sem transição de status neste módulo).

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, exigirPapel, auditar, registrarEventoStatus } from '@/lib/data'
import { inscricaoEstadualValida, limparInscricaoEstadual } from '@/domain/cadastro-do-cliente'
import {
  num,
  texto,
  parseLista,
  parseIsolantes,
  normalizarCor,
  TIPOS_PRODUTO,
  CATEGORIAS_MATERIAL,
  UNIDADES_MATERIAL,
  FACES,
  STATUS_MAQUINA,
  infoStatusMaquina,
} from './shared'

const RAIZ = '/painel/cadastros'

/** Volta para a tela de origem com mensagem de erro no topo do form. */
function falhar(caminho: string, msg: string): never {
  redirect(`${caminho}?erro=${encodeURIComponent(msg)}`)
}

function concluir(caminho: string, ok: string): never {
  redirect(`${caminho}?ok=${encodeURIComponent(ok)}`)
}

function str(fd: FormData, campo: string): string {
  return String(fd.get(campo) ?? '').trim()
}

// ════════════════════════════════════════════════════════════════
// PRODUTOS
// ════════════════════════════════════════════════════════════════

interface DadosProduto {
  nome: string
  tipo: string
  largura_util_m: number
  comprimento_max_m: number
  peso_extra_fixo_kg_m2: number | null
  atributos: { cores: string[]; isolantes: { tipo: string; espessuras_mm: number[] }[]; semi: boolean }
  unidade_venda: 'M' | 'UN'
  preco_unitario: number | null
  material_revenda_id: string | null
}

function lerProduto(fd: FormData, volta: string): DadosProduto {
  const nome = str(fd, 'nome')
  const tipo = str(fd, 'tipo')
  const largura = num(fd.get('largura_util_m'))
  const comprimento = num(fd.get('comprimento_max_m'))
  // PEÇA POR UNIDADE (parafuso, cumieira — 15/09/2026): não tem largura nem
  // comprimento; tem preço por peça e, se for revenda, o material do estoque.
  const unidade: 'M' | 'UN' = str(fd, 'unidade_venda') === 'UN' ? 'UN' : 'M'
  const precoUnitario = num(fd.get('preco_unitario'))
  if (!nome) falhar(volta, 'Informe o nome do produto.')
  if (!TIPOS_PRODUTO.some((t) => t.valor === tipo)) falhar(volta, 'Tipo de produto inválido.')
  if (unidade === 'M') {
    if (largura == null || largura <= 0) falhar(volta, 'Largura útil (m) é obrigatória e deve ser maior que zero.')
    if (comprimento == null || comprimento <= 0) falhar(volta, 'Comprimento máximo (m) é obrigatório e deve ser maior que zero.')
  }
  if (unidade === 'UN' && precoUnitario != null && precoUnitario <= 0) falhar(volta, 'Preço por peça deve ser maior que zero.')
  // 🔴 PEÇA COM PREÇO FIXO É REVENDA: tem que dizer de qual material do estoque
  // sai. Sem ele, a ordem de produção a trataria como fabricada e travaria o
  // pedido inteiro por falta de receita (revisão, 15/09/2026).
  if (unidade === 'UN' && precoUnitario != null && !str(fd, 'material_revenda_id')) {
    falhar(volta, 'Peça com preço por peça sai pronta do estoque: escolha o material do estoque (revenda).')
  }
  const { isolantes, erro } = parseIsolantes(fd.get('isolantes'))
  if (erro) falhar(volta, erro)
  return {
    nome,
    tipo,
    largura_util_m: unidade === 'M' ? largura! : largura ?? 0,
    comprimento_max_m: unidade === 'M' ? comprimento! : comprimento ?? 0,
    peso_extra_fixo_kg_m2: num(fd.get('peso_extra_fixo_kg_m2')),
    atributos: {
      cores: parseLista(fd.get('cores')).map(normalizarCor),
      isolantes,
      semi: fd.get('semi') === 'on',
    },
    unidade_venda: unidade,
    // Telha não tem preço fixo nem material de revenda (constraint da 078).
    preco_unitario: unidade === 'UN' ? precoUnitario : null,
    material_revenda_id: unidade === 'UN' ? str(fd, 'material_revenda_id') || null : null,
  }
}

export async function criarProduto(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const volta = `${RAIZ}/produtos/novo`
  const dados = lerProduto(fd, volta)
  const { data, error } = await db().from('toledo_produtos').insert(dados).select('id').single()
  if (error) falhar(volta, `Erro ao salvar produto: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_produtos', entidade_id: data.id, depois: dados })
  revalidatePath(`${RAIZ}/produtos`)
  concluir(`${RAIZ}/produtos`, `Produto "${dados.nome}" criado.`)
}

export async function atualizarProduto(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'id')
  const volta = `${RAIZ}/produtos/${id}`
  if (!id) falhar(`${RAIZ}/produtos`, 'Produto não informado.')
  const dados = lerProduto(fd, volta)
  const svc = db()
  const { data: antes } = await svc.from('toledo_produtos').select('*').eq('id', id).maybeSingle()
  if (!antes) falhar(`${RAIZ}/produtos`, 'Produto não encontrado.')
  const { error } = await svc.from('toledo_produtos').update(dados).eq('id', id)
  if (error) falhar(volta, `Erro ao salvar produto: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_produtos', entidade_id: id, antes, depois: dados })
  revalidatePath(`${RAIZ}/produtos`)
  concluir(`${RAIZ}/produtos`, `Produto "${dados.nome}" atualizado.`)
}

export async function alternarAtivoProduto(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'id')
  const ativo = str(fd, 'ativo') === '1'
  const svc = db()
  const { data: antes } = await svc.from('toledo_produtos').select('id, nome, ativo').eq('id', id).maybeSingle()
  if (!antes) falhar(`${RAIZ}/produtos`, 'Produto não encontrado.')
  const { error } = await svc.from('toledo_produtos').update({ ativo }).eq('id', id)
  if (error) falhar(`${RAIZ}/produtos/${id}`, `Erro: ${error.message}`)
  await auditar({
    usuario_id: perfil.user_id,
    acao: ativo ? 'reativar' : 'inativar',
    entidade: 'toledo_produtos',
    entidade_id: id,
    antes,
    depois: { ativo },
  })
  revalidatePath(`${RAIZ}/produtos`)
  concluir(`${RAIZ}/produtos`, `Produto "${antes.nome}" ${ativo ? 'reativado' : 'inativado'}.`)
}

// ════════════════════════════════════════════════════════════════
// MATERIAIS
// ════════════════════════════════════════════════════════════════

interface DadosMaterial {
  nome: string
  categoria: string
  unidade: string
  peso_kg_por_unidade: number | null
  custo_medio: number | null
  custo_referencia: number | null
  min_bobinas: number | null
  min_kg: number | null
}

function lerMaterial(fd: FormData, volta: string): DadosMaterial {
  const nome = str(fd, 'nome')
  const categoria = str(fd, 'categoria')
  const unidade = str(fd, 'unidade')
  if (!nome) falhar(volta, 'Informe o nome do material.')
  if (!CATEGORIAS_MATERIAL.some((c) => c.valor === categoria)) falhar(volta, 'Categoria inválida.')
  if (!UNIDADES_MATERIAL.some((u) => u.valor === unidade)) falhar(volta, 'Unidade inválida.')
  const peso = num(fd.get('peso_kg_por_unidade'))
  if (peso != null && peso <= 0) falhar(volta, 'Peso por unidade deve ser maior que zero.')
  return {
    nome,
    categoria,
    unidade,
    peso_kg_por_unidade: peso,
    custo_medio: num(fd.get('custo_medio')),
    custo_referencia: num(fd.get('custo_referencia')),
    min_bobinas: num(fd.get('min_bobinas')),
    min_kg: num(fd.get('min_kg')),
  }
}

/** Material aparece em alguma receita (base ou variante)? — spec-catalogo §7. */
async function materialUsadoEmReceita(materialId: string): Promise<boolean> {
  const svc = db()
  const [base, variante] = await Promise.all([
    svc.from('toledo_receita_base_itens').select('id', { count: 'exact', head: true }).eq('material_id', materialId),
    svc.from('toledo_receita_variante_itens').select('id', { count: 'exact', head: true }).eq('material_id', materialId),
  ])
  return (base.count ?? 0) > 0 || (variante.count ?? 0) > 0
}

export async function criarMaterial(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const volta = `${RAIZ}/materiais/novo`
  const dados = lerMaterial(fd, volta)
  const { data, error } = await db().from('toledo_materiais').insert(dados).select('id').single()
  if (error) falhar(volta, `Erro ao salvar material: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_materiais', entidade_id: data.id, depois: dados })
  revalidatePath(`${RAIZ}/materiais`)
  concluir(`${RAIZ}/materiais`, `Material "${dados.nome}" criado.`)
}

export async function atualizarMaterial(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'id')
  const volta = `${RAIZ}/materiais/${id}`
  if (!id) falhar(`${RAIZ}/materiais`, 'Material não informado.')
  const dados = lerMaterial(fd, volta)
  // Bloqueio (spec-catalogo §7): material usado em receita PRECISA de peso —
  // sem peso_kg_por_unidade o peso da carga não fecha (ErroPeso na Fase 3).
  if (dados.peso_kg_por_unidade == null && (await materialUsadoEmReceita(id))) {
    falhar(volta, 'Este material está em uma receita: o peso por unidade (kg) é obrigatório — sem ele o peso da carga não fecha.')
  }
  const svc = db()
  const { data: antes } = await svc.from('toledo_materiais').select('*').eq('id', id).maybeSingle()
  if (!antes) falhar(`${RAIZ}/materiais`, 'Material não encontrado.')
  const { error } = await svc.from('toledo_materiais').update(dados).eq('id', id)
  if (error) falhar(volta, `Erro ao salvar material: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_materiais', entidade_id: id, antes, depois: dados })
  revalidatePath(`${RAIZ}/materiais`)
  concluir(`${RAIZ}/materiais`, `Material "${dados.nome}" atualizado.`)
}

export async function alternarAtivoMaterial(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'id')
  const ativo = str(fd, 'ativo') === '1'
  const svc = db()
  const { data: antes } = await svc.from('toledo_materiais').select('id, nome, ativo').eq('id', id).maybeSingle()
  if (!antes) falhar(`${RAIZ}/materiais`, 'Material não encontrado.')
  if (!ativo && (await materialUsadoEmReceita(id))) {
    falhar(`${RAIZ}/materiais/${id}`, 'Este material está em uma receita — remova-o das receitas antes de inativar.')
  }
  const { error } = await svc.from('toledo_materiais').update({ ativo }).eq('id', id)
  if (error) falhar(`${RAIZ}/materiais/${id}`, `Erro: ${error.message}`)
  await auditar({
    usuario_id: perfil.user_id,
    acao: ativo ? 'reativar' : 'inativar',
    entidade: 'toledo_materiais',
    entidade_id: id,
    antes,
    depois: { ativo },
  })
  revalidatePath(`${RAIZ}/materiais`)
  concluir(`${RAIZ}/materiais`, `Material "${antes.nome}" ${ativo ? 'reativado' : 'inativado'}.`)
}

// ════════════════════════════════════════════════════════════════
// MÁQUINAS
// ════════════════════════════════════════════════════════════════

interface DadosMaquina {
  nome: string
  tipos_produto: string[]
  largura_util_m: number | null
  largura_bobina_aceita: number | null
  capacidade_m2_dia: number | null
}

function lerMaquina(fd: FormData, volta: string): DadosMaquina {
  const nome = str(fd, 'nome')
  if (!nome) falhar(volta, 'Informe o nome da máquina.')
  const tipos = fd
    .getAll('tipos_produto')
    .map(String)
    .filter((t) => TIPOS_PRODUTO.some((tp) => tp.valor === t))
  if (tipos.length === 0) falhar(volta, 'Marque ao menos um tipo de telha que a máquina roda.')
  return {
    nome,
    tipos_produto: tipos,
    largura_util_m: num(fd.get('largura_util_m')),
    largura_bobina_aceita: num(fd.get('largura_bobina_aceita')),
    capacidade_m2_dia: num(fd.get('capacidade_m2_dia')),
  }
}

export async function criarMaquina(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const volta = `${RAIZ}/maquinas/novo`
  const dados = lerMaquina(fd, volta)
  const { data, error } = await db().from('toledo_maquinas').insert(dados).select('id').single()
  if (error) falhar(volta, `Erro ao salvar máquina: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_maquinas', entidade_id: data.id, depois: dados })
  revalidatePath(`${RAIZ}/maquinas`)
  concluir(`${RAIZ}/maquinas`, `Máquina "${dados.nome}" criada.`)
}

export async function atualizarMaquina(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'id')
  const volta = `${RAIZ}/maquinas/${id}`
  if (!id) falhar(`${RAIZ}/maquinas`, 'Máquina não informada.')
  const dados = lerMaquina(fd, volta)
  const svc = db()
  const { data: antes } = await svc.from('toledo_maquinas').select('*').eq('id', id).maybeSingle()
  if (!antes) falhar(`${RAIZ}/maquinas`, 'Máquina não encontrada.')
  const { error } = await svc.from('toledo_maquinas').update(dados).eq('id', id)
  if (error) falhar(volta, `Erro ao salvar máquina: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_maquinas', entidade_id: id, antes, depois: dados })
  revalidatePath(`${RAIZ}/maquinas`)
  concluir(`${RAIZ}/maquinas`, `Máquina "${dados.nome}" atualizada.`)
}

export async function alternarAtivoMaquina(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'id')
  const ativo = str(fd, 'ativo') === '1'
  const svc = db()
  const { data: antes } = await svc.from('toledo_maquinas').select('id, nome, ativo').eq('id', id).maybeSingle()
  if (!antes) falhar(`${RAIZ}/maquinas`, 'Máquina não encontrada.')
  const { error } = await svc.from('toledo_maquinas').update({ ativo }).eq('id', id)
  if (error) falhar(`${RAIZ}/maquinas/${id}`, `Erro: ${error.message}`)
  await auditar({
    usuario_id: perfil.user_id,
    acao: ativo ? 'reativar' : 'inativar',
    entidade: 'toledo_maquinas',
    entidade_id: id,
    antes,
    depois: { ativo },
  })
  revalidatePath(`${RAIZ}/maquinas`)
  concluir(`${RAIZ}/maquinas`, `Máquina "${antes.nome}" ${ativo ? 'reativada' : 'inativada'}.`)
}

/**
 * ADENDO A1 — mudar status operacional da máquina (OPERANDO|PARADA|MANUTENCAO|QUEBRADA).
 * Motivo é OBRIGATÓRIO quando o novo status não é OPERANDO.
 * Transição registrada em EVENTO_STATUS (entidade 'maquina') + auditoria.
 */
export async function mudarStatusMaquina(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'id')
  const novo = str(fd, 'status_operacional')
  const motivo = texto(fd.get('status_motivo'))
  const volta = `${RAIZ}/maquinas/${id}`
  if (!id) falhar(`${RAIZ}/maquinas`, 'Máquina não informada.')
  if (!STATUS_MAQUINA.some((s) => s.valor === novo)) falhar(volta, 'Status operacional inválido.')
  const svc = db()
  const { data: antes } = await svc
    .from('toledo_maquinas')
    .select('id, nome, status_operacional, status_motivo, status_desde')
    .eq('id', id)
    .maybeSingle()
  if (!antes) falhar(`${RAIZ}/maquinas`, 'Máquina não encontrada.')
  if (antes.status_operacional === novo) {
    falhar(volta, `A máquina já está ${infoStatusMaquina(novo).rotulo.toLowerCase()}.`)
  }
  if (novo !== 'OPERANDO' && !motivo) {
    falhar(volta, 'Informe o motivo — obrigatório quando a máquina não está operando (parada, manutenção ou quebrada).')
  }
  const dados = { status_operacional: novo, status_motivo: motivo, status_desde: new Date().toISOString() }
  const { error } = await svc.from('toledo_maquinas').update(dados).eq('id', id)
  if (error) falhar(volta, `Erro ao mudar status: ${error.message}`)
  await registrarEventoStatus({
    entidade: 'maquina',
    entidade_id: id,
    de: antes.status_operacional,
    para: novo,
    usuario_id: perfil.user_id,
    motivo,
  })
  await auditar({ usuario_id: perfil.user_id, acao: 'mudar_status', entidade: 'toledo_maquinas', entidade_id: id, antes, depois: dados })
  revalidatePath(`${RAIZ}/maquinas`)
  concluir(volta, `Máquina "${antes.nome}" agora está ${infoStatusMaquina(novo).rotulo.toUpperCase()}.`)
}

// ════════════════════════════════════════════════════════════════
// CLIENTES + ENDEREÇOS
// ════════════════════════════════════════════════════════════════
// Obs.: toledo_clientes NÃO tem coluna `ativo` no 001_nucleo.sql — inativação
// de cliente fica pendente de migration futura (registrado em IDEIAS_FUTURAS).

interface DadosCliente {
  tipo: 'PF' | 'PJ'
  nome: string
  cpf_cnpj: string | null
  inscricao_estadual: string | null
  sem_inscricao_estadual: boolean
  telefones: string[]
  email: string | null
}

function lerCliente(fd: FormData, volta: string): DadosCliente {
  const nome = str(fd, 'nome')
  const tipo = str(fd, 'tipo')
  if (!nome) falhar(volta, 'Informe o nome / razão social.')
  if (tipo !== 'PF' && tipo !== 'PJ') falhar(volta, 'Tipo de cliente inválido.')
  // Inscrição estadual é de empresa; "não tem" e o número não convivem (migration 082).
  const ie = tipo === 'PJ' ? limparInscricaoEstadual(fd.get('inscricao_estadual')) : ''
  if (ie && !inscricaoEstadualValida(ie)) falhar(volta, 'Inscrição estadual com 8 a 14 números — confira.')
  return {
    tipo,
    nome,
    cpf_cnpj: texto(fd.get('cpf_cnpj')),
    inscricao_estadual: ie || null,
    sem_inscricao_estadual: tipo === 'PJ' && !ie && fd.get('sem_inscricao_estadual') === 'on',
    telefones: parseLista(fd.get('telefones')),
    email: texto(fd.get('email')),
  }
}

export async function criarCliente(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const volta = `${RAIZ}/clientes/novo`
  const dados = lerCliente(fd, volta)
  const { data, error } = await db().from('toledo_clientes').insert(dados).select('id').single()
  if (error) falhar(volta, `Erro ao salvar cliente: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_clientes', entidade_id: data.id, depois: dados })
  revalidatePath(`${RAIZ}/clientes`)
  concluir(`${RAIZ}/clientes/${data.id}`, `Cliente "${dados.nome}" criado — agora cadastre o endereço.`)
}

export async function atualizarCliente(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'id')
  const volta = `${RAIZ}/clientes/${id}`
  if (!id) falhar(`${RAIZ}/clientes`, 'Cliente não informado.')
  const dados = lerCliente(fd, volta)
  const svc = db()
  const { data: antes } = await svc.from('toledo_clientes').select('*').eq('id', id).maybeSingle()
  if (!antes) falhar(`${RAIZ}/clientes`, 'Cliente não encontrado.')
  const { error } = await svc.from('toledo_clientes').update(dados).eq('id', id)
  if (error) falhar(volta, `Erro ao salvar cliente: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_clientes', entidade_id: id, antes, depois: dados })
  revalidatePath(`${RAIZ}/clientes`)
  concluir(volta, `Cliente "${dados.nome}" atualizado.`)
}

interface DadosEndereco {
  rotulo: string | null
  logradouro: string | null
  numero: string | null
  bairro: string | null
  cidade: string
  uf: string | null
  cep: string | null
  janela_descarga: string | null
  condicoes_descarga: string | null
}

function lerEndereco(fd: FormData, volta: string): DadosEndereco {
  const cidade = str(fd, 'cidade')
  if (!cidade) falhar(volta, 'Cidade é obrigatória no endereço (alimenta corredores de frete na Fase 3).')
  return {
    rotulo: texto(fd.get('rotulo')),
    logradouro: texto(fd.get('logradouro')),
    numero: texto(fd.get('numero')),
    bairro: texto(fd.get('bairro')),
    cidade,
    uf: texto(fd.get('uf'))?.toUpperCase().slice(0, 2) ?? null,
    cep: texto(fd.get('cep')),
    janela_descarga: texto(fd.get('janela_descarga')),
    condicoes_descarga: texto(fd.get('condicoes_descarga')),
  }
}

export async function criarEndereco(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const clienteId = str(fd, 'cliente_id')
  const volta = `${RAIZ}/clientes/${clienteId}`
  if (!clienteId) falhar(`${RAIZ}/clientes`, 'Cliente não informado.')
  const dados = lerEndereco(fd, volta)
  const { data, error } = await db()
    .from('toledo_enderecos')
    .insert({ ...dados, cliente_id: clienteId })
    .select('id')
    .single()
  if (error) falhar(volta, `Erro ao salvar endereço: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_enderecos', entidade_id: data.id, depois: dados })
  revalidatePath(volta)
  concluir(volta, 'Endereço adicionado.')
}

export async function atualizarEndereco(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'endereco_id')
  const clienteId = str(fd, 'cliente_id')
  const volta = `${RAIZ}/clientes/${clienteId}`
  if (!id) falhar(volta, 'Endereço não informado.')
  const dados = lerEndereco(fd, volta)
  const svc = db()
  const { data: antes } = await svc.from('toledo_enderecos').select('*').eq('id', id).maybeSingle()
  if (!antes) falhar(volta, 'Endereço não encontrado.')
  const { error } = await svc.from('toledo_enderecos').update(dados).eq('id', id)
  if (error) falhar(volta, `Erro ao salvar endereço: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_enderecos', entidade_id: id, antes, depois: dados })
  revalidatePath(volta)
  concluir(volta, 'Endereço atualizado.')
}

export async function removerEndereco(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const id = str(fd, 'endereco_id')
  const clienteId = str(fd, 'cliente_id')
  const volta = `${RAIZ}/clientes/${clienteId}`
  const svc = db()
  const { data: antes } = await svc.from('toledo_enderecos').select('*').eq('id', id).maybeSingle()
  if (!antes) falhar(volta, 'Endereço não encontrado.')
  const { error } = await svc.from('toledo_enderecos').delete().eq('id', id)
  if (error) falhar(volta, `Erro ao remover endereço (pode estar em uso em pedido): ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'remover', entidade: 'toledo_enderecos', entidade_id: id, antes })
  revalidatePath(volta)
  concluir(volta, 'Endereço removido.')
}

// ════════════════════════════════════════════════════════════════
// RECEITAS (BOM) — prints 137–142
// ════════════════════════════════════════════════════════════════

/** Bloqueio spec-catalogo §7: material em receita sem peso → ErroPeso na Fase 3. */
async function exigirMaterialComPeso(materialId: string, volta: string): Promise<void> {
  const { data: material } = await db()
    .from('toledo_materiais')
    .select('id, nome, peso_kg_por_unidade, ativo')
    .eq('id', materialId)
    .maybeSingle()
  if (!material) falhar(volta, 'Material não encontrado.')
  if (!material.ativo) falhar(volta, `Material "${material.nome}" está inativo.`)
  if (material.peso_kg_por_unidade == null) {
    falhar(volta, `Material "${material.nome}" está sem peso por unidade (kg) — cadastre o peso antes de usar em receita, senão o peso da carga não fecha.`)
  }
}

export async function criarReceita(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const volta = `${RAIZ}/receitas/${produtoId}`
  if (!produtoId) falhar(`${RAIZ}/receitas`, 'Produto não informado.')
  const svc = db()
  const { data: existente } = await svc.from('toledo_receitas').select('id').eq('produto_id', produtoId).maybeSingle()
  if (existente) falhar(volta, 'Este produto já tem receita cadastrada.')
  const { data, error } = await svc.from('toledo_receitas').insert({ produto_id: produtoId }).select('id').single()
  if (error) falhar(volta, `Erro ao criar receita: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_receitas', entidade_id: data.id, depois: { produto_id: produtoId } })
  revalidatePath(volta)
  concluir(volta, 'Receita criada — agora monte a base e as variantes.')
}

// ── Itens da BASE ──

export async function adicionarItemBase(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const receitaId = str(fd, 'receita_id')
  const materialId = str(fd, 'material_id')
  const qtd = num(fd.get('qtd_por_metro'))
  const papel = str(fd, 'papel') || null
  const volta = `${RAIZ}/receitas/${produtoId}`
  if (!receitaId || !materialId) falhar(volta, 'Escolha o material.')
  if (qtd == null || qtd <= 0) falhar(volta, 'Quantidade por m² deve ser maior que zero.')
  if (papel && !FACES.some((f) => f.valor === papel)) falhar(volta, 'Face inválida.')
  await exigirMaterialComPeso(materialId, volta)
  const dados = { receita_id: receitaId, material_id: materialId, qtd_por_metro: qtd, papel }
  const { data, error } = await db().from('toledo_receita_base_itens').insert(dados).select('id').single()
  if (error) falhar(volta, `Erro ao adicionar item: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_receita_base_itens', entidade_id: data.id, depois: dados })
  revalidatePath(volta)
  concluir(volta, 'Item adicionado à base.')
}

export async function atualizarItemBase(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const itemId = str(fd, 'item_id')
  const materialId = str(fd, 'material_id')
  const qtd = num(fd.get('qtd_por_metro'))
  const papel = str(fd, 'papel') || null
  const volta = `${RAIZ}/receitas/${produtoId}`
  if (qtd == null || qtd <= 0) falhar(volta, 'Quantidade por m² deve ser maior que zero.')
  if (papel && !FACES.some((f) => f.valor === papel)) falhar(volta, 'Face inválida.')
  await exigirMaterialComPeso(materialId, volta)
  const svc = db()
  const { data: antes } = await svc.from('toledo_receita_base_itens').select('*').eq('id', itemId).maybeSingle()
  if (!antes) falhar(volta, 'Item da base não encontrado.')
  const dados = { material_id: materialId, qtd_por_metro: qtd, papel }
  const { error } = await svc.from('toledo_receita_base_itens').update(dados).eq('id', itemId)
  if (error) falhar(volta, `Erro ao salvar item: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_receita_base_itens', entidade_id: itemId, antes, depois: dados })
  revalidatePath(volta)
  concluir(volta, 'Item da base salvo.')
}

export async function removerItemBase(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const itemId = str(fd, 'item_id')
  const volta = `${RAIZ}/receitas/${produtoId}`
  const svc = db()
  const { data: antes } = await svc.from('toledo_receita_base_itens').select('*').eq('id', itemId).maybeSingle()
  if (!antes) falhar(volta, 'Item da base não encontrado.')
  const { error } = await svc.from('toledo_receita_base_itens').delete().eq('id', itemId)
  if (error) falhar(volta, `Erro ao remover item: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'remover', entidade: 'toledo_receita_base_itens', entidade_id: itemId, antes })
  revalidatePath(volta)
  concluir(volta, 'Item removido da base.')
}

// ── Variantes ──

/** Bloqueio spec-catalogo §7: variante duplicada (mesmo tipo + espessura). */
async function exigirVarianteUnica(receitaId: string, tipo: string | null, espessura: number | null, volta: string, ignorarId?: string): Promise<void> {
  const { data: variantes } = await db()
    .from('toledo_receita_variantes')
    .select('id, tipo_isolante, espessura_mm')
    .eq('receita_id', receitaId)
  const duplicada = (variantes ?? []).some(
    (v) =>
      v.id !== ignorarId &&
      (v.tipo_isolante ?? '') === (tipo ?? '') &&
      (v.espessura_mm == null ? null : Number(v.espessura_mm)) === espessura,
  )
  if (duplicada) {
    falhar(volta, `Já existe variante ${tipo ?? 'sem isolante'}${espessura != null ? ` ${espessura} mm` : ''} nesta receita.`)
  }
}

export async function criarVariante(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const receitaId = str(fd, 'receita_id')
  const nome = str(fd, 'nome')
  const tipo = texto(fd.get('tipo_isolante'))?.toUpperCase() ?? null
  const espessura = num(fd.get('espessura_mm'))
  const volta = `${RAIZ}/receitas/${produtoId}`
  if (!nome) falhar(volta, 'Informe o nome da variante (ex.: EPS 30 MM).')
  await exigirVarianteUnica(receitaId, tipo, espessura, volta)
  const dados = { receita_id: receitaId, nome, tipo_isolante: tipo, espessura_mm: espessura }
  const { data, error } = await db().from('toledo_receita_variantes').insert(dados).select('id').single()
  if (error) falhar(volta, `Erro ao criar variante: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_receita_variantes', entidade_id: data.id, depois: dados })
  revalidatePath(volta)
  concluir(volta, `Variante "${nome}" criada — adicione os itens dela.`)
}

export async function atualizarVariante(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const varianteId = str(fd, 'variante_id')
  const nome = str(fd, 'nome')
  const tipo = texto(fd.get('tipo_isolante'))?.toUpperCase() ?? null
  const espessura = num(fd.get('espessura_mm'))
  const volta = `${RAIZ}/receitas/${produtoId}`
  if (!nome) falhar(volta, 'Informe o nome da variante.')
  const svc = db()
  const { data: antes } = await svc.from('toledo_receita_variantes').select('*').eq('id', varianteId).maybeSingle()
  if (!antes) falhar(volta, 'Variante não encontrada.')
  await exigirVarianteUnica(antes.receita_id, tipo, espessura, volta, varianteId)
  const dados = { nome, tipo_isolante: tipo, espessura_mm: espessura }
  const { error } = await svc.from('toledo_receita_variantes').update(dados).eq('id', varianteId)
  if (error) falhar(volta, `Erro ao salvar variante: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_receita_variantes', entidade_id: varianteId, antes, depois: dados })
  revalidatePath(volta)
  concluir(volta, `Variante "${nome}" salva.`)
}

export async function removerVariante(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const varianteId = str(fd, 'variante_id')
  const volta = `${RAIZ}/receitas/${produtoId}`
  const svc = db()
  const { data: antes } = await svc.from('toledo_receita_variantes').select('*').eq('id', varianteId).maybeSingle()
  if (!antes) falhar(volta, 'Variante não encontrada.')
  const { error } = await svc.from('toledo_receita_variantes').delete().eq('id', varianteId)
  if (error) falhar(volta, `Erro ao remover variante: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'remover', entidade: 'toledo_receita_variantes', entidade_id: varianteId, antes })
  revalidatePath(volta)
  concluir(volta, `Variante "${antes.nome}" removida (itens dela saíram junto).`)
}

// ── Itens de variante ──

export async function adicionarItemVariante(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const varianteId = str(fd, 'variante_id')
  const materialId = str(fd, 'material_id')
  const qtd = num(fd.get('qtd_por_metro'))
  const volta = `${RAIZ}/receitas/${produtoId}`
  if (!varianteId || !materialId) falhar(volta, 'Escolha o material.')
  if (qtd == null || qtd <= 0) falhar(volta, 'Quantidade por m² deve ser maior que zero.')
  await exigirMaterialComPeso(materialId, volta)
  const dados = { variante_id: varianteId, material_id: materialId, qtd_por_metro: qtd }
  const { data, error } = await db().from('toledo_receita_variante_itens').insert(dados).select('id').single()
  if (error) falhar(volta, `Erro ao adicionar item: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_receita_variante_itens', entidade_id: data.id, depois: dados })
  revalidatePath(volta)
  concluir(volta, 'Item adicionado à variante.')
}

export async function atualizarItemVariante(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const itemId = str(fd, 'item_id')
  const materialId = str(fd, 'material_id')
  const qtd = num(fd.get('qtd_por_metro'))
  const volta = `${RAIZ}/receitas/${produtoId}`
  if (qtd == null || qtd <= 0) falhar(volta, 'Quantidade por m² deve ser maior que zero.')
  await exigirMaterialComPeso(materialId, volta)
  const svc = db()
  const { data: antes } = await svc.from('toledo_receita_variante_itens').select('*').eq('id', itemId).maybeSingle()
  if (!antes) falhar(volta, 'Item da variante não encontrado.')
  const dados = { material_id: materialId, qtd_por_metro: qtd }
  const { error } = await svc.from('toledo_receita_variante_itens').update(dados).eq('id', itemId)
  if (error) falhar(volta, `Erro ao salvar item: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_receita_variante_itens', entidade_id: itemId, antes, depois: dados })
  revalidatePath(volta)
  concluir(volta, 'Item da variante salvo.')
}

export async function removerItemVariante(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const produtoId = str(fd, 'produto_id')
  const itemId = str(fd, 'item_id')
  const volta = `${RAIZ}/receitas/${produtoId}`
  const svc = db()
  const { data: antes } = await svc.from('toledo_receita_variante_itens').select('*').eq('id', itemId).maybeSingle()
  if (!antes) falhar(volta, 'Item da variante não encontrado.')
  const { error } = await svc.from('toledo_receita_variante_itens').delete().eq('id', itemId)
  if (error) falhar(volta, `Erro ao remover item: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'remover', entidade: 'toledo_receita_variante_itens', entidade_id: itemId, antes })
  revalidatePath(volta)
  concluir(volta, 'Item removido da variante.')
}

// ── Mapa cor→bobina (toledo_materiais_pintura) ──

export async function criarPintura(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const volta = `${RAIZ}/receitas`
  const cor = normalizarCor(str(fd, 'cor'))
  const face = str(fd, 'face')
  const materialId = str(fd, 'material_id')
  if (!cor) falhar(volta, 'Informe a cor (ex.: BRANCO).')
  if (!FACES.some((f) => f.valor === face)) falhar(volta, 'Face inválida.')
  if (!materialId) falhar(volta, 'Escolha a bobina da cor.')
  const svc = db()
  const { data: material } = await svc.from('toledo_materiais').select('id, nome, categoria, ativo').eq('id', materialId).maybeSingle()
  if (!material) falhar(volta, 'Material não encontrado.')
  if (material.categoria !== 'BOBINA') falhar(volta, `"${material.nome}" não é bobina — o mapa de pintura troca a bobina da face.`)
  if (!material.ativo) falhar(volta, `Bobina "${material.nome}" está inativa.`)
  const dados = { cor, face, material_id: materialId }
  const { data, error } = await svc.from('toledo_materiais_pintura').insert(dados).select('id').single()
  if (error) {
    if (error.code === '23505') falhar(volta, `Já existe bobina cadastrada para ${cor} · ${face === 'FACE_SUPERIOR' ? 'face superior' : 'face inferior'} — remova a linha antiga primeiro.`)
    falhar(volta, `Erro ao salvar: ${error.message}`)
  }
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_materiais_pintura', entidade_id: data.id, depois: dados })
  revalidatePath(volta)
  concluir(volta, `Pintura ${cor} mapeada.`)
}

export async function removerPintura(fd: FormData) {
  const { perfil } = await exigirPapel('pcp')
  const volta = `${RAIZ}/receitas`
  const id = str(fd, 'pintura_id')
  const svc = db()
  const { data: antes } = await svc.from('toledo_materiais_pintura').select('*').eq('id', id).maybeSingle()
  if (!antes) falhar(volta, 'Linha de pintura não encontrada.')
  const { error } = await svc.from('toledo_materiais_pintura').delete().eq('id', id)
  if (error) falhar(volta, `Erro ao remover: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'remover', entidade: 'toledo_materiais_pintura', entidade_id: id, antes })
  revalidatePath(volta)
  concluir(volta, `Pintura ${antes.cor} removida.`)
}
