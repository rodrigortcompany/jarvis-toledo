# Painel Comercial — design

**Data:** 09/08/2026 · **Autor:** Rodrigo + Claude · **Estado:** aprovado, pronto para plano

## O problema

O Kaique pediu onze indicadores comerciais. O domínio que os calcula (`src/domain/painel-comercial.ts`, 9 funções, 18 testes) foi escrito em 07/08 e **nunca foi ligado em tela nenhuma** — está pronto e desligado.

Este documento especifica a tela que o consome.

## Escopo

**Dentro:** uma tela nova de relatórios em Comercial, com os onze indicadores, filtro de período e as funções de domínio que faltam.

**Fora:** o CRM em si (board, card, detalhe do lead) não muda. Ele só alimenta os números. Os pendentes da auditoria de 08/08 (fila de aprovação muda, piso por produto, item livre sem orçamento) ficam para outro ciclo.

## Decisões tomadas

| Questão | Decisão | Por quê |
|---|---|---|
| Régua de qualidade (10%? 6%?) | **Sem régua.** Número cru, sem verde/amarelo/vermelho | O "10% excelente" do pedido não bate com o ">6% bom, 5% ok" que o Thiago passou. Julgar vendedora com número que ninguém confirmou é pior que não julgar |
| Quem vê | **Só gestão** (`guardComercial`: PCP, admin sempre passa) | Mesmo padrão de Metas, Vendedoras e Cadências. Ranking exposto entre as quatro é decisão que, uma vez tomada, não se desfaz bem |
| "Valor faturamento / atividades" | **Um número:** R$ ÷ atividades concluídas | Responde "quanto vale cada toque que o time dá" |
| Atividade inflada | **Separar verificável de manual** | O Thiago apontou que as meninas marcam WhatsApp como feito sem enviar. Ligação tem duração e gravação pela API4COM; tarefa marcada à mão só tem o clique |

## Arquitetura

```
/painel/comercial/painel  (Server Component)
        │
        ├── uma passada: negócios · pedidos · atividades · ligações
        │                 eventos de etapa · vendedoras · etapas configuradas
        │
        ├── domain/painel-comercial  →  números prontos
        │
        └── 11 blocos, cada um em arquivo próprio, recebendo props
```

**Rota:** `/painel/comercial/painel`, como quinto card do hub Comercial.

**Guard:** `guardComercial()` — o mesmo das telas vizinhas.

**Servidor, não client.** Os números cruzam sete tabelas. No client seriam sete requisições e o risco de cada bloco enxergar um recorte de tempo diferente.

**Filtro:** `?de=` e `?ate=` na query string, padrão últimos 30 dias, com atalhos (30 dias · mês atual · mês passado · trimestre). Muda a URL e o servidor recarrega — a URL fica compartilhável.

**Rótulos vêm do cadastro.** As etapas são configuráveis e o Kaique já renomeou: "Novo lead", "Conversando/Prospectando", "Em orçamento", "Em Negociação", "Ganho". A tela lê `toledo_etapas_funil.rotulo`, nunca a chave interna. Etapa desativada (PROSPECTANDO, FECHAMENTO) some do funil aberto mas continua contando no histórico de quem passou por ela.

## Os onze indicadores

| # | Indicador | Função | Estado |
|---|---|---|---|
| 1 | Relatório de Avanço | `negociosQueAvancaram` | existe |
| 2 | Saúde do Funil | `saudeDoFunil` | existe |
| 3 | Ticket Médio | `faturamentoDoPeriodo.ticketMedio` | existe |
| 4 | Ciclo de venda | `cicloDeVenda` | existe (média + mediana) |
| 5 | Desempenho do Vendedor | `desempenhoPorVendedora` | existe |
| 6 | Progressão de negócio | `progressaoDeNegocios` | existe |
| 7 | Motivo de perda | `perdasPorMotivo` | existe |
| 8 | Atividades feitas/planejadas | `atividadesDoPeriodo` | existe (+ quebra por tipo) |
| 9 | Faturamento do mês | `faturamentoDoPeriodo` | existe |
| 10 | Atividades por usuário × funil | `atividadesPorUsuarioEFunil` | **escrever** |
| 11 | R$ por atividade (global) | `valorPorAtividadeGlobal` | **escrever** |

### O que a tela precisa dizer em voz alta

**Ciclo de venda mostra média E mediana**, com o tamanho da amostra ao lado. Um negócio parado seis meses puxa a média sozinho. Hoje a amostra é de 1 pedido liberado — o número existe e não significa nada, e a tela diz isso.

**Avanço conta NEGÓCIO; progressão conta PASSAGEM.** Um negócio que percorreu quatro etapas no mês aparece uma vez no avanço e quatro na progressão. Sem essa frase na tela, alguém vai perguntar por que os dois não batem.

**Faturamento = pedido liberado.** Decisão do Rodrigo em 04/08: orçamento aberto não é receita.

## 🔴 A correção que este trabalho obriga

O faturamento tem **duas regras** no sistema hoje:

| Onde | Como atribui o mês |
|---|---|
| DRE e Financeiro | `noPeriodo` → `vendido_em ?? liberado_em ?? criado_em` |
| `faturamentoDoPeriodo` | só `liberado_em` |

Os quatro pedidos estão com `vendido_em` nulo, então **hoje os dois concordam**. Mas o importador de PDF preenche esse campo. No dia em que preencher, o mesmo pedido cai em agosto no DRE e em setembro no Painel — dois faturamentos, nenhum "errado", e ninguém sabendo qual usar.

**`faturamentoDoPeriodo` passa a usar `noPeriodo`**, a mesma função do DRE. Uma regra, um lugar. É alteração em função já testada, então entra no ciclo vermelho-verde.

## Domínio a escrever

**`atividadesPorUsuarioEFunil(atividades, negocios, ini, fim)`** — atividades por pessoa × `tipo_funil` (NOVO / RECORRENCIA).

**`valorPorAtividadeGlobal(faturamento, atividades)`** — R$ ÷ concluídas. Zero atividades devolve `null`, não `Infinity` nem 0: "não dá para dividir" é diferente de "cada atividade vale nada".

**Separação verificável × manual** dentro de `atividadesDoPeriodo`:

- **verificável** = ligação de `toledo_ligacoes` com `duracao_seg > 0`. O sistema sabe que aconteceu porque a central registrou duração (e, quando houve, gravação).
- **manual** = tudo o mais em `toledo_atividades_crm` marcado como concluído. Só existe o clique.

A razão do indicador 11 usa o **total** (verificável + manual), com a ressalva impressa na tela. Usar só o verificável ignoraria visita, reunião e WhatsApp de verdade — e hoje são 53 atividades contra poucas ligações, então o número ficaria irreconhecível.

⚠️ Isto acrescenta uma **sétima leitura** (`toledo_ligacoes`) à página: as ligações vivem em tabela própria, não em `toledo_atividades_crm`.

## Como este trabalho não repete os erros da semana

Três bugs de 08/08 foram de **ligação solta**, não de lógica errada: a função existia, estava certa, estava testada, e o caminho real não passava por ela.

**Nenhuma conta na tela.** Todo número vem de função de domínio. Um teste lê o fonte da página e falha se achar aritmética de dinheiro no `.tsx` — mesmo padrão de `ligacoes-do-dominio.test.ts`.

**Teste de select completo** para as sete leituras. Campo que o código lê e a query não traz vira `undefined` → 0, sem erro. Aconteceu duas vezes em 08/08.

**Ciclo vermelho-verde obrigatório** nas duas funções novas e na alterada: quebrar, ver falhar, restaurar. Teste que nunca ficou vermelho não prova nada — em 08/08 um teste meu passou verde com a função desligada, porque conferia o nome sem o parêntese e casava com a linha de `import`.

**Varredura contra o banco real** (`npm run qa`): o faturamento do painel tem que bater com o do DRE no mesmo período. Divergiu, o teste falha.

## Estados vazios

Bloco sem dado no período mostra **"ainda sem histórico"**, não zero. Zero é um número e mente: sugere que mediram e deu nada.

Com os dados de hoje — 5 eventos de etapa, 1 pedido liberado, 8 negócios, 53 atividades — avanço, progressão e ciclo aparecem quase vazios. Não é bug, é falta de uso.

## Erros

A página é leitura. Consulta que falha derruba o bloco dela, não a tela: cada bloco recebe seus dados já resolvidos e renderiza vazio se vierem nulos. Período inválido na URL (`?de=abacaxi`) cai no padrão de 30 dias em vez de quebrar.

## Testes

- **Unidade:** as duas funções novas e a alterada, com ciclo vermelho-verde.
- **Ligação:** a página chama o domínio; nenhuma aritmética de dinheiro no `.tsx`.
- **Select:** as sete leituras trazem as colunas que o código usa.
- **Integração (`npm run qa`):** faturamento do painel = faturamento do DRE, mesmo período, contra o banco real.
