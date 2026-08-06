# Telefonia — API4COM

Ligação com um clique dentro do lead/orçamento, com registro de quem ligou,
quem atendeu, quem desligou, duração e gravação.

Pedido do Rodrigo em 05/08/2026.

## Estado: CONFIGURADO (06/08/2026)

Token permanente criado, integração `toledo-os` registrada e webhook testado
ponta a ponta. Guardados em **Configurações → Integrações** (banco), não em
variável de ambiente — o admin troca sem deploy.

Conta: `toledometaiscom.api4com.com` · integração **id 149360**.

### Ramais da conta

| Ramal | Pessoa | E-mail |
|---|---|---|
| `1000` | Kaique | kaique@toledometais.com |
| `1001` | Creuza dos Anjos | vendas2@toledometais.com |
| `1002` | Heloisa Lima | vendas6@toledometais.com |
| `1003` | Milene Nunes | vendas4@toledometais.com |
| `1004` | Júlia Lima | vendas1@toledometais.com |

⚠️ Só o **Kaique** existe como usuário do Toledo OS hoje — o ramal dele já está
cadastrado. As outras quatro precisam ser criadas em **Equipe & Permissões**;
depois é só pôr o ramal em **Cadências & Vendedoras**. Sem ramal o botão de
ligar fica desabilitado, porque a central toca no ramal antes de discar.

### As outras integrações continuam de pé

| Gateway | Webhook | Situação |
|---|---|---|
| `sippulse` | não | intacta |
| `pipedrive` | sim | **intacta** — é a que já funcionava |
| `toledo-os` | sim | criada agora |

O `webhookConstraint` faz a central devolver ao Toledo OS **só o que saiu do
Toledo OS**: sem ele, ligação feita pelo Pipedrive cairia no nosso webhook
também, poluindo o histórico dos leads com chamadas de outro sistema.

## Como o webhook foi registrado

Já feito. Fica aqui para o dia em que a URL mudar:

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

⚠️ A API4COM **não assina** o webhook, mas aceita `webhookHeaders` — é por ali
que vai o `Authorization: Bearer <segredo>` que a rota exige. Testado em
produção em 06/08/2026:

| Requisição | Resposta |
|---|---|
| Com o segredo certo | `200` |
| Com segredo errado | `401` |
| Sem cabeçalho | `401` |

Sem o segredo configurado a rota recusa tudo (`503`) em vez de aceitar qualquer
POST da internet gravando ligação no CRM.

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
