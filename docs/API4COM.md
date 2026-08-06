# Telefonia — API4COM

Ligação com um clique dentro do lead/orçamento, com registro de quem ligou,
quem atendeu, quem desligou, duração e gravação.

Pedido do Rodrigo em 05/08/2026.

## Falta para funcionar

Duas variáveis de ambiente no Vercel (projeto `toledo`) e o ramal de cada
vendedora. Enquanto não vierem, o botão aparece **desabilitado** e explica o
que falta — nada quebra.

| Variável | O que é | Onde pegar |
|---|---|---|
| `API4COM_TOKEN` | Token de acesso permanente | `POST https://api.api4com.com/api/v1/users/accessTokens` com `{"ttl": -1}` |
| `API4COM_WEBHOOK_SECRET` | Segredo que só nós e a central sabemos | Inventar um valor longo e aleatório |

E no painel: **Comercial → Cadências & Vendedoras → editar** → campo
**Ramal API4COM** (ex.: `1000`). É por pessoa: a central toca no ramal de quem
clicou antes de discar para o cliente.

## Registrar o webhook na API4COM

Uma vez só, depois de ter o token:

```bash
curl -X PATCH https://api.api4com.com/api/v1/integrations \
  -H "Authorization: $API4COM_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "gateway": "toledo-os",
    "webhook": true,
    "webhookConstraint": { "metadata": { "gateway": "toledo-os" } },
    "metadata": {
      "webhookUrl": "https://toledo.rtcompany.com.br/api/api4com/webhook",
      "webhookVersion": "v1.4",
      "webhookTypes": ["channel-answer", "channel-hangup"]
    }
  }'
```

⚠️ A API4COM **não assina** o webhook. Como a rota precisa ser pública para a
central alcançá-la, ela se protege exigindo
`Authorization: Bearer <API4COM_WEBHOOK_SECRET>`. Se a central não permitir
cabeçalho personalizado, avise — dá para trocar por um caminho secreto na URL.
Sem o segredo configurado a rota **recusa tudo** (503), em vez de aceitar
qualquer POST da internet gravando ligação no CRM.

## Como funciona

1. A vendedora clica em **Ligar** no lead
2. `POST /api/v1/dialer` com o ramal dela, o telefone do cliente e um
   `metadata` com o id do negócio
3. **A central toca no ramal dela primeiro** — a tela avisa isso, senão ela
   atende, não entende e desliga, derrubando a ligação antes de existir
4. Quando ela atende, a central disca para o cliente
5. Os webhooks `channel-answer` e `channel-hangup` voltam com o mesmo `id` e
   preenchem duração, motivo do fim e a URL da gravação

## Decisões que valem lembrar

**A ligação é registrada ANTES de discar.** Se a API falhar, fica o rastro da
tentativa — e é justamente a ligação que não completa (número errado, ramal
fora do ar) que precisa aparecer.

**`chamada_id` é UNIQUE.** A operadora reenvia o webhook quando não recebe 200;
sem isso, cada reenvio viraria uma ligação fantasma no histórico do lead.

**Hora sem fuso é de Brasília.** A central manda `2026-08-05 14:00:00` sem
fuso. Interpretar como UTC jogaria toda ligação 3 horas para frente.

**"Completou mas ninguém falou" não é conversa.** `NORMAL_CLEARING` com duração
zero é a chamada que tecnicamente funcionou e ninguém atendeu. Tratar como
encerrada normal faria o histórico mostrar dez ligações "normais" para um
cliente que nunca atendeu.

**Sem DDD não disca.** O cadastro tem o mesmo número em três formatos; um
número sem DDD tocaria em alguém aleatório na cidade da fábrica.
