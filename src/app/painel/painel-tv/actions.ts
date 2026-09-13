'use server'

// PAINEL TV — server actions da tela de configuração (admin-only).
//
// PADRÃO DA CASA (rh/encargos/actions.ts, equipe/cargos/actions.ts):
// `exigirPapel('admin')` no topo de TODA action — nunca o gate por tela, porque
// ação que reescreve o que a fábrica inteira vê na TV não pode ser autorizada
// pelo caminho que o chamador escolheu (a mesma razão de cargos/actions.ts:9-11).
// `validarConfigTv` roda de novo aqui, no SERVIDOR: o formulário já manda só
// chaves conhecidas, mas quem valida de verdade nunca é o cliente.
import 'server-only'
import { randomInt } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'
import { gerarCodigoTv, validarConfigTv } from '@/domain/painel-tv'
import { lerConfigTv } from './shared'

const ROTA = '/painel/painel-tv'
const MAX_SORTEIOS = 5

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

/**
 * Confirma que o `update` achou e mudou a linha `id=1`.
 *
 * 🔴 `update().eq('id', 1)` que não acha NENHUMA linha não lança erro — volta
 * `data: []` calado (a lição de `isolamento-entre-inquilinos.md`: update sem
 * linha é sucesso silencioso). Aqui não é isolamento entre orgs, é a MESMA
 * armadilha: sem conferir `data.length`, uma corrida rara em que a linha
 * `id=1` ainda não existe faria a tela dizer "salvo" sem ter salvo nada.
 */
function confirmarQueAchouALinha(data: unknown[] | null): void {
  if (!data || data.length === 0) ir('erro', 'Não encontrei a configuração da parede — recarregue a página e tente de novo.')
}

/** Grava quais painéis giram, em que ordem, e por quantos segundos cada um fica. */
export async function salvarPainelTv(formData: FormData): Promise<void> {
  const { perfil } = await exigirPapel('admin')

  const csv = String(formData.get('paineis') ?? '')
  const config = validarConfigTv({
    // CSV vazio → `''.split(',')` daria `['']`, uma chave inválida — mas
    // `validarConfigTv` já descarta chave desconhecida, então isto seria
    // inofensivo mesmo sem o `if`. O `if` só evita o trabalho à toa.
    paineis: csv ? csv.split(',') : [],
    segundosPorTela: formData.get('segundos_por_tela'),
  })

  // Garante a linha id=1 antes do update (primeira configuração de sempre).
  await lerConfigTv()

  const { data, error } = await db()
    .from('toledo_painel_tv')
    .update({
      paineis: config.paineis,
      segundos_por_tela: config.segundosPorTela,
      atualizado_em: new Date().toISOString(),
      atualizado_por: perfil.user_id,
    })
    .eq('id', 1)
    .select('id')
  if (error) ir('erro', `Não consegui salvar: ${error.message}`)
  confirmarQueAchouALinha(data)

  // 🔴 Nunca o código aqui: código é credencial, e esta action nem o recebe.
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'painel_tv.salvar',
    entidade: 'toledo_painel_tv',
    entidade_id: '1',
    depois: { paineis: config.paineis, segundosPorTela: config.segundosPorTela },
  })

  revalidatePath(ROTA)
  ir('ok', 'Configuração da parede salva.')
}

/** Liga ou desliga a parede pública — desligada, o link `/tv/<código>` para de abrir. */
export async function alternarParedeTv(formData: FormData): Promise<void> {
  const { perfil } = await exigirPapel('admin')
  const publico = formData.get('publico') === '1'

  await lerConfigTv()

  const { data, error } = await db()
    .from('toledo_painel_tv')
    .update({ publico, atualizado_em: new Date().toISOString(), atualizado_por: perfil.user_id })
    .eq('id', 1)
    .select('id')
  if (error) ir('erro', `Não consegui alterar: ${error.message}`)
  confirmarQueAchouALinha(data)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'painel_tv.alternar',
    entidade: 'toledo_painel_tv',
    entidade_id: '1',
    depois: { publico },
  })

  revalidatePath(ROTA)
  ir('ok', publico ? 'Parede ligada.' : 'Parede desligada.')
}

/**
 * Sorteia um código novo e substitui o atual — o link que estava colado na TV
 * para de funcionar na hora (a tela avisa isso ANTES, com `confirm()`).
 *
 * Mesmo `MAX_SORTEIOS` de `semearConfigTv` (shared.ts): sorteia de novo só
 * quando o UNIQUE de `codigo` bate (23505), o que é raro com 31^6 combinações
 * mas não impossível.
 *
 * 🔴 A auditoria NUNCA leva o código, nem o antigo nem o novo: `/painel/log` é
 * tela concedível (pode não ser só admin vendo), e o código é a credencial de
 * quem tem o link da TV.
 */
export async function trocarCodigoTv(): Promise<void> {
  const { perfil } = await exigirPapel('admin')
  await lerConfigTv()

  for (let tentativa = 0; tentativa < MAX_SORTEIOS; tentativa++) {
    const codigo = gerarCodigoTv((teto) => randomInt(teto))
    const agora = new Date().toISOString()
    const { data, error } = await db()
      .from('toledo_painel_tv')
      .update({ codigo, codigo_trocado_em: agora, atualizado_em: agora, atualizado_por: perfil.user_id })
      .eq('id', 1)
      .select('id')

    if (error) {
      if (error.code === '23505') continue // colisão de código: sorteia de novo
      ir('erro', `Não consegui trocar o código: ${error.message}`)
    }
    confirmarQueAchouALinha(data)

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'painel_tv.trocar_codigo',
      entidade: 'toledo_painel_tv',
      entidade_id: '1',
      depois: { codigo_trocado: true },
    })

    revalidatePath(ROTA)
    ir('ok', 'Código trocado — atualize o link na TV.')
  }

  ir('erro', `Não consegui sortear um código único depois de ${MAX_SORTEIOS} tentativas.`)
}
