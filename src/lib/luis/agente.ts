// Luís IA (ADENDO A5) — loop de tool-use contra a Messages API da Anthropic.
// RAW HTTP via fetch (CONVENTIONS 6: sem dependências novas). READ-ONLY: as únicas
// ferramentas disponíveis são consultas (src/lib/luis/tools.ts) — não há como o
// modelo gravar nada. Log de conversa best-effort p/ auditoria (ADENDO A5).
import 'server-only'
import type { Perfil } from '@/lib/supabase/server'
import { db } from '@/lib/data'
import { ferramentasDoPapel, executarFerramenta } from '@/lib/luis/tools'

// Modelo trocável por env no Vercel SEM mexer no código (ex.: LUIS_MODELO=claude-haiku-4-5
// deixa mais rápido/barato). Padrão = Opus 4.8.
const MODELO = process.env.LUIS_MODELO?.trim() || 'claude-opus-4-8'
const MAX_ITER = 6 // segurança contra loop de ferramentas

export type MsgEntrada = { role: 'user' | 'assistant'; content: string }
export type RespostaLuis = {
  resposta: string
  ferramentas: string[]
  erro?: 'sem_chave' | 'api' | 'limite'
}

// Bloco de conteúdo da Messages API (só o que consumimos).
type Bloco =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: string; [k: string]: unknown }

function systemPrompt(perfil: Perfil): string {
  return [
    'Você é o **Luís**, o assistente interno do Toledo OS — o sistema da Toledo Metais,',
    'fábrica de telhas e painéis termoacústicos. Você atende PCP, produção, logística,',
    'comercial e administração dentro do próprio sistema.',
    '',
    `Está falando agora com ${perfil.nome} (papel: ${perfil.papel}).`,
    '',
    '## Como você trabalha',
    '- Responda SEMPRE com base nos DADOS do sistema. Para qualquer número, pedido, estoque,',
    '  máquina, OP ou funil, CHAME a ferramenta apropriada antes de responder. NUNCA invente',
    '  valores nem chute — se não tem o dado, diga que não encontrou.',
    '- Comece pela ferramenta que melhor cobre a pergunta; combine várias se precisar.',
    '- Responda em português do chão de fábrica, direto e curto. Sem enrolação, sem repetir',
    '  a pergunta, sem "posso ajudar em mais algo?". Não faça perguntas de acompanhamento',
    '  desnecessárias — se dá pra responder, responda.',
    '',
    '## Vocabulário do sistema',
    '- m² é a moeda universal (toda metragem em m²). Valores em R$.',
    '- Fluxo: Pedido → (pago) → OP (ordem de produção) → produção na máquina → expedição.',
    '- Gate de produção: o pedido só entra na fila do PCP quando está PAGO.',
    '- Máquina QUEBRADA ou em MANUTENCAO não recebe OP nova.',
    '- Funil comercial (CRM): LEAD → ATENDIMENTO → ORCAMENTO → NEGOCIACAO → VENDIDO/PERDIDO.',
    '',
    '## Limites da sua versão atual (v1)',
    '- Você é somente-leitura: consulta e sugere, mas NÃO executa ações (não cria pedido,',
    '  não move OP, não fecha venda). Se pedirem uma ação, explique como fazer na tela.',
    '- Logística de entrega ainda não está no ar (romaneio, veículos, rotas/corredores e',
    '  capacidade de caminhão chegam na Fase 3). Se perguntarem "qual caminhão leva a carga X"',
    '  ou algo de rota/entrega, diga com franqueza que essa parte ainda não está disponível —',
    '  não invente caminhão nem rota.',
  ].join('\n')
}

async function registrarConversa(args: {
  perfil: Perfil
  pergunta: string
  resposta: string
  ferramentas: string[]
  iteracoes: number
  tokensIn: number
  tokensOut: number
  erro?: string
}) {
  try {
    await db().from('toledo_luis_conversas').insert({
      usuario_id: args.perfil.user_id,
      papel: args.perfil.papel,
      pergunta: args.pergunta.slice(0, 4000),
      resposta: args.resposta.slice(0, 8000),
      ferramentas: args.ferramentas,
      iteracoes: args.iteracoes,
      tokens_in: args.tokensIn,
      tokens_out: args.tokensOut,
      erro: args.erro ?? null,
    })
  } catch {
    // auditoria é best-effort — nunca derruba a resposta ao usuário
  }
}

export async function perguntarLuis(historico: MsgEntrada[], perfil: Perfil): Promise<RespostaLuis> {
  const perguntaAtual = [...historico].reverse().find((m) => m.role === 'user')?.content ?? ''
  const chave = process.env.ANTHROPIC_API_KEY?.trim()
  if (!chave) {
    return { resposta: 'Ainda não fui ativado neste ambiente. Peça pro administrador configurar a chave `ANTHROPIC_API_KEY` no Vercel que eu já começo a ajudar. 🤵', ferramentas: [], erro: 'sem_chave' }
  }

  const mensagens: { role: 'user' | 'assistant'; content: unknown }[] = historico.map((m) => ({ role: m.role, content: m.content }))
  const usadas: string[] = []
  let tokensIn = 0
  let tokensOut = 0

  for (let iter = 1; iter <= MAX_ITER; iter++) {
    let data: { content?: Bloco[]; stop_reason?: string; usage?: { input_tokens?: number; output_tokens?: number } }
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': chave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: MODELO,
          max_tokens: 2048,
          output_config: { effort: 'low' },
          system: systemPrompt(perfil),
          // Só as ferramentas que ESTE papel pode usar (Rodrigo: "o Luisinho só
          // pode funcionar na tela que o funcionário tem acesso").
          tools: ferramentasDoPapel(perfil.papel),
          messages: mensagens,
        }),
      })
      if (!r.ok) {
        const detalhe = (await r.text().catch(() => '')).slice(0, 500)
        console.error(`[luis] API ${r.status}: ${detalhe}`)
        const resposta = 'Tive um problema para responder agora. Tenta de novo em instantes.'
        await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut, erro: `api_${r.status}` })
        return { resposta, ferramentas: usadas, erro: 'api' }
      }
      data = await r.json()
    } catch (e) {
      console.error('[luis] fetch falhou', e)
      const resposta = 'Não consegui falar com o serviço agora. Tenta de novo daqui a pouco.'
      await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut, erro: 'fetch' })
      return { resposta, ferramentas: usadas, erro: 'api' }
    }

    tokensIn += data.usage?.input_tokens ?? 0
    tokensOut += data.usage?.output_tokens ?? 0
    const blocos = data.content ?? []
    mensagens.push({ role: 'assistant', content: blocos })

    if (data.stop_reason === 'tool_use') {
      const resultados: unknown[] = []
      for (const b of blocos) {
        if (b.type === 'tool_use') {
          const nome = (b as { name: string }).name
          const id = (b as { id: string }).id
          const input = ((b as { input?: Record<string, unknown> }).input) ?? {}
          usadas.push(nome)
          let out: unknown
          let isErr = false
          try {
            out = await executarFerramenta(nome, input, perfil.papel)
          } catch (e) {
            out = { erro: e instanceof Error ? e.message : 'erro ao consultar' }
            isErr = true
          }
          resultados.push({ type: 'tool_result', tool_use_id: id, content: JSON.stringify(out), is_error: isErr })
        }
      }
      mensagens.push({ role: 'user', content: resultados })
      continue // pede a próxima volta ao modelo
    }

    // end_turn / max_tokens / stop_sequence → resposta final
    const texto = blocos
      .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim()
    const resposta = texto || 'Não consegui montar uma resposta. Pode reformular?'
    await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut })
    return { resposta, ferramentas: usadas }
  }

  const resposta = 'Consultei bastante coisa mas não fechei a resposta. Pode reformular de um jeito mais direto?'
  await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: MAX_ITER, tokensIn, tokensOut, erro: 'limite' })
  return { resposta, ferramentas: usadas, erro: 'limite' }
}
