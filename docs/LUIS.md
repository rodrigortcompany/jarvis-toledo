# Luís IA — assistente interno do Toledo OS (ADENDO A5)

O "bonequinho Luís": chat flutuante dentro do painel que responde **com os dados
do sistema**. v1 é **somente-leitura** (consulta + sugestões, nunca ação).

## Como funciona

```
Widget (client)  →  POST /api/luis  →  perguntarLuis()  →  Messages API (Anthropic, raw HTTP)
src/components/       src/app/api/       src/lib/luis/         loop de tool-use manual
luis-widget.tsx       luis/route.ts      agente.ts               │
                                                                 ▼
                                                    ferramentas READ-ONLY (tools.ts)
                                                    → db() service role → Supabase
```

- **Gate:** só `pcp`, `producao`, `logistica`, `vendedor`, `financeiro` e `admin`
  enxergam/usam (o widget é escondido para os demais e a rota rejeita com 403).
- **Read-only por construção:** as únicas ferramentas são consultas curadas
  (`src/lib/luis/tools.ts`). Não há SQL livre nem ferramenta de escrita — o modelo
  não tem como alterar nada.
- **Auditoria:** cada troca vira uma linha em `toledo_luis_conversas`
  (pergunta, resposta, ferramentas usadas, tokens) — best-effort (nunca derruba a
  resposta).

## Ferramentas v1 (o que o Luís consegue consultar)

| Ferramenta | Responde coisas como |
|---|---|
| `resumo_operacional` | "como estamos hoje", panorama geral |
| `buscar_pedidos` | "pedidos sem pagamento", "pedidos do cliente X", prioritários |
| `detalhe_pedido` | tudo de UM pedido pelo número (itens, m², peso, OP, pagamento) |
| `producao_ops` | "o que está em produção", OPs por status/máquina |
| `maquinas` | "máquinas paradas", quem fabrica cada modelo (status A1) |
| `estoque_materiais` | "estoque de bobina", "o que está acabando" |
| `catalogo_produtos` | preço/m² vigente, largura útil |
| `funil_crm` | negócios por etapa/vendedora, "tarefas para hoje" |
| `equipe` | "quem são as vendedoras", papéis |

**Ainda NÃO faz** (chega na Fase 3, junto de A3/A4): logística de entrega —
qual caminhão leva a carga, rota/corredor, capacidade por produto. O Luís avisa
com franqueza que essa parte não está no ar em vez de inventar caminhão/rota.

## Ativar (ÚNICO passo pendente)

Precisa da env **`ANTHROPIC_API_KEY`** no projeto Vercel `toledo`. Sem ela, o Luís
aparece e responde "ainda não fui ativado" (degrada com elegância, não quebra nada).

```bash
# uma vez, no projeto toledo:
npx vercel env add ANTHROPIC_API_KEY production --token=<TOKEN> --scope=rt-companys-projects
# (cole a chave sk-ant-… quando pedir) e re-deploy.
```

Opcional: `LUIS_MODELO` (padrão `claude-opus-4-8`). Para respostas mais rápidas e
baratas: `LUIS_MODELO=claude-haiku-4-5`.

## Arquivos

- `supabase/migrations/006_luis_conversas.sql` — log de auditoria
- `src/lib/luis/tools.ts` — registro de ferramentas read-only (adicione as de
  logística aqui quando a F3 existir)
- `src/lib/luis/agente.ts` — system prompt + loop de tool-use (raw HTTP)
- `src/app/api/luis/route.ts` — endpoint (gate por papel)
- `src/components/luis-widget.tsx` — o bonequinho + chat
