---
name: verificacao-antes-de-concluir
description: Use SEMPRE antes de afirmar que algo está pronto, corrigido, passando, deployado ou no ar — exige rodar o comando de verificação e ler a saída ANTES de qualquer afirmação de sucesso. Vale para commit, deploy, PR, fix de bug, entrega ao cliente e handoff de subagente. Evidência antes de afirmação, sem exceção.
---

# Verificação Antes de Concluir

Adaptado de `superpowers/verification-before-completion` (obra/superpowers, MIT)
para o stack do Toledo OS.

## Princípio

**Evidência antes de afirmação. Sempre.**

Violar a letra desta regra é violar o espírito dela.

## A Lei de Ferro

```
NENHUMA AFIRMAÇÃO DE CONCLUSÃO SEM EVIDÊNCIA FRESCA DE VERIFICAÇÃO
```

Se você não rodou o comando de verificação **nesta mensagem**, você não pode
afirmar que passa.

"Fresca" quer dizer: nesta mensagem. Não numa mensagem anterior, não "há pouco",
não "quando eu rodei antes". O estado pode ter mudado entre uma coisa e outra.

## A Função de Portão

```
ANTES de afirmar qualquer status ou expressar satisfação:

1. IDENTIFICAR: qual comando prova essa afirmação?
2. RODAR: executar o comando COMPLETO (fresco, inteiro)
3. LER: saída completa, conferir exit code, contar falhas
4. CONFERIR: a saída confirma a afirmação?
   - Se NÃO: declarar o status real, com evidência
   - Se SIM: fazer a afirmação JUNTO com a evidência
5. SÓ ENTÃO: afirmar

Pular qualquer passo = mentir, não verificar
```

## Tabela de Prova — stack Toledo OS

| Afirmação | Prova exigida | NÃO serve |
|---|---|---|
| Testes passam | saída do `npm test`: 0 falhas | rodada anterior, "deve passar" |
| Lint limpo | saída do `npm run lint`: 0 erros | checagem parcial |
| Typecheck ok | saída do `npm run typecheck` | lint ter passado |
| Build passa | `npm run build` exit 0 | lint/typecheck ok |
| **Está no ar (Vercel)** | **`curl` na URL de produção + conferir o conteúdo novo** | **deployment criado, commit feito** |
| Alias aponta certo | `vercel alias` conferido / URL de prod responde a versão nova | `vercel --prod` ter rodado |
| Migration aplicada | `SELECT` no banco mostrando o resultado | migration escrita, "apply_migration" retornou ok |
| Bug corrigido | reproduzir o sintoma ORIGINAL e ver passar | código mudou, "deve ter resolvido" |
| Subagente concluiu | `git diff` mostrando as mudanças | agente reportou "sucesso" |
| Requisito atendido | checklist item a item contra o plano | testes passando |

## Armadilhas que já te custaram caro

Estas não são hipotéticas. São padrões registrados no histórico deste repo:

- **`commitado ≠ no ar`.** Commit e push não publicam nada sozinhos. Só está no ar
  quando o endereço real (`toledo.rtcompany.com.br`) mostra a mudança.
- **Domínio preso na versão velha.** Um deployment novo pode existir com o domínio
  ainda apontando para o anterior. Confira abrindo o domínio, não a URL do deployment.
- **Print de tela velha é cache do navegador.** Antes de debugar, recarregue com
  Ctrl+Shift+R ou abra numa aba anônima.
- **`npm run qa` mexe em dado real.** Ele cria e apaga pedidos no banco do `.env.local`.
  Só com o banco de teste.
- **Preço é a calculadora do Kaique.** Diferença de centavos entre o sistema e a
  calculadora é bug até prova em contrário; os casos travados em teste são a régua.

## Bandeiras Vermelhas — PARE

- Usar "deve", "provavelmente", "acho que", "aparentemente"
- Comemorar antes de verificar ("Pronto!", "Perfeito!", "Show!")
- Ir commitar / deployar / abrir PR sem verificação
- Confiar em relatório de sucesso de subagente
- Verificação parcial servindo de prova do todo
- Pensar "só dessa vez"
- Estar cansado e querer encerrar
- **Qualquer redação que sugira sucesso sem ter rodado a verificação**

## Prevenção de Racionalização

| Desculpa | Realidade |
|---|---|
| "Agora deve funcionar" | RODE a verificação |
| "Tenho confiança" | Confiança não é evidência |
| "Só dessa vez" | Não há exceção |
| "O lint passou" | Lint não é compilador |
| "O deploy subiu" | Subir não é estar no domínio |
| "O agente disse que fez" | Verifique por fora |
| "Estou cansado" | Cansaço não é desculpa |
| "Parcial já basta" | Parcial não prova nada |
| "Usei outra palavra, então a regra não vale" | Espírito acima da letra |

## Padrões

**Testes:**
```
✅ [roda npm test] [vê: 34/34 passando] "34 de 34 testes passam"
❌ "Deve passar agora"
```

**Deploy Vercel:**
```
✅ [vercel --prod] → [vercel alias set] → [curl na URL] → [vê conteúdo novo] "No ar"
❌ "Deployado" (com o alias ainda no deployment de 90 dias atrás)
```

**Teste de regressão:**
```
✅ Escreve → roda (passa) → reverte o fix → roda (TEM que falhar) → restaura → roda (passa)
❌ "Escrevi um teste de regressão" (sem o ciclo vermelho-verde)
```

**Delegação a subagente:**
```
✅ Agente reporta sucesso → confere git diff → valida as mudanças → reporta estado real
❌ Confiar no relatório
```

## Quando Aplicar

**SEMPRE antes de:**
- Qualquer variação de afirmação de sucesso ou conclusão
- Qualquer expressão de satisfação
- Commit, PR, deploy, encerramento de tarefa
- Passar para a próxima tarefa
- Delegar a subagente
- **Responder ao cliente que algo está pronto**

A regra vale para frases exatas, paráfrases, sinônimos e qualquer comunicação
que sugira conclusão ou correção.

## Interação com a Constitution

Reforça o **Artigo IV (No Invention)** e o **Artigo V (Quality First)**.
Declarar conclusão sem evidência é invenção.
