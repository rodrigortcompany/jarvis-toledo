# Painel Comercial — indicadores pedidos pelo Kaique

Lista recebida do Rodrigo em 07/08/2026, com prints do Pipedrive Insights:
**"é indispensável que fique igual ao que vou mandar"**.

⚠️ Ele avisou que ainda vai mandar mais e que depois dividimos em partes. Este
documento é o MAPA — o que cada indicador precisa e se o dado já existe. Nada
aqui foi implementado ainda.

## O que já dá para calcular hoje

| # | Indicador | Dado necessário | Situação |
|---|---|---|---|
| 1 | **Ticket médio** | valor dos ganhos ÷ nº de ganhos | ✅ pronto (`valor_estimado` + `ganho_em`) |
| 2 | **Faturamento do mês** | soma dos ganhos no período | ✅ pronto |
| 3 | **Motivo de negócio perdido** | `motivo_perda` agrupado | ✅ pronto |
| 4 | **Desempenho do vendedor** | ganho/perdido/aberto por vendedora | ✅ pronto |
| 5 | **Ciclo de venda** | `ganho_em − criado_em`, média | ✅ pronto |
| 6 | **Saúde do funil** | nº e valor por etapa + taxa de conversão | ✅ pronto |
| 7 | **Atividades concluídas e planejadas** | `toledo_atividades_crm.concluida` | ✅ pronto |
| 8 | **Atividades por usuário** | idem, agrupado por `usuario_id` | ✅ pronto |
| 9 | **Valor faturado ÷ atividades** | os dois acima, divididos | ✅ pronto |
| 10 | **Progressão de negócio** | quantas vezes cada etapa foi ALCANÇADA | ⚠️ ver abaixo |
| 11 | **Relatório de avanço** | negócios que avançaram no período | ⚠️ ver abaixo |

## O ponto de atenção (10 e 11)

Avanço e progressão não se calculam com a etapa ATUAL — precisam do **histórico
de mudanças**: "este negócio passou por Prospectando no dia 3 e por Em
orçamento no dia 5". Sem isso, um negócio que percorreu cinco etapas no mês
aparece só na última, e o gráfico do Pipedrive (que mostra 8.486 progressões)
não teria como existir.

A tabela `toledo_eventos_status` já guarda `de → para`, com autor e data. Falta
confirmar se TODA mudança de etapa do funil está sendo gravada nela — inclusive
o arrasto no board, que é por onde a maioria acontece. **Verificar antes de
prometer o gráfico.**

## Decisões já tomadas (Rodrigo, 07/08/2026)

🔴 **FATURAMENTO = PEDIDO LIBERADO.** Não é o "Ganho" do funil.

Isto vale para faturamento do mês, ticket médio e faturamento ÷ atividades — os
três mudam de número conforme a escolha. A vendedora marca Ganho quando fecha
com o cliente; o financeiro libera depois, e é a liberação que manda produzir.
Contar o Ganho antecipa receita que ainda pode não acontecer.

O Pipedrive só tem o primeiro momento; aqui existem os dois. Bate com a
competência do DRE (`domain/competencia.ts`), que já usa `liberado_em`.

⚠️ Consequência a mostrar na tela: **Ganho no funil e Faturamento vão divergir**,
e isso é correto, não erro. Um orçamento ganho hoje e liberado semana que vem
conta em semanas diferentes. Se a tela não explicar, alguém vai reportar como
bug todo mês.

**"Saúde do funil (10%)"** — descartado. Era média de mercado, não régua da
Toledo.

## Ainda a confirmar

**Período padrão** — os prints estão todos em "Mês passado". A tela abre no mês
corrente ou no fechado?

## ✅ Verificado: o histórico de etapa EXISTE e é gravado

`moverEtapa` chama `registrarEventoStatus` com `de → para`, autor e data
(actions.ts:211) — e o arrasto no board usa essa mesma action. Confirmado no
banco: 4 eventos de negócio gravados.

Então **Relatório de Avanço e Progressão de negócio são viáveis** com o que já
existe. Só têm pouco dado ainda porque a base é de teste.

⚠️ Um detalhe para a hora de implementar: a criação do lead (etapa inicial) NÃO
gera evento — só as mudanças. Para "progrediu N vezes" bater, a entrada em LEAD
precisa ser contada a partir de `criado_em`, senão o primeiro passo de todo
negócio some do gráfico.
