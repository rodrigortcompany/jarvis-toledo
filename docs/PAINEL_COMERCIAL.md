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

## Perguntas que mudam o resultado

**"Saúde do funil (10% excelente)"** — 10% de quê? Provavelmente a taxa de
conversão de lead para venda considerada boa. Confirmar com o Kaique qual é a
régua: abaixo de X é ruim, acima de Y é excelente.

**Faturamento = ganho no funil ou pedido liberado?** São números diferentes:
o funil marca VENDIDO quando a vendedora fecha; o financeiro libera depois. O
Pipedrive só tem o primeiro; aqui existem os dois, e misturar faz o mês fechar
com valor que ninguém reconcilia.

**Período padrão** — os prints estão todos em "Mês passado". Confirmar se o
padrão da tela é mês corrente ou mês fechado.
