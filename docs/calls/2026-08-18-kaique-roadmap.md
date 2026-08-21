# Call Kaique × Rodrigo — 18/08/2026 (51 min)

> **Origem:** `Toledo - CALL SISTEMA.mp4`, transcrita com `mlx-whisper large-v3`.
> **Transcrição bruta com marcação de tempo:** [`2026-08-18-transcricao-bruta.txt`](./2026-08-18-transcricao-bruta.txt)
> **Regra:** nada aqui foi inventado. Cada item traz o minuto e, onde couber, a fala
> literal. O que não ficou claro no áudio está marcado **⚠️ confirmar**.
>
> ⚠️ A transcrição tem trechos de ruído (`"Tá. Tá. Tá."`, `"dessa dessa dessa"`) —
> é alucinação do modelo em silêncio/áudio baixo, não fala. Os minutos 32–35 e
> 07:42–09:07 sofrem disso; o conteúdo em volta foi lido e está aqui.

---

## Resumo em uma linha

A call é sobre **três coisas novas** — regra fiscal por estado, DRE gerencial com
nota × sem nota separados, e o módulo de **corte e dobra** — mais três ajustes
menores (revenda, assinatura de contrato, cartão). A conferência de custo que
abre a call **já foi entregue**.

---

## ✅ 1. Conferência de custo e multiplicador `00:00–13:00`

O primeiro terço da call é o Kaique zerando margens e conferindo o preço na mão.
O pedido dele:

> "Na hora que eu tiver no item, no orçamento, um botão aqui: **analisar custo e
> margem**. E daí não só aparecer isso, mas também **aparecer o multiplicador que
> ele tá puxando** para fazer o preço. Para a gente conseguir entender de onde ele
> tá puxando e se realmente tá certo." — Kaique, `04:15`

**Estado: entregue.** É o botão amarelo de conferência (admin) e a `Folha c/ valor`.
Mostra insumo a insumo, a faixa, a base e o multiplicador.

Ele também sugeriu, em `12:04`, que a conta apareça como multiplicador direto
(`×1,8`) e não só como porcentagem — porque é assim que ele confere de cabeça.

---

## 🆕 2. Markup de REVENDA `03:32`

Hoje o sistema tem duas tabelas: **com papel** e **sem papel**. Ele quer uma
terceira.

> "Uma coisa que vale a gente colocar lá em cima: para quando for **revenda**
> também, puxar um markup diferente. Com papel, sem papel e revenda."

Não é telha de produção própria — é mercadoria revendida, e o multiplicador é
outro.

**⚠️ Confirmar com ele:** revenda tem as três faixas de metragem também, ou é um
multiplicador único?

---

## 🆕 3. Compra de bobina: com nota ou sem nota → **dois estoques** `14:10`

> "Quando eu fizer a compra da bobina, eu tenho que mencionar ali **com nota ou
> sem nota**, como que foi comprado isso, para eu saber **dois estoques**: o que eu
> tenho com nota e o que eu tenho sem nota. E na hora que é sem nota, ele calcula
> o preço bruto, daí não interfere imposto nenhum. Quando é com nota, desconta
> aqueles impostos e eu tenho o preço líquido."

Isso hoje não existe: o estoque é um só. É a base do DRE separado do item 5 —
sem os dois estoques, não dá para dizer quanto sobrou em cada operação.

---

## 🆕 4. Regra fiscal por ESTADO e por DESTINATÁRIO `14:51–17:37`

O nó da call, e o que ele chamou de "NF de Minas".

### As alíquotas que ele ditou

| Destino | Quem compra | ICMS |
|---|---|---|
| **São Paulo** | tanto faz — consumidor final **ou** contribuinte | **18%** |
| **Minas Gerais** | contribuinte de ICMS (CNPJ) | **12%** |

Mais **PIS/COFINS 9,25%** em todos os casos.

### 🔴 A regra de cálculo que ele fez questão de explicar

> "Eu pego o preço de venda, menos 12%, menos 9,25%. E **não dá para tirar 12 mais
> 9,25 e abater**. Tem que tirar um primeiro, depois o outro." — Kaique, `15:31`
>
> "É, porque senão você tira imposto em cima de imposto."

**Isto é uma regra de implementação, não um detalhe contábil.** Abater a soma
(21,25%) dá um número diferente de abater em cascata, e o erro passa
despercebido porque os dois "parecem certos".

### O que ele quer ver

- A regra sai do **NCM** do produto — por isso o NCM tem que estar cadastrado
- A informação do estado/destinatário aparece **dentro do orçamento**, não só na
  nota fiscal: *"quando você mencionar o estado ali, ele saber que regra puxar. Se
  o cara é contribuinte, quando é CNPJ, ou se ele não é"* `17:37`
- **Foco em São Paulo e Minas.** Outros estados: *"se acontecer é um caso
  esporádico, mas é muito difícil"* `18:18`

### Pistas que ele deu

- O **Rafa** passou uma API que ele usa — o nome soou como **"Focos"** no áudio
  (⚠️ provavelmente **Focus NFe**, confirmar)
- Ele pediu para procurar **"alguma skill de inteligência tributária"** — algo que
  já saiba a regra por NCM/UF/tipo de destinatário em vez de cadastrar tudo à mão

> Ver `docs/fiscal/FISCAL_DECISIONS_PENDING.md` — `PEND-020` (naturezas de
> operação, CFOP e CST em branco), `PEND-022` (DIFAL/FCP) e `PEND-010` (NCM) são
> exatamente estes pontos, e continuam abertos.

---

## 🆕 5. DRE gerencial — com nota e sem nota **em linhas separadas** `13:29`, `24:36–29:32`

### O que ele quer enxergar

```
venda bruta
  − impostos (ICMS conforme destino, depois PIS/COFINS)
  = venda líquida
  − custo do produto
  = resultado bruto
```

> "Margem bruta é o preço de venda menos os insumos. E aí eu tenho todas as outras
> despesas: mão de obra, custos diretos, indiretos." `13:29`

### 🔴 Separado, nunca somado

> "Você vendeu tanto com nota e tanto sem nota. **Meio que duas linhas
> diferentes.**"
> "Tem que ser separado. **Não dá para ser tudo misturadão.** Porque é tudo
> diferente. O estoque é diferente. Tudo vai ser diferente. Da entrada até a
> saída." — Kaique, `24:36`

### Depois, por camadas

Ele foi explícito que é para começar pelo bruto e ir afinando:

- **pessoas / RH** — e a folha tem que considerar **1/12 de férias e de 13º**
  apontado mensalmente `26:44`
- energia, manutenção de máquina, marketing
- *"Marketing também é um custo. Tem todo um monte de custo que a gente não vê."*

### 🔴 O CUSTO TRAVA NA DATA DA VENDA `28:51`

O achado mais importante do bloco, e o mais fácil de errar:

> "Ele tem que considerar sempre o custo do produto **de acordo com a data que foi
> fechada**. Porque pode variar de um mês para o outro, de uma semana para a outra.
> O custo do aço subiu 30% — igual na época de Covid, toda semana variava.
> **Se alterar, o sistema tem que manter o que foi para trás daquela data.**"
>
> "Porque senão ela vai **distorcer todo o período para trás**."

Ou seja: o DRE de julho não pode ser recalculado com o custo de bobina de agosto.
Isso exige guardar o custo **no momento da venda**, não olhar o cadastro na hora
de montar o relatório.

> Relacionado ao que já está registrado em
> `feedback_status_de_hoje_nao_reescreve_o_passado` — mesma armadilha, outro
> domínio.

---

## 🆕 6. CORTE E DOBRA — módulo novo `18:18–23:53`, `47:24`

O bloco do **corte a laser**.

### Contexto

Vende para **STI** (a maior parte) e **Imbio**. Hoje está fora do sistema.

> "A gente **nunca mistura corte e dobra com telha**." `18:59`

### Como ele quer no orçamento

Ao criar o orçamento, escolher o tipo:
- **telha** → abre a cascata que já existe
- **corte e dobra** → abre um fluxo **diferente**

> "Seria legal a gente pensar em desenvolver **meio que separado para depois
> anexar**. Fazer todos os testes separado. E aí, se atrapalhar, não atrapalha o
> que está rodando." `19:43`

### Estrutura do produto

> "A gente já tem que desenvolver toda a parte de **estrutura do produto**: esse
> produto vai usar essa chapa, vai usar isso, aquilo. Para STI eu vendo as **bases**
> — basicamente é utilizado só **uma chapa**, um item que eu vinculo." `20:23`

E a entrada de nota:

> "Vai dar entrada e às vezes **a descrição do fornecedor vem diferente da nossa**.
> Mas daí a gente **vincula**: esse item, na hora que entrar, é esse. Então vai
> para esse estoque. E na hora que esse produto for feito, ele consome essa chapa."
> `21:05`

Consumo: *"para fazer uma unidade desse, eu consumo tanto de chapa"*.

### 🔪 O preço muda conforme o PROCESSO `21:48`

> "A saída era o seguinte: se fosse cortado **na guilhotina**, era um preço por
> quilo. Se fosse **no laser**, era outro. E daí, mais a **dobra**."
>
> "Tem o corte, só corte. Depois tem corte e dobra. E depois é **peça pronta**,
> unidade pronta."

Três modalidades de venda, com formação de preço diferente:

| Modalidade | Preço |
|---|---|
| Só corte — **guilhotina** | por quilo (uma tabela) |
| Só corte — **laser** | por quilo (**outra** tabela) |
| Corte **+ dobra** | acrescenta a dobra |
| **Peça pronta** | por unidade |

**⚠️ Confirmar com ele:** os preços por quilo de guilhotina e laser, e como a
dobra entra (por dobra? por peça? por metro linear de dobra?).

### 🤖 O avançado: ler o desenho do cliente

> "Talvez pegar o **desenho do cliente**, ele já ler o PDF. Dá para anexar também.
> E ele conseguir, se tiver alguma inteligência, **ler o PDF e ver quanto de chapa
> vai utilizar**. E aí a gente põe um multiplicador: gastou tanto de peso de chapa,
> vendido por um preço base. Aí a gente vai ter um DRE: essa chapa custou tanto,
> vendido por tanto, menos os impostos." `22:29`

### 🔴 Percentual de PERDA configurável `23:12`

O Rodrigo levantou e o Kaique fechou:

> — "Depois tem que ver que **tem perda**. Você já tem mais ou menos um número?"
> — "Eu tenho medo depois: 'vamos anexar o PDF', o negócio vai contar certinho
> demais. Aí a gente tem que jogar, por exemplo, **mais 20% de perda**. A gente
> deixa uma área para **especificar a quantidade de perda**."

Ou seja: campo de perda editável, não constante no código.

### Simplificação importante

> "É tudo **com nota**. A princípio é tudo com nota. **Não tem duas tabelas.**"
> `47:24`

O corte e dobra não tem o problema de com papel × sem papel.

---

## 🆕 7. Assinatura de contrato `32:21–34:00`

- Ferramentas citadas: **DocuSign**, **Autentique**, **ZapSign** — *"todas dá para
  integrar com o sistema"*
- Criar **conta de teste com o CNPJ da Toledo** (ele autorizou)
- **Quando enviar:** no **orçamento**, não precisa esperar virar pedido nem
  esperar o financeiro liberar
  > "Não necessariamente. Pode ser no orçamento — na hora que o cara assinar, que
  > tiver certo, a vendedora pode clicar ali e enviar para ele."
- **Na tela:** uma tag de estado
  > "Aparecer em algum lugar: cliente assinou, cliente tá **pendente de
  > assinatura**. Uma tagzinha: **assinado** ou **pendente de assinatura**."

---

## 🆕 8. Condição de pagamento com CARTÃO `35:16–36:45`

A regra que ele ditou:

- **Cartão é sempre com nota / fiscal** → o preço puxado é o **com nota**, mais a
  taxa do cartão
- **Sempre 40% de entrada**, saldo em **3 ou 5 vezes**
- A **entrada é PIX na conta da Toledo**; **o saldo vai no cartão, por link**
- A **taxa incide sobre o saldo** (a parte do cartão), não sobre o total
- **A nota é 100% do valor**, não só da parte financiada
  > — "Mas a nota vai ser 100% ou nota em 60%?"
  > — "**Total.**"

**⚠️ Falta o número:** o percentual da taxa por parcelamento. Ele não passou na
call — e é o `PEND` nº 5 do mapa mental (taxa de cartão) que continua aberto.

---

## 📋 9. Migração do Pipedrive — decisão tomada `30:55–31:36`

> — "Como que a gente vai fazer com os leads que estão no Pipedrive?"
> — "Exportar do pipe. Só que daí vai puxar **só o lead, sem orçamento, sem preço,
> sem nada**. Talvez faça uma **baderna**."

**Decisão:** rodar **dois cenários em paralelo** por enquanto. Não migrar.

E começar com **duas vendedoras**:

> "As mais desenroladinhas, as que têm mais facilidade. Acho que **a Heloísa e a
> Júlia** — talvez tenham até menos quantidade de contato. Então: tudo que chegar
> e tudo que você for orçar, **a partir de agora você faz aqui dentro**."

---

## 🌎 10. Operação em MINAS GERAIS `48:05`

> "É porque daí eu quero levar isso aí **pra Minas**. Tô querendo montar a operação
> lá. E aí a gente tem o sistema pronto, a gente só **se adequa pro cenário que é
> lá** — que daí é diferente. Porque **lá tem o benefício fiscal**, entendeu?
> Então tem umas regras."

**Ordem que ele definiu:** primeiro roda Itapira, depois adequa para Minas.

**⚠️ Confirmar:** qual benefício fiscal (crédito presumido? regime especial?) — ele
disse *"depois eu te explico como que vai funcionar lá"* e não explicou na call.

---

## 📅 Combinado ao fim da call

- **Rodar na sexta-feira** — *"vamos deixar na sexta. Se você quiser dar uma
  repassada antes, a gente repassa"* `30:13`
- Antes de rodar: **alinhar as coisas do custo** para ter certeza
- Prioridades que ele nomeou no fecho `47:24`:
  > "Vê se você consegue colocar essas alterações aí. Pensa já também no negócio
  > do **analista fiscal**. E também na área do **corte e dobra**."

---

## Fora do escopo do sistema

Os últimos ~15 minutos (`36:45–47:00`) são conversa sobre **gateway de pagamento**
(HyperCash × Pagar.me × PagSeguro × QI-Fi, taxas e indicação) e, no fecho
(`48:48–50:16`), sobre **as artes do Rafa** — pedido de criar um **layout fixo para
feedback de obra**, para postar com mais frequência sem tomar tempo dele, e avisar
no grupo das meninas quando a arte de feedback ficar pronta.

Nada disso é roadmap do Toledo OS, mas ficou registrado para não sumir.

---

## Índice rápido do que virou tarefa

| # | Item | Estado |
|---|---|---|
| 1 | Conferência de custo + multiplicador no item | ✅ entregue |
| 2 | Markup de **revenda** (3ª tabela) | 🆕 |
| 3 | Compra de bobina com/sem nota → **dois estoques** | 🆕 |
| 4 | **Regra fiscal por estado** (SP 18% · MG 12% + PIS/COFINS 9,25% em cascata) | 🆕 |
| 5 | **DRE gerencial** com nota × sem nota separados | 🆕 |
| 5b | **Custo travado na data da venda** | 🆕 🔴 |
| 6 | **Corte e dobra** — módulo separado (guilhotina × laser × dobra × peça) | 🆕 (grande) |
| 6b | Ler PDF do desenho e calcular a chapa | 🆕 (avançado) |
| 6c | Percentual de **perda** configurável | 🆕 |
| 7 | **Assinatura de contrato** no orçamento + tag de estado | 🆕 |
| 8 | **Cartão**: 40% entrada PIX + saldo em link, nota 100% | 🆕 |
| 9 | Pipedrive: **dois cenários**, começar com Heloísa e Júlia | 📋 decidido |
| 10 | Operação em **Minas** com benefício fiscal | 🆕 (futuro) |

**Pendências de input do Kaique que esta call abriu:**

1. Preço por quilo da **guilhotina** e do **laser**, e como a **dobra** entra
2. Percentual de **taxa de cartão** por parcelamento
3. Qual o **benefício fiscal de Minas**
4. Markup de **revenda** — faixas ou valor único
5. Confirmar o nome da API que o Rafa usa (soou "Focos" — Focus NFe?)
