# Plano — CRM da Toledo segundo o Thiago

Base: conversa do Rodrigo com **Thiago (assessor comercial da Toledo)**,
07/08/2026. Ele tem 120+ assessorias e 500+ vendedores treinados, e desenhou o
funil que a Toledo usa hoje no Pipedrive.

## A tese dele, em uma frase

> "O vendedor precisa ver o status do lead NO CARD, não dentro do lead."

E o corolário: **o que manda é a simplicidade e o gatilho da automação.**

---

# PARTE 1 — O motor da cadência ⭐ o coração

## O problema de hoje

`gerarTarefasCadencia` cria **todas** as tarefas de uma vez, com datas fixas a
partir da entrada do lead. É exatamente o que o Thiago diz que mata a cadência:

> "Se o vendedor vê seis atividades atrasadas, ele vai pro próximo dia. Se ele
> vê só uma, ele faz — 'só uma, vou resolver' — e aí já vem a próxima."

Uma tarefa perdida hoje derruba as sete seguintes: no terceiro dia o card é um
paredão vermelho, e o vendedor desiste da cadência inteira.

## O que muda

**Gatilho por REALIZAÇÃO, não por data:**

| Evento | O que acontece |
|---|---|
| Lead entra na etapa X | cria a **primeira** tarefa da cadência daquela etapa |
| Vendedora conclui a tarefa | cria a **próxima**, para o dia seguinte |
| Última tarefa concluída | dispara a contagem do lead perdido (Parte 2) |

**Só a próxima tarefa existe.** Nunca há fila.

## O que falta no banco

`toledo_cadencia_passos` hoje tem `ordem`, `offset_dias`, `canal`, `titulo`.
Falta:

- **`etapa`** — a cadência é do funil inteiro; o Thiago trabalha por ETAPA
  (Prospectando tem 4 toques, Negociação tem 5, Em orçamento é looping)
- **`mensagem`** — o script mastigado que o vendedor copia e manda
- **`looping`** — a tarefa de "Em orçamento" se renova todo dia até resolver

## Entrega

- Cadência por etapa, com o texto pronto dentro da tarefa
- A conclusão encadeia a próxima
- Mover de etapa troca a cadência

---

# PARTE 2 — Lead perdido automático 🧹 anti-entulho

> "Marquei a sétima como concluída, ele começa a contar 24h. O lead é perdido
> automaticamente. Aquele vendedor que quer preservar o lead porque tem amor —
> o sistema não deixa."

Fim da cadência **sem o lead ter avançado de etapa** → 24h → **PERDIDO**, motivo
"não respondeu".

⚠️ Precisa de um job diário (o endpoint de cron já existe, usado pelas
notificações). E de um cuidado: se o lead avançou, a contagem morre — perder um
lead que respondeu seria o oposto do objetivo.

---

# PARTE 3 — Painel Comercial 📊

Domínio **já pronto e testado** (`domain/painel-comercial.ts`, 18 testes). Falta
a tela: filtros (30 dias padrão, vendedora, funil) e os indicadores.

Ordem de valor, segundo ele:

1. **Relatório de avanço / saúde do funil** — "essencial pra qualquer CRM bom"
2. Ticket médio · Ciclo de venda
3. Progressão por vendedor — "o Joãozinho progrediu 100, o Pedrinho 600"
4. Motivo de perda
5. Atividades concluídas e planejadas
6. Faturamento do mês
7. **Faturamento ÷ atividades** — "cada atividade dela pagou R$ 178"

### Réguas que ele deu

| Conversão | Leitura |
|---|---|
| acima de 6% | bom |
| 5% | médio |
| abaixo de 5% | ruim |
| ~10% | topo |

**Taxa de resposta do lead** (não estava na lista original): abaixo de 60% =
alerta; abaixo de 50% = problema no marketing.

---

# PARTE 4 — Refinos

- Auditoria: abrir N leads por vendedora e ouvir as ligações (ele faz a cada
  45–60 dias)
- Etiquetas no card no lugar de cor de fundo — "Kanban limpo, sem cores"

---

# ⚠️ O alerta que não é sobre sistema

> "O Kaique, eu até desativei isso porque as meninas tavam marcando a cadência
> como feita e não enviando no WhatsApp. Aí tava jogando dinheiro fora."

**Nenhum gatilho resolve isso.** Mas o desenho pode ajudar: se a tarefa de
WhatsApp registrar o ENVIO em vez de confiar no clique de "concluída", a
cadência para de andar sozinha em cima de trabalho que não aconteceu.

Vale decidir isso ANTES de construir a Parte 1 — depois, mudar o critério de
conclusão significa refazer o encadeamento.

# 📄 Pendente do Thiago

Ele ofereceu duas vezes o **fluxograma em PDF** com as etapas e cadências que
desenhou para a Toledo. Com ele, as cadências entram prontas em vez de serem
inventadas. **Pedir antes de começar a Parte 1.**
