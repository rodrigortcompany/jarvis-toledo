# Integração SEFAZ — NF-e

> ⛔ **Nada de integração real antes das pendências ⛔ resolvidas** (PEND-001,
> 003, 004, 020). Este documento é o desenho, não a implementação.

## Abstração

Nenhuma URL de SEFAZ dentro de regra de negócio. Tudo atrás de uma interface:

```ts
interface ProvedorNFe {
  autorizar(xmlAssinado): Promise<Retorno>
  consultar(chave): Promise<Retorno>
  cancelar(chave, justificativa): Promise<Retorno>
  cartaCorrecao(chave, texto, sequencia): Promise<Retorno>
  inutilizar(serie, de, ate, justificativa): Promise<Retorno>
  manifestar(chave, tipo): Promise<Retorno>
  distribuicao(ultimoNSU): Promise<Documento[]>
  statusServico(): Promise<Status>
}
```

Implementações: `ProvedorHomologacao`, `ProvedorProducao`, `ProvedorMock` (testes).
Endpoints ficam em **configuração versionada**, por UF e ambiente.

## Confiabilidade

| Requisito | Como |
|---|---|
| Fila | transmissão não bloqueia a tela |
| **Idempotência** | chave de acesso + sequência; reenviar não duplica |
| Retentativa + backoff | SEFAZ cai, e cair não pode virar nota perdida |
| Timeout | curto para não travar a fila |
| Circuit breaker | SEFAZ fora → contingência, não milhares de erros |
| Correlação | um id atravessa cálculo → XML → assinatura → protocolo |
| Reconciliação | consulta periódica: o que achamos que foi autorizado, foi? |

> **Idempotência é o requisito mais importante da lista.** O caso real que ela
> evita: transmite, dá timeout, o operador clica de novo — e a nota é autorizada
> duas vezes. Já vimos esse padrão neste projeto em outro contexto (romaneio
> avançando duas vezes e mandando dois WhatsApp ao cliente, corrigido em 31/07
> com guard atômico). Em NF-e o custo é muito maior.

## Fluxo

```mermaid
sequenceDiagram
  participant P as Pedido liberado
  participant D as Documento fiscal
  participant M as Motor tributário
  participant X as XML + Assinatura
  participant S as SEFAZ
  P->>D: gera pré-nota
  D->>M: calcula tributos
  M-->>D: tributos + memória
  D->>D: valida (XSD + consistência)
  D->>X: assina (A1)
  X->>S: autoriza
  S-->>D: protocolo
  D->>D: AUTORIZADO (imutável)
  Note over D: estoque · financeiro · logística reagem ao evento
```

## Contingência

Quando a SEFAZ não responde, o documento entra em contingência com registro do
motivo e do horário. **Sair da contingência é processo, não um clique** — as
notas emitidas nela precisam ser transmitidas e reconciliadas.

## Testes

Nunca contra a SEFAZ real (prompt §24). `ProvedorMock` cobre autorização,
rejeição, timeout, duplicidade e indisponibilidade.
