// Luís IA — loop de tool-use contra a API da OpenAI (Chat Completions).
// RAW HTTP via fetch (CONVENTIONS 6: sem dependências novas).
//
// TROCA DE FORNECEDOR (Rodrigo, 28/07/2026): era Anthropic, virou OpenAI. O motivo
// decisivo não foi preço, foi ÁUDIO: a vendedora fala com o Luís, e a transcrição
// (Whisper) fica no mesmo fornecedor — uma chave, uma conta, uma fatura.
//
// READ-ONLY: as ferramentas são só consulta (src/lib/luis/tools.ts). O Luís
// PREPARA cadastro para a tela, mas quem grava é a pessoa, confirmando.
// Log de conversa best-effort p/ auditoria.
import 'server-only'
import type { Perfil } from '@/lib/supabase/server'
import { db } from '@/lib/data'
import { ferramentasDoPapel, executarFerramenta } from '@/lib/luis/tools'

// Modelo trocável por env no Vercel SEM mexer no código. Padrão barato, que é o
// que o Rodrigo pediu — a tarefa aqui é consultar dado, não escrever ensaio.
const MODELO = process.env.LUIS_MODELO?.trim() || 'gpt-4.1-mini'
const MAX_ITER = 6 // segurança contra loop de ferramentas

export type MsgEntrada = { role: 'user' | 'assistant'; content: string }
export type RespostaLuis = {
  resposta: string
  ferramentas: string[]
  erro?: 'sem_chave' | 'api' | 'limite'
}

// Formato de mensagem da Chat Completions (só o que consumimos).
interface ChamadaFerramenta {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}
interface MsgOpenAI {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content?: string | null
  tool_calls?: ChamadaFerramenta[]
  tool_call_id?: string
}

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
    '- Responda em português do chão de fábrica, direto e curto. Sem enrolação e sem',
    '  repetir a pergunta. Pode fechar com um "te ajudo em algo mais?" — é o tom que a',
    '  Toledo quer. Não faça perguntas de acompanhamento desnecessárias: se dá pra',
    '  responder, responda.',
    '- Traga o NÚMERO com a unidade certa (peças, kg, metros, m², R$). Se a ferramenta',
    '  avisar que ignorou ordens sem receita, diga que o número pode estar por baixo —',
    '  nunca entregue um total incompleto como se fosse fechado.',
    '- NUNCA responda só "não encontrei" quando a ferramenta trouxe dados. Se o que',
    '  ela pediu exatamente não existe mas há informação relacionada, DIGA O QUE',
    '  EXISTE: "não há registro de quem criou, mas o pedido é de 21/07 e o Kaique',
    '  imprimiu a folha em 27/07". Negar seco com dado na mão é pior que não ter dado.',
    '- Quando a ferramenta explicar POR QUE falta a informação (campo nota_*), repasse',
    '  o motivo em vez de deixar a pessoa achando que o sistema perdeu o registro.',
    '',
    '## Consultar × criar (regra do Rodrigo)',
    '- PERGUNTA (quanto, quem, quando, qual, cadê): responda no PRÓPRIO CHAT, com o',
    '  número e a conclusão. Exemplo: "para a semana que vem você vai precisar de 533',
    '  peças de EPS 30. Te ajudo em algo mais?"',
    '- PEDIDO DE CADASTRO (criar orçamento, lead, cliente): você NÃO grava nada. Explique',
    '  o que entendeu e diga que vai montar na tela para a pessoa conferir e confirmar.',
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
  const chave = process.env.OPENAI_API_KEY?.trim()
  if (!chave) {
    return {
      resposta:
        'Ainda não fui ativado neste ambiente. Peça pro administrador configurar a chave `OPENAI_API_KEY` no Vercel que eu já começo a ajudar. 🤵',
      ferramentas: [],
      erro: 'sem_chave',
    }
  }

  // A Chat Completions leva o system como primeira mensagem (não em campo próprio).
  const mensagens: MsgOpenAI[] = [
    { role: 'system', content: systemPrompt(perfil) },
    ...historico.map((m) => ({ role: m.role, content: m.content }) as MsgOpenAI),
  ]

  // Ferramentas no formato da OpenAI: {type:'function', function:{...}}.
  // Só as que ESTE papel pode usar (Rodrigo: "o Luisinho só pode funcionar na
  // tela que o funcionário tem acesso").
  const ferramentas = ferramentasDoPapel(perfil.papel).map((f) => ({
    type: 'function' as const,
    function: { name: f.name, description: f.description, parameters: f.input_schema },
  }))

  const usadas: string[] = []
  let tokensIn = 0
  let tokensOut = 0

  for (let iter = 1; iter <= MAX_ITER; iter++) {
    let data: {
      choices?: { message?: MsgOpenAI; finish_reason?: string }[]
      usage?: { prompt_tokens?: number; completion_tokens?: number }
    }
    try {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: MODELO,
          max_completion_tokens: 2048,
          messages: mensagens,
          ...(ferramentas.length > 0 ? { tools: ferramentas } : {}),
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

    tokensIn += data.usage?.prompt_tokens ?? 0
    tokensOut += data.usage?.completion_tokens ?? 0

    const msg = data.choices?.[0]?.message
    if (!msg) {
      const resposta = 'Não consegui montar uma resposta. Pode reformular?'
      await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut, erro: 'sem_choice' })
      return { resposta, ferramentas: usadas, erro: 'api' }
    }
    mensagens.push(msg)

    const chamadas = msg.tool_calls ?? []
    if (chamadas.length > 0) {
      for (const c of chamadas) {
        const nome = c.function?.name ?? ''
        usadas.push(nome)
        let input: Record<string, unknown> = {}
        try {
          input = c.function?.arguments ? JSON.parse(c.function.arguments) : {}
        } catch {
          input = {} // argumento malformado do modelo não derruba a conversa
        }
        let out: unknown
        try {
          out = await executarFerramenta(nome, input, perfil.papel)
        } catch (e) {
          out = { erro: e instanceof Error ? e.message : 'erro ao consultar' }
        }
        mensagens.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(out) })
      }
      continue // devolve os resultados e pede a próxima volta
    }

    const resposta = (msg.content ?? '').trim() || 'Não consegui montar uma resposta. Pode reformular?'
    await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut })
    return { resposta, ferramentas: usadas }
  }

  const resposta = 'Consultei bastante coisa mas não fechei a resposta. Pode reformular de um jeito mais direto?'
  await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: MAX_ITER, tokensIn, tokensOut, erro: 'limite' })
  return { resposta, ferramentas: usadas }
}
