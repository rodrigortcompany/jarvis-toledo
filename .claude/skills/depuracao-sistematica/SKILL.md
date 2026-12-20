---
name: depuracao-sistematica
description: Use ao encontrar QUALQUER bug, falha de teste, comportamento inesperado, problema de performance ou falha de integração — ANTES de propor qualquer correção. Impõe investigação de causa raiz em 4 fases. Correção de sintoma é falha. Vale especialmente sob pressão de tempo, quando o fix "óbvio" parece tentador, ou quando uma tentativa anterior não resolveu.
---

# Depuração Sistemática

Adaptado de `superpowers/systematic-debugging` (obra/superpowers, MIT), reconciliado
com a **Debugging Discipline** do `.claude/CLAUDE.md` deste repo.

> **Onde os dois divergem, o CLAUDE.md vence.** O upstream permite 3 tentativas
> antes de questionar arquitetura. Aqui o teto é **2 hipóteses**, e depois se
> pergunta ao usuário qual caminho explorar.

## Princípio

**SEMPRE achar a causa raiz antes de tentar corrigir. Corrigir sintoma é falha.**

## A Lei de Ferro

```
NENHUMA CORREÇÃO SEM INVESTIGAÇÃO DE CAUSA RAIZ ANTES
```

Se você não completou a Fase 1, você não pode propor fix.

## Ordem obrigatória (CLAUDE.md)

Antes de qualquer hipótese:

1. **Leia o arquivo e a linha exata.** Não a memória do arquivo, o arquivo.
2. **Confirme o fluxo de valores.** De onde vem, por onde passa, onde vira lixo.
3. **Declare UMA causa raiz, com evidência.**

Não proponha fix para hipótese não verificada no código.

## As 4 Fases

Complete cada fase antes de passar para a próxima.

### Fase 1 — Investigação de Causa Raiz

1. **Ler a mensagem de erro inteira.** Stack trace completo, número de linha,
   path, código do erro. A solução costuma estar escrita ali.
2. **Reproduzir de forma consistente.** Dá pra disparar de propósito? Quais os
   passos exatos? Acontece toda vez? Se não reproduz, junte mais dado, não chute.
3. **Conferir o que mudou.** `git diff`, commits recentes, dependência nova,
   env var, config, diferença de ambiente.
4. **Instrumentar as fronteiras, em sistema multi-camada.**

   Antes de propor fix, logue o que ENTRA e o que SAI de cada componente.
   Rode uma vez para descobrir ONDE quebra, depois investigue só ali.

   As fronteiras que mais quebram neste repo:
   ```
   tela (form) → server action → src/domain (regra) → Supabase → tela
   negócio VENDIDO → pedido → pagamento PAGO → fila do PCP → ordem de produção
   WhatsApp (uazapi) → webhook → roleta / notificação
   código → build → deployment Vercel → domínio
   ```
5. **Rastrear o fluxo de dados para trás.** Onde nasce o valor ruim? Quem chamou
   com ele? Suba até a origem. Corrija na origem, não no sintoma.
   (Técnica completa em `superpowers/systematic-debugging/root-cause-tracing.md`.)

### Fase 2 — Análise de Padrão

1. **Ache um exemplo que funciona** no mesmo codebase.
2. **Compare com a referência.** Se está implementando um padrão, leia a
   implementação de referência INTEIRA. Não passe o olho.
3. **Liste TODA diferença** entre o que funciona e o que quebra, por menor que
   pareça. Não assuma "isso não pode importar".
4. **Entenda as dependências:** config, env, permissão, ordem de execução.

### Fase 3 — Hipótese e Teste

1. **Formule UMA hipótese.** "Acho que X é a causa raiz porque Y." Específica.
2. **Teste minimamente.** A MENOR mudança possível. Uma variável por vez.
3. **Verifique antes de seguir.** Funcionou? Vá para a Fase 4. Não funcionou?
   Formule uma hipótese NOVA. Não empilhe fix sobre fix.
4. **Se não sabe, diga que não sabe.** Não finja entender.

**Teto de 2 hipóteses.** Se duas falharam, PARE e pergunte ao usuário qual
caminho explorar. Não tente a terceira sozinho.

### Fase 4 — Implementação

1. **Crie o caso de teste que falha** antes de corrigir. A reprodução mais
   simples possível. Automatizado se der, script solto se não houver framework.
2. **Um único fix.** Ataca a causa raiz identificada. Sem "já que estou aqui".
   Sem refactor de carona.
3. **Verifique.** Use a skill `verificacao-antes-de-concluir` antes de dizer que
   resolveu.
4. **Se 2 fixes falharam: questione a arquitetura.**

   Sinais de que o problema é estrutural, não pontual:
   - cada fix revela um problema novo em outro lugar
   - o fix exige "refatoração massiva" para caber
   - cada correção cria sintoma em outro ponto

   Isso não é hipótese errada, é arquitetura errada. Converse antes de insistir.

## Armadilhas conhecidas deste repo

Antes de formular hipótese, descarte estas. Todas já custaram sessão inteira:

| Sintoma | Causa que já foi | Onde conferir |
|---|---|---|
| Data/número errado por 1 | timezone, `setDate(0)` | o cálculo, não a exibição |
| Usuário logado vê tela vazia | sem linha em `toledo_profiles` ou papel errado | `toledo_profiles.papel` |
| Pedido não entra na fila do PCP | pagamento não está PAGO (gate) | `src/domain/status.ts` |
| Ordem de produção não nasce | produto sem receita cadastrada | Cadastros › Produtos › receita |
| Preço diferente do esperado | margem ou custo da bobina mudou | `docs/PRECO_COM_E_SEM_NOTA.md` |
| Mudança commitada não aparece | deploy não rodou, ou alias preso | `curl` na URL de produção |
| Env var "errada" | `.env.local` vence | precedência, não o valor |
| Query devolve 1000 e para | cap do PostgREST | paginação |
| Campo some ao salvar | payload parcial sobrescreve | o que o form manda, não o banco |
| Tela velha depois do fix | cache do browser | o chunk servido |

## Bandeiras Vermelhas — PARE e volte à Fase 1

- "Fix rápido agora, investigo depois"
- "Deixa eu só mudar X e ver se resolve"
- "Várias mudanças de uma vez, depois roda"
- "Pula o teste, eu confiro na mão"
- "Provavelmente é X, vou corrigir"
- "Não entendi direito mas isso talvez funcione"
- Propor solução antes de rastrear o fluxo de dados
- **Segunda tentativa falhou e você quer tentar a terceira**

## Racionalizações

| Desculpa | Realidade |
|---|---|
| "É simples, não precisa de processo" | Bug simples também tem causa raiz, e o processo é rápido nele |
| "É urgente, não dá tempo" | Sistemático é MAIS rápido que chutar em série |
| "Testo primeiro, investigo depois" | O primeiro fix define o padrão. Faça certo na largada |
| "Escrevo o teste depois de confirmar" | Fix sem teste não gruda |
| "Vários fixes de uma vez economiza" | Você não sabe qual funcionou, e cria bug novo |
| "A referência é longa, eu adapto" | Entendimento parcial garante bug |
| "Estou vendo o problema" | Ver sintoma não é entender causa |

## Referência Rápida

| Fase | O que faz | Critério de saída |
|---|---|---|
| **1. Causa raiz** | ler erro, reproduzir, ver o que mudou, instrumentar | entender O QUE e POR QUÊ |
| **2. Padrão** | achar o que funciona, comparar | diferenças listadas |
| **3. Hipótese** | UMA teoria, teste mínimo | confirmada, ou nova hipótese (teto 2) |
| **4. Implementação** | teste que falha, fix único, verificar | bug resolvido com evidência |

## Quando a investigação revela "não tem causa raiz"

Se for mesmo ambiental, de timing ou externo: documente o que investigou,
implemente tratamento adequado (retry, timeout, mensagem de erro) e adicione
log/monitoramento.

**Mas:** 95% dos "não tem causa raiz" são investigação incompleta.

## Técnicas de apoio

Disponíveis em `.claude/skills/superpowers/systematic-debugging/`:

- `root-cause-tracing.md` — rastrear o bug para trás na call stack
- `defense-in-depth.md` — validação em várias camadas depois de achar a raiz
- `condition-based-waiting.md` — trocar timeout arbitrário por polling de condição
