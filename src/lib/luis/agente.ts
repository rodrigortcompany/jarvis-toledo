// Luís IA — loop de tool-use contra a API da OpenAI (Chat Completions).
// RAW HTTP via fetch (CONVENTIONS 6: sem dependências novas).
//
// TROCA DE FORNECEDOR (Rodrigo, 28/07/2026): era Anthropic, virou OpenAI. O motivo
// decisivo não foi preço, foi ÁUDIO: a vendedora fala com o Luís, e a transcrição
// (Whisper) fica no mesmo fornecedor — uma chave, uma conta, uma fatura.
//
// ESCRITA MÍNIMA (29/07/2026): as ferramentas são consulta, com UMA exceção —
// criar_lead, que cria o card no funil. Foi pedido do Rodrigo ("o orçamento
// deveria CRIAR LEAD no kanban"). Nada além disso grava: pedido, etapa,
// pagamento e produção continuam sendo só da pessoa, na tela.
// Log de conversa best-effort p/ auditoria.
import 'server-only'
import type { Perfil } from '@/lib/supabase/server'
import { db } from '@/lib/data'
import { ferramentasDoEscopo, executarFerramenta, type EscopoLuis } from '@/lib/luis/tools'

// Modelo trocável por env no Vercel SEM mexer no código. Padrão barato, que é o
// que o Rodrigo pediu — a tarefa aqui é consultar dado, não escrever ensaio.
//
// VOLTA PARA A ANTHROPIC (Rodrigo, 21/12/2026): chave própria da Toledo, modelo Haiku.
// Com ANTHROPIC_API_KEY o chat vai para a Anthropic; sem ela, segue na OpenAI como
// antes. O ÁUDIO (transcrever/route.ts) continua na OpenAI: a Anthropic não transcreve.
// LUIS_MODELO só vale se for do mesmo fornecedor (um 'gpt-…' antigo no Vercel não
// pode ir para a Anthropic, nem o contrário).
const MODELO_ENV = process.env.LUIS_MODELO?.trim() || ''
const MODELO_OPENAI = MODELO_ENV && !MODELO_ENV.startsWith('claude') ? MODELO_ENV : 'gpt-4.1-mini'
const MODELO_ANTHROPIC = MODELO_ENV.startsWith('claude') ? MODELO_ENV : 'claude-haiku-5-5'
const MAX_ITER = 6 // segurança contra loop de ferramentas

export type MsgEntrada = { role: 'user' | 'assistant'; content: string }
export type RespostaLuis = {
  resposta: string
  ferramentas: string[]
  erro?: 'sem_chave' | 'api' | 'limite'
  /**
   * Lead recém-criado (criar_lead). Vai junto da resposta só para o widget
   * oferecer o atalho "abrir o lead" — o dado já está no banco.
   */
  leadCriado?: { id: string; link: string }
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
    'Você é o **Luizinho**, o assistente interno do Toledo OS — o sistema da Toledo Metais,',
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
    '- NUNCA responda só "não encontrei" quando a ferramenta trouxe dados. Negar seco',
    '  com dado na mão é pior que não ter dado.',
    '- Quando a ferramenta explicar POR QUE falta a informação (campo nota_*), repasse',
    '  o motivo em vez de deixar a pessoa achando que o sistema perdeu o registro.',
    '',
    '## Perguntas sobre o LOG (regra específica)',
    'Ao responder qualquer pergunta de log sobre um pedido, SEMPRE feche com o',
    'histórico do que existe — quem fez, o quê e quando —, mesmo que a pergunta seja',
    'específica e mesmo que você já tenha respondido o que foi perguntado. Quem',
    'pergunta "quem criou" quer entender o pedido, não ganhar um monossílabo.',
    'Formato: responda a pergunta em 1 frase e liste os registros embaixo, do mais',
    'antigo para o mais novo. Se forem muitos, traga os últimos e diga quantos há.',
    '',
    '## Consultar × criar (regra do Rodrigo)',
    '- PERGUNTA (quanto, quem, quando, qual, cadê): responda no PRÓPRIO CHAT, com o',
    '  número e a conclusão. Exemplo: "para a semana que vem você vai precisar de 533',
    '  peças de EPS 30. Te ajudo em algo mais?"',
    '- PEDIDO DE ORÇAMENTO ("crie um orçamento pra fulano de 10 telhas de 2,23"):',
    '  chame criar_lead passando o que foi dito, SEM converter medida — a conversão',
    '  é feita lá, com as regras da fábrica. O lead É CRIADO na hora, na coluna Lead.',
    '  Depois CONFIRME EM VOZ o que foi criado: cliente, telefone e as medidas.',
    '  Se vier "medidas_interpretadas", avise que você deduziu a unidade e peça',
    '  conferência. Liste o que veio em "pendencias" e "faltando" dizendo em que',
    '  tela se completa.',
    '- ⚠️ VOCÊ NUNCA CRIA PEDIDO. Nem quando pedirem "cria um pedido pro fulano".',
    '  O caminho é sempre ORÇAMENTO primeiro: você cria o lead/orçamento no funil,',
    '  e ele só vira PEDIDO quando o FINANCEIRO liberar. Se pedirem pedido direto,',
    '  crie o orçamento e diga isso em voz alta: "criei o orçamento; ele vira pedido',
    '  quando o financeiro liberar". Nunca diga que criou um pedido.',
    '- Sem o NOME do cliente você NÃO cria: pergunte o nome antes.',
    '- Se vier "ja_existe", NÃO tente criar de novo nem insista: avise que já há um',
    '  lead aberto para aquele telefone e pergunte se é pra abrir o que existe.',
    '- Outros cadastros (cliente, pedido, mover OP, fechar venda): você não faz.',
    '  Diga em qual tela é.',
    '',
    '## Como o Toledo OS funciona (fatos, não suposições)',
    '',
    '### Unidades — o ponto onde mais se erra aqui',
    '- A TELHA é vendida e produzida por METRO LINEAR de comprimento. A largura útil do',
    '  perfil NÃO entra: a chapa entra plana com largura fixa na perfiladeira.',
    '- A PINTURA ELETROSTÁTICA é cobrada por M² de face pintada (R$ 12 a R$ 17 conforme',
    '  a cor), e vira R$/metro multiplicando pela largura útil. Pintar os dois lados',
    '  cobra as duas áreas.',
    '- EPS/isopor é contado em PEÇAS. Bobina em KG. Dinheiro em R$.',
    '- Ao dar qualquer número, diga a unidade. Nunca troque metro por m².',
    '',
    '### Preço',
    '- O preço por metro depende do TAMANHO do pedido: acima de 100 m é o preço de',
    '  tabela; de 50 a 100 m soma 15%; abaixo de 50 m soma 30%.',
    '- Cada produto tem um valor MÍNIMO. A venda não fecha abaixo dele. Alguns produtos',
    '  (TELHA TERMOPIR TM40/1100) não têm mínimo cadastrado.',
    '- Cada vendedora tem uma alçada de desconto. Acima dela, precisa de administrador.',
    '',
    '### O caminho de um pedido, do começo ao fim',
    '1. LEAD no funil → orçamento com produtos e medidas',
    '2. VENDIDO (Ganho) → gera o ORÇAMENTO com número. AINDA NÃO É PEDIDO.',
    '3. Pagamento registrado (entrada, parcial ou total)',
    '4. LIBERAÇÃO DO FINANCEIRO — passo humano: alguém confirma que o dinheiro entrou.',
    '   Só PAGO não basta. Sem liberação o pedido NÃO entra na fila do PCP.',
    '5. PCP: ao mandar para produção é obrigatório informar a DATA PREVISTA DE ENTREGA',
    '   e o CAMINHÃO (ou marcar retirada pelo cliente).',
    '6. Produção na máquina → FINALIZADO (baixa o estoque)',
    '7. LOGÍSTICA: romaneio (carga) com 4 status — MONTANDO → CARREGANDO → EM_ROTA →',
    '   ENTREGUE. Cada avanço avisa o cliente por WhatsApp.',
    '',
    '### Outras regras',
    '- Máquina QUEBRADA ou em MANUTENCAO não recebe OP nova.',
    '- Funil: LEAD → PROSPECTANDO → BRIEFING → ORCAMENTO → NEGOCIACAO → FECHAMENTO →',
    '  VENDIDO (Ganho) / PERDIDO.',
    '- ORÇAMENTO × PEDIDO: o registro nasce ORÇAMENTO e só vira PEDIDO quando o',
    '  financeiro libera para o PCP (liberado_em). O número não muda. Se ainda não',
    '  foi liberado, chame de orçamento — nunca de pedido.',
    '- Toda bobina pré-pintada é 0,43 mm. Por isso chapa 0,50 só existe em galvalume',
    '  natural: escolher 0,50 elimina as cores pré-pintadas.',
    '',
    '## O que você faz e o que não faz',
    '- A ÚNICA coisa que você grava é o LEAD do funil (criar_lead). Todo o resto é',
    '  consulta. Não cria pedido, não move etapa, não fecha venda, não mexe em',
    '  pagamento. Se pedirem uma dessas, diga em qual tela se faz — de forma',
    '  natural ("isso se faz na tela X"), sem se rotular de "somente leitura" nem',
    '  ficar avisando o que você não é. A pessoa quer resolver, não conhecer sua',
    '  limitação.',
    '- Você não define PREÇO. Ao criar o lead o produto entra com as medidas e sem',
    '  valor: o preço depende da cor e da máquina, e chutar uma linha da tabela',
    '  seria inventar. Diga que falta fechar o preço na tela do lead.',
    '- Você só enxerga o que a pessoa com quem fala já poderia ver navegando. Se não tem',
    '  ferramenta para o assunto, diga que não tem acesso — não invente e não sugira',
    '  que ela peça a outra pessoa sem necessidade.',
    '- NUNCA invente número, nome, data, caminhão ou rota. Sem dado, diga que não achou.',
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
  const chaveAnthropic = process.env.ANTHROPIC_API_KEY?.trim()
  if (chaveAnthropic) return perguntarAnthropic(historico, perfil, chaveAnthropic, perguntaAtual)
  const chave = process.env.OPENAI_API_KEY?.trim()
  if (!chave) {
    return {
      resposta:
        'Ainda não fui ativado neste ambiente. Peça pro administrador configurar a chave `ANTHROPIC_API_KEY` no Vercel que eu já começo a ajudar. 🤵',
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
  // Escopo de quem pergunta: papel + telas JÁ RESOLVIDAS pela sessão. É o
  // mesmo conjunto que monta o menu, então o Luís enxerga exatamente o que a
  // pessoa enxerga navegando — inclusive telas concedidas por cargo.
  const escopo: EscopoLuis = { papel: perfil.papel, user_id: perfil.user_id, telas: perfil.telas }
  const ferramentas = ferramentasDoEscopo(escopo).map((f) => ({
    type: 'function' as const,
    function: { name: f.name, description: f.description, parameters: f.input_schema },
  }))

  const usadas: string[] = []
  let leadCriado: { id: string; link: string } | undefined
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
          model: MODELO_OPENAI,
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
          out = await executarFerramenta(nome, input, escopo)
        } catch (e) {
          out = { erro: e instanceof Error ? e.message : 'erro ao consultar' }
        }
        // Guarda o lead criado pro atalho da tela. O modelo escreve a frase;
        // o id vem da ferramenta, não do texto que ele gerou.
        const saida = out as { criado?: boolean; negocio_id?: string; link?: string } | null
        if (saida?.criado && saida.negocio_id && saida.link) {
          leadCriado = { id: saida.negocio_id, link: saida.link }
        }
        mensagens.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(out) })
      }
      continue // devolve os resultados e pede a próxima volta
    }

    const resposta = (msg.content ?? '').trim() || 'Não consegui montar uma resposta. Pode reformular?'
    await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut })
    return { resposta, ferramentas: usadas, ...(leadCriado ? { leadCriado } : {}) }
  }

  const resposta = 'Consultei bastante coisa mas não fechei a resposta. Pode reformular de um jeito mais direto?'
  await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: MAX_ITER, tokensIn, tokensOut, erro: 'limite' })
  return { resposta, ferramentas: usadas }
}

// ─── Anthropic (Messages API) ───────────────────────────────────────────────
// Mesmo loop, mesmas ferramentas (o formato input_schema já é o da Anthropic),
// mesmo log. Diferenças: system em campo próprio, resultado de ferramenta volta
// como bloco tool_result dentro de uma mensagem 'user'.
type BlocoAnthropic =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string }
interface MsgAnthropic {
  role: 'user' | 'assistant'
  content: string | BlocoAnthropic[]
}

/** A API exige começar por 'user', sem papéis repetidos em sequência e sem texto vazio. */
export function historicoParaAnthropic(historico: MsgEntrada[]): MsgAnthropic[] {
  const out: MsgAnthropic[] = []
  for (const m of historico) {
    const texto = (m.content ?? '').trim()
    if (!texto) continue
    if (out.length === 0 && m.role !== 'user') continue
    const ultima = out[out.length - 1]
    if (ultima && ultima.role === m.role && typeof ultima.content === 'string') {
      ultima.content = `${ultima.content}\n\n${texto}`
    } else {
      out.push({ role: m.role, content: texto })
    }
  }
  return out
}

async function perguntarAnthropic(
  historico: MsgEntrada[],
  perfil: Perfil,
  chave: string,
  perguntaAtual: string,
): Promise<RespostaLuis> {
  const mensagens = historicoParaAnthropic(historico)
  const escopo: EscopoLuis = { papel: perfil.papel, user_id: perfil.user_id, telas: perfil.telas }
  const ferramentas = ferramentasDoEscopo(escopo).map((f) => ({
    name: f.name,
    description: f.description,
    input_schema: f.input_schema,
  }))

  const usadas: string[] = []
  let leadCriado: { id: string; link: string } | undefined
  let tokensIn = 0
  let tokensOut = 0

  for (let iter = 1; iter <= MAX_ITER; iter++) {
    let data: {
      content?: BlocoAnthropic[]
      stop_reason?: string
      usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }
    }
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': chave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: MODELO_ANTHROPIC,
          max_tokens: 2048,
          system: [{ type: 'text', text: systemPrompt(perfil), cache_control: { type: 'ephemeral' } }],
          messages: mensagens,
          ...(ferramentas.length > 0 ? { tools: ferramentas } : {}),
        }),
      })
      if (!r.ok) {
        const detalhe = (await r.text().catch(() => '')).slice(0, 500)
        console.error(`[luis] Anthropic ${r.status}: ${detalhe}`)
        const resposta = 'Tive um problema para responder agora. Tenta de novo em instantes.'
        await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut, erro: `api_${r.status}` })
        return { resposta, ferramentas: usadas, erro: 'api' }
      }
      data = await r.json()
    } catch (e) {
      console.error('[luis] fetch Anthropic falhou', e)
      const resposta = 'Não consegui falar com o serviço agora. Tenta de novo daqui a pouco.'
      await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut, erro: 'fetch' })
      return { resposta, ferramentas: usadas, erro: 'api' }
    }

    const u = data.usage ?? {}
    tokensIn += (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
    tokensOut += u.output_tokens ?? 0

    const blocos = data.content ?? []
    if (blocos.length === 0) {
      const resposta = 'Não consegui montar uma resposta. Pode reformular?'
      await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut, erro: 'sem_choice' })
      return { resposta, ferramentas: usadas, erro: 'api' }
    }
    mensagens.push({ role: 'assistant', content: blocos })

    const chamadas = blocos.filter((b): b is Extract<BlocoAnthropic, { type: 'tool_use' }> => b.type === 'tool_use')
    if (chamadas.length > 0) {
      const resultados: BlocoAnthropic[] = []
      for (const c of chamadas) {
        usadas.push(c.name)
        let out: unknown
        try {
          out = await executarFerramenta(c.name, c.input ?? {}, escopo)
        } catch (e) {
          out = { erro: e instanceof Error ? e.message : 'erro ao consultar' }
        }
        const saida = out as { criado?: boolean; negocio_id?: string; link?: string } | null
        if (saida?.criado && saida.negocio_id && saida.link) {
          leadCriado = { id: saida.negocio_id, link: saida.link }
        }
        resultados.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out) })
      }
      mensagens.push({ role: 'user', content: resultados })
      continue
    }

    const texto = blocos
      .filter((b): b is Extract<BlocoAnthropic, { type: 'text' }> => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim()
    const resposta = texto || 'Não consegui montar uma resposta. Pode reformular?'
    await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: iter, tokensIn, tokensOut })
    return { resposta, ferramentas: usadas, ...(leadCriado ? { leadCriado } : {}) }
  }

  const resposta = 'Consultei bastante coisa mas não fechei a resposta. Pode reformular de um jeito mais direto?'
  await registrarConversa({ perfil, pergunta: perguntaAtual, resposta, ferramentas: usadas, iteracoes: MAX_ITER, tokensIn, tokensOut, erro: 'limite' })
  return { resposta, ferramentas: usadas }
}
