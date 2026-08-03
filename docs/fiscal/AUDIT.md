# Auditoria — Módulo Fiscal

## O que já existe

`toledo_auditoria` (usuário, ação, entidade, antes, depois, ts) e
`toledo_eventos_status` (transições). Em 31/07/2026 a classificação por área foi
corrigida: metade das ações é verbo solto (`criar`, `baixar`), então a **entidade**
entra na classificação — sem isso, filtrar o log por assunto não retornava nada.

O módulo fiscal usa a mesma trilha, com dois acréscimos: **motivo** e
**identificador de correlação**.

## O que se registra

Cadastros fiscais · produtos · classificações · **regras tributárias** ·
cálculos · documentos · créditos · aprovações · cancelamentos · cartas de
correção · inutilizações · períodos · **certificados** · permissões · exportações.

## Campos obrigatórios

| Campo | Por quê |
|---|---|
| usuário | quem responde pela ação |
| data e hora | quando |
| entidade + registro | sobre o quê |
| valor anterior / posterior | o que mudou de fato |
| **motivo** | cancelamento e reabertura de período exigem justificativa |
| origem | tela, action, importação, cron |
| **correlação** | amarra XML → cálculo → assinatura → transmissão → protocolo |

O identificador de correlação é o que permite responder *"o que aconteceu com a
nota 1234?"* em uma consulta, em vez de juntar log na mão.

## Memória de cálculo é auditoria

Cada tributo guarda base, redução, alíquota, valor, regra aplicada, **versão da
regra** e fundamento. Sem isso, uma nota emitida há seis meses vira mistério —
a regra pode ter mudado desde então, e a nota antiga precisa continuar
explicável **com a regra da época**.

## Log não se edita

Auditoria não tem tela de edição nem de exclusão. Ver
[SECURITY.md](./SECURITY.md) — a proteção precisa estar no banco, não só na
ausência de botão.
