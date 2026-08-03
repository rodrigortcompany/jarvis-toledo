# Superfície do Módulo Fiscal

> Segue o padrão do projeto: **server actions** para mutação, RSC para leitura.
> Sem REST próprio — o sistema não tem, e criar um só para o fiscal seria
> arquitetura paralela.

## Convenções herdadas

- action começa com `exigirPapel(...)` ou guard de tela
- toda mutação chama `auditar(...)`
- retorno `{ ok: true, ... } | { ok: false, erro: string }` — nunca exception para a tela
- transição de estado passa por `registrarEventoStatus`

## Ações previstas (Fase 1–2)

| Ação | Papel | Efeito |
|---|---|---|
| `salvarEmpresa` / `salvarEstabelecimento` | admin | cadastro + auditoria |
| `salvarParticipanteFiscal` | fiscal | dado fiscal do cliente/fornecedor |
| `salvarProdutoFiscal` | fiscal | NCM, CEST, origem, tipo de item |
| `salvarNaturezaOperacao` | fiscal | natureza |
| `salvarRegraTributaria` | fiscal | rascunho |
| `aprovarRegraTributaria` | **admin** | ativa a regra — quem aprova ≠ quem escreve |
| `importarXmlEntrada` | fiscal | XML original + hash, sem alterar |
| `sugerirDeParaProduto` | sistema | **sugere**, não aprova |
| `aprovarDeParaProduto` | fiscal | vincula produto do fornecedor ao interno |
| `conferirEntrada(nivel)` | conforme nível | comercial / física / fiscal |
| `aprovarEntrada` | fiscal | estoque + título a pagar + crédito sugerido |
| `analisarCredito` | fiscal | aprova, rejeita ou bloqueia |

## Ações da Fase 3 (⛔ não implementar ainda)

`gerarPreNota` · `calcularTributos` · `validarDocumento` · `assinarDocumento` ·
`transmitirDocumento` · `cancelarDocumento` · `emitirCartaCorrecao` ·
`inutilizarNumeracao` · `entrarContingencia`

## Rotas de leitura

```
/painel/fiscal                    visão geral
/painel/fiscal/cadastros/*        empresa, estabelecimento, participante, produto
/painel/fiscal/regras             regras tributárias + simulador
/painel/fiscal/entradas           XMLs recebidos e conferência
/painel/fiscal/documentos         documentos emitidos
/painel/fiscal/apuracao           períodos e livros
/danfe/[id]                       DANFE (impresso)
```

> O simulador de regra é o que permite ao contador testar *"nesta operação, qual
> regra o sistema escolhe e por quê?"* **antes** de emitir nota de verdade.
