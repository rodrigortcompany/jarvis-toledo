# PLANO MESTRE — SISTEMA TOLEDO METAIS (v2.0 FINAL)
## Para execução pelo Claude Code (JarvisDEV SQUAD)

> **Origem:** engenharia reversa completa do sistema TELHAS PRIME do Rafael Talevi
> (Telhas Prisma, Uberlândia-MG) — 220 prints de tela + transcrição integral da call de
> 17/07/2026. Material-fonte em `Toledo Metais/PRINT DO SISTEMA/`:
> `DOCUMENTACAO_DO_SISTEMA.md` (o que cada tela faz) e
> `TRANSCRICAO_CRUZADA_com_prints.md` (fala + print lado a lado). **Leiam antes de codar.**
>
> **Revisão:** este plano passou por 3 agentes revisores independentes — regras de
> negócio, arquitetura e operação comercial/logística. Todas as correções estão
> incorporadas. Decisões marcadas `[DECIDIR COM O CLIENTE]` precisam de resposta do
> Rodrigo antes da fase correspondente.
>
> **Missão:** recriar o sistema, melhor, para a Toledo Metais — e adicionar o que o
> original não tem: **CRM comercial** e **logística com inteligência de carga**.
>
> **Fluxo central:** `COMERCIAL (CRM) → PCP (PRODUÇÃO) → LOGÍSTICA (ENTREGAS)`

---

# PARTE 0 — CONTEXTO DE NEGÓCIO (leia antes de tudo)

## 0.1 Quem é a Toledo Metais

Indústria de telhas metálicas (Triângulo Mineiro). Diferenças críticas vs. Telhas
Prisma (o sistema original), ditas pelos sócios na call:

| Aspecto | Prisma (original) | Toledo (nosso caso) |
|---|---|---|
| Mix de produto | Praticamente só TP40 | **Trapézio 100, Trapézio 25, Trapézio 40** + sanduíche/forro (confirmar catálogo) |
| Desbobinadores | 5, um por cor; bobina vai até o fim | **Troca bobina no meio da produção** |
| Máquinas | 1 linha | **Várias máquinas** → PCP distribui por máquina |
| Comercial | ERP Olist Tiny direto | **Pipedrive + AtendeBot** — querem substituir |
| WhatsApp | — | **Já foram banidos**; lead entra no número central e vai pro WhatsApp pessoal do vendedor |
| Gate de produção | — | **"Deu OK e foi pago, já vai para o PCP"** (call 09:25) — pagamento é pré-condição |

## 0.2 As dores que o sistema tem que matar (todas ditas na call)

1. **Vendedor erra medida/configuração** — "EPS 50 em cima e EPS 30 embaixo" (07:44)
2. **PDF do ERP não serve pra fábrica** — sai com preço, sem medidas estruturadas (02:17)
3. **Estoque de bobina não vira metragem** (15:53)
4. **Burocracia mata adoção** — "se encher de burocracia, eles não fazem" (13:59)
5. **Pipedrive é inchado** — "um milhão de funções que não usam" (08:52)
6. **Cliente sem visibilidade** — "dar um panorama para o cliente" (10:39)
7. **Galpão enche de pedido pronto** — "saber o que tenho no galpão que já foi
   produzido, que já foi pago — o ERP não tem" (14:24)

## 0.3 Princípios de design (não negociáveis)

- **m² é a moeda universal.** Todo número relevante fala em m² (e telhas).
- **Zero digitação redundante.** O dado nasce no CRM e flui até a entrega. No original
  o elo é PDF re-parseado; aqui é integração nativa.
- **Validação em toda fronteira** de status — com bloqueio OU alerta com override
  registrado (quem ignorou, quando, por quê).
- **Destaque visual = erro que já aconteceu.** Cada tag colorida do original existe
  porque a produção errava aquilo. Manter todas; criar novas sem código.
- **Simples na frente, completo atrás.** O caminho de volta ao Pipedrive é pavimentado
  de configurabilidade — resistir (ver 2.1).

---

# PARTE 1 — ARQUITETURA

## 1.1 Stack (FIXADA — sem bikeshedding)

| Camada | Escolha |
|---|---|
| Backend | **Node.js 22 + TypeScript + NestJS** |
| Banco | **PostgreSQL 16** (JSONB p/ configs de receita; PostGIS **não** — lat/lng simples basta) |
| ORM | **Prisma** (migrations versionadas) |
| Frontend | **React + Vite + TypeScript + Tailwind** — SPA única |
| Realtime | **SSE** (Server-Sent Events) para o Kanban — mais simples que WebSocket, suficiente |
| PDF | **Puppeteer** com templates HTML |
| Mapa | **Leaflet + OpenStreetMap** (grátis, como o original) |
| Geocoding | **API externa (Nominatim público, 1 req/s) + cache permanente em banco + fila de geocode manual**. NÃO self-hostar (não cabe no VPS) |
| Rotas | Fase 3: **link Google Maps com waypoints** (como o original). Otimizador OSRM/ORS: só fase 4, via API externa free tier, se a operação pedir |
| Auth | JWT de sessão + RBAC; política de senha + lockout |
| Proxy | **Caddy** (TLS automático) — HTTPS e domínio próprio DESDE O DIA 1 (o original roda em IP sem HTTPS; falha conhecida) |
| Deploy | Docker Compose em VPS (~R$ 80–100/mês, meta da call). Secrets fora do compose (.env fora do git). Ambiente de **staging** antes de produção |
| Backup | Dump diário + retenção 30 dias + **runbook escrito de restore** testado mensalmente |
| NFe | Fase futura — arquitetar hook, não implementar |

## 1.2 Módulos (monorepo, um app, permissões por papel)

```
┌──────────────────────────────────────────────────────────────────┐
│  TOLEDO OS                                                       │
│  ┌──────────┐   ┌──────────┐   ┌──────────────┐   ┌──────────┐   │
│  │ COMERCIAL │──▶│   PCP    │──▶│  LOGÍSTICA   │──▶│ PORTAL   │  │
│  │  (CRM)    │   │(Produção)│   │  (Entregas)  │   │ CLIENTE  │  │
│  └──────────┘   └──────────┘   └──────────────┘   └──────────┘   │
│       │              │                │                          │
│  ┌────┴──────────────┴────────────────┴───────────────────────┐  │
│  │ NÚCLEO: Produtos & Receitas · Estoque MP · Clientes ·      │  │
│  │ Preços · Usuários/RBAC · Auditoria · Eventos de Status ·   │  │
│  │ Notificações · Relatórios                                  │  │
│  └────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

Papéis: `admin`, `vendedor`, `pcp`, `producao` (visão restrita), `logistica`,
`motorista` (mobile por token), `financeiro` (marca pagamento; leitura do resto).

## 1.3 Modelo de dados (núcleo — revisado pelo agente de arquitetura)

```
CLIENTE
  id, tipo (PF/PJ), nome/razao, cpf_cnpj, telefones[], email
  vendedor_dono_id  ← carteira: lead repetido volta pro dono (dedupe por telefone)
  ENDERECO[] { rotulo, logradouro, numero, bairro, cidade, uf, cep,
               lat?, lng?, geocode_status (AUTO|MANUAL|PENDENTE),
               janela_descarga?, condicoes_descarga? }   ← "obra fecha 17h", "precisa munck"

PRODUTO
  id, nome, tipo (TRAPEZIO_100|TRAPEZIO_25|TRAPEZIO_40|SANDUICHE|FORRO|...),
  largura_util_m, comprimento_max_m, peso_extra_fixo_kg_m2?,
  atributos (cores, isolantes, espessuras válidas),
  regras_destaque[] (tags coloridas de PDF/Kanban, configuráveis)

TABELA_PRECO { produto_id, preco_m2, vigencia_inicio, vigencia_fim }
CORREDOR_FRETE { nome, cidades[], valor_sugerido }  ← ver 4.3

RECEITA (BOM — clonar o original, prints 137–142)
  produto_id
  BASE[]      { material_id, qtd_por_m2, papel (FACE_SUPERIOR|FACE_INFERIOR|null) }
  VARIANTE[]  { nome, tipo_isolante, espessura_mm, itens[{material_id, qtd_por_m2}] }
  regras_substituicao:
    PINTURA SUPERIOR <cor> → troca material da FACE_SUPERIOR pelo da cor
    PINTURA INFERIOR <cor> → idem FACE_INFERIOR
    PINTURA ELETROSTÁTICA  → ignora (cor é do próprio aço)
    FILME → seleciona variante que contém material "Filme plástico"
  ⚠️ No original isso é parser de string do nome do produto. Aqui: atributos
     estruturados; palavras-chave só no importador de PDF (ver 3.8) — com a MESMA
     bateria de testes da explosão de receita.

MATERIAL
  id, nome, categoria (BOBINA|ISOLANTE|COLA|FILME|...), unidade,
  peso_kg_por_unidade,  ← SEM ISSO O PESO DA CARGA NÃO FECHA (EPS é "1 un/m²")
  custo_medio, custo_referencia, estoque_atual, min_bobinas?, min_kg?  → status BAIXO/OK
MOVIMENTACAO_ESTOQUE { material_id, tipo (ENTRADA|CONSUMO|AJUSTE), qtd, ref, ts, usuario }

BOBINA (unidade física — fase 4)
  id, material_id, codigo_etiqueta, peso_entrada_kg, peso_atual_kg,
  status (ESTOQUE|EM_MAQUINA|FINALIZADA), maquina_id?, historico_pesagens[]
  → Toledo troca bobina no meio. Fluxo de troca com pesagem; peso na troca é
    [DECIDIR COM O CLIENTE]: obrigatório ou opcional com ajuste no fim da bobina
    (Rafael sugeriu que dá pra ajustar só no fim — call 17:07)

MAQUINA { id, nome, tipos_produto[], largura_bobina_aceita, capacidade_m2_dia }

NEGOCIO (CRM)
  id, cliente_id?, contato_avulso {nome, telefone}, vendedor_id,
  etapa (LEAD|ATENDIMENTO|ORCAMENTO|NEGOCIACAO|VENDIDO|PERDIDO),
  motivo_perda? (PRECO|PRAZO|CONCORRENTE|SUMIU|OUTRO) ← obrigatório ao perder,
  origem, ts_criacao, ts_ultima_atividade
ATIVIDADE_CRM { negocio_id, tipo (NOTA|LIGACAO|ORCAMENTO_ENVIADO|TAREFA), texto,
                data_tarefa?, concluida?, usuario, ts }
ORCAMENTO { negocio_id, versao, itens[] (como ITEM_PEDIDO + preco_m2 + desconto_pct),
            frete {modalidade (INCLUSO|COBRADO|RETIRA), valor}, valor_total, pdf_url }

PEDIDO
  id, numero (sequência única visível em TODOS os módulos),
  cliente_id, endereco_entrega_id?, cliente_retira (bool),
  vendedor_id, origem (CRM|MANUAL|IMPORTADO_PDF),
  orcamento_id?, valor_produtos, valor_frete, valor_total,
  status_pagamento (PENDENTE|PARCIAL|PAGO) ← gate do PCP (0.1) + relatório 0.2#7
  status_macro: DERIVADO (view/trigger) — nunca escrito à mão. Fontes de verdade:
    ORDEM_PRODUCAO.status + REMESSA.status + status_pagamento
  datas: criado, vendido, previsao_producao, previsao_entrega
  ITEM_PEDIDO[]
    produto_id, cor, isolante {tipo, espessura_mm} (UM só por item),
    pintura {face, cor}?, com_filme, complementos[], observacoes,
    preco_m2, desconto_pct,
    MEDIDA[] { quantidade, comprimento_m, largura_especial_cm?,
               pingadeira (COM|SEM) }  ← pingadeira é POR MEDIDA (PDF original:
                                         "06 TELHAS… SEM / 02 TELHAS… COM")
    area_m2 (calculada), peso_kg (calculado da receita)
  flags: prioridade, atrasado (derivado)

EVENTO_STATUS { entidade, entidade_id, de, para, usuario_id, ts, motivo?,
                override_validacao? }   ← histórico + auditoria de overrides

ORDEM_PRODUCAO — N por pedido (pedido misto em fábrica multi-máquina)
  pedido_id, itens[item_pedido_id], maquina_id?,
  status (PENDENTE|EM_PRODUCAO|FINALIZADO), entrada_ts, finalizado_ts,
  consumo_calculado[], consumo_real[]?

REMESSA — N por pedido (ENTREGA PARCIAL EXISTE; pedido de 800 m² não sobe inteiro)
  pedido_id, itens_e_qtds[], status (RECEBIDO|NOTIFICADO|AGENDADO|VIAGEM|
    ENTREGUE|NAO_ENTREGUE|CLIENTE_RETIRA|RETIRADO),
  notificacao {data, confirmado_com, telefone, obs},
  agendamento {data, turno (MANHA|TARDE), ordem_na_rota},
  nao_entrega {motivo (OBRA_FECHADA|CHUVA|ENDERECO|CLIENTE_AUSENTE|OUTRO), ts}
    → volta para agendamento; contador de reentregas,
  retirada {data, retirado_por}  ← mata o beco sem saída do CLIENTE_RETIRA,
  comprovante {foto_canhoto_url?, recebido_por?},
  romaneio_id?
  Obs.: CLIENTE_RETIRA é caminho PARALELO terminal (RECEBIDO→CLIENTE_RETIRA→RETIRADO),
  não etapa antes de NOTIFICADO. AGENDADO equivale à página "Aguardando Agendamento"
  do original — não é coluna nova no Kanban (paridade com os prints).

VEICULO (não só caminhão — original tem modais ônibus/moto/van nos prints 102–113)
  id, tipo (CAMINHAO|VAN|MOTO|AGREGADO), placa, descricao,
  capacidade_kg, comprimento_carroceria_m, capacidade_m2_pratica?, ativo
  → AGREGADO/avulso: capacidades digitadas na hora da montagem do romaneio

ROMANEIO { id, data, turno, veiculo_id, motorista_id, remessas[] ordenadas,
           total_kg, total_m2, maior_peca_m,
           validacoes {excede_peso, peca_maior_que_carroceria, corredores_mistos} }
MOTORISTA { id, nome, telefone, cnh_categoria, veiculo_padrao_id? }

TOKEN_ACESSO { escopo (PORTAL_CLIENTE|MOTORISTA), ref_id, expira_em, revogado }
  → token de motorista expira no fim do dia; portal sem endereço/valores (LGPD)

AUDITORIA (toda mutação: quem, quando, o quê, antes/depois)
```

---

# PARTE 2 — MÓDULO COMERCIAL (CRM) — *novo*

Substitui o Pipedrive. Regra de ouro: **mais simples que o Pipedrive, específico
para telha**. O CRM atual deles é "lembrete, agendamento, tarefa, funil" (call
12:39) — é ISSO que entregamos, nada além.

## 2.1 Funil

Colunas **FIXAS** (configurável = caminho de volta ao Pipedrive):
`LEAD → EM ATENDIMENTO → ORÇAMENTO ENVIADO → NEGOCIAÇÃO → VENDIDO → PERDIDO`

- Card: cliente, telefone, cidade, vendedor, idade do lead (destaque > X dias),
  origem. Valor/m² só aparecem APÓS o 1º orçamento (vendedor não preenche estimativa).
- `PERDIDO` exige motivo (1 clique: preço / prazo / concorrente / sumiu / outro) →
  vira relatório de perda.
- **Tarefas**: nota + data no card; fila "PARA HOJE" por vendedor na abertura do
  sistema. É o follow-up mínimo — sem workflow, sem automação.

## 2.2 Entrada de leads (restrição WhatsApp — crítica)

- Lead entra pelo número central → cadastro rápido (10 s) ou webhook do AtendeBot
  (investigar API; senão, manual).
- **Dedupe por telefone**: se o contato já é de um vendedor (`vendedor_dono_id`),
  o lead volta pra ele — não quebra carteira.
- Distribuição **manual pelo gestor** (2-3 vendedores; round-robin só se pedirem).
- Vendedor conversa no WhatsApp pessoal (fora do sistema). Sistema registra eventos.
- **Não construir disparador de mensagens.** Risco de ban conhecido e vivido.
- Botão `wa.me/<telefone>` em todo card.

## 2.3 Calculadora de telha (a arma anti-erro)

- Produto → só cores/isolantes/espessuras válidos. **Isolante único por item**
  (mata o "EPS 50 em cima, 30 embaixo").
- Medidas: `quantidade × comprimento` + pingadeira POR MEDIDA. Área e m² em tempo real.
- **Fórmula com teste de ouro**: `06 × 4,85 = 29,10 m²` (largura_util 1,00) — validar
  contra os PDFs reais dos pedidos 13315/13268/13338/13348 do material-fonte.
- Limites: comprimento ≤ comprimento_max_m do produto; **comprimento > maior
  carroceria ATIVA da frota = BLOQUEIO na venda** (não alerta) com exceção
  registrada (cliente retira / frete especial). Barrar aqui, não depois de produzido.
- **Farol de prazo**: previsão calculada (fila m² ÷ capacidade das máquinas) exibida
  na calculadora — vendedor não promete o que o PCP não entrega.
- **Frete**: modalidade (incluso / cobrado / retira) + valor sugerido por
  CORREDOR_FRETE da cidade. Vendedor de Sacramento (150 km) sabe o que cobrar.
- Desconto: alçada por papel. Excedeu → **alerta + registro** (sem workflow de
  aprovação travando venda; endurecer depois se abusarem).

## 2.4 Orçamento → Pedido

- Orçamento versionado, PDF limpo com preço (≠ PDF de produção, que nunca tem preço).
- `VENDIDO` → PEDIDO automático com tudo estruturado. Zero redigitação, zero parse.
- Exige: endereço geocodado OU cliente-retira; frete definido.
- `status_pagamento` marcado pelo financeiro → **gate do PCP** (pedido só entra na
  fila PENDENTE após PAGO ou liberação com override registrado).

## 2.5 Panorama do cliente (fase 4)

Página pública por token: nº do pedido + status + **data prometida confirmada**.
Sem endereço, sem valores. Reprogramação de data entra em fila "a comunicar" e só
publica após OK do vendedor — o cliente nunca sabe do atraso antes da empresa.

---

# PARTE 3 — MÓDULO PCP / PRODUÇÃO — *clonar o original e melhorar*

Referência visual: prints `03_Kanban_Producao` + `05_PDFs_Pedidos`.

## 3.1 Kanban

- Colunas: `PENDENTE → EM PRODUÇÃO → FINALIZADO`.
  [DECIDIR COM O CLIENTE] antes da Fase 1: existe coluna EXPEDIÇÃO? (leitura
  incerta nos prints — ⚠️ na documentação).
- **Agrupamento duplo** (a melhor ideia de UI do original — copiar exato):
  data prometida → tipo de telha, com totalizadores nos dois níveis
  (`17/07 — 5,90 m²`; `TELHAS SIMPLES — 1 PED · 51 TELHAS · 288,50 M²`).
- Cards: nº, cliente, produto, tags de cor/atributo, qtd, m², espessura, timestamp
  de entrada em produção, badges `HOJE`/`N DIAS ATRÁS`/`PRIORIDADE`.
- Ações: Aguardando / Produção / Finalizado / Prioridade / cancelar (com motivo)
  + drag-and-drop + **ação em massa** ("todas as forro → produção", call 08:03).
- KPIs topo: PENDENTES / EM PRODUÇÃO / ATRASADOS / PARA HOJE (n + m²).
- Filtros: nº, data, tipo. Histórico de transições via EVENTO_STATUS.
- Realtime (SSE): **fase 4** — na fase 1, refresh automático simples (30 s).

## 3.2 Distribuição por máquina (novo — Toledo)

- Cadastro MAQUINA. OP recebe máquina (sugestão por tipo; confirmação manual).
- **N ordens por pedido**: pedido misto (forro + trapézio) gera uma OP por grupo
  de itens compatível com a máquina.
- Visão "por máquina": fila com m² acumulado → gargalo visível.

## 3.3 PDF de Pedido de Produção (clonar layout — prints 042–074)

Cabeçalho `PEDIDO DE PRODUÇÃO Nº` + `PREVISÃO` destacada; bloco CLIENTE/ENTREGA
**sem preço, nunca**; tags `CLIENTE RETIRA` e `PINTURA SUPERIOR <COR>` (laranja);
isolante em caixa (`EPS 30 MM`); `MEDIDAS PARA PRODUÇÃO` com
`COM PINGADEIRA` **verde** / `SEM PINGADEIRA` **vermelho** por linha; área total;
complementos; observações. Melhoria opcional fase 4: QR code → finalizar da fábrica.

## 3.4 Motor de validação

Regras por transição, ativadas por fase, com tela de configuração:

| Transição | Validações | Fase |
|---|---|---|
| Orçamento → Vendido | endereço geocodado ou retira; medidas ≤ limites; isolante único; comprimento vs frota (bloqueio) | 2 |
| Vendido → fila PCP | **status_pagamento = PAGO** (ou override); receita existe p/ produto+variante | 2 |
| fila → EM PRODUÇÃO | estoque projetado de material (alerta) | 4 |
| EM PRODUÇÃO → FINALIZADO | consumo calculado vs bobinas em máquina (desvio > X% alerta) | 4 |
| FINALIZADO → Logística | peso e maior peça calculados; existe veículo capaz | 3 |

Toda violação: bloqueio OU alerta com override registrado em EVENTO_STATUS.

## 3.5 Previsão de data

Fila atual em m² ÷ capacidade_m2_dia por máquina → data sugerida (editável).
Alimenta o farol de prazo do CRM (2.3).

## 3.6 Estoque de matéria-prima

- Fase 1: MATERIAL com mínimos e status BAIXO/OK (paridade com print 088) +
  MOVIMENTACAO_ESTOQUE manual (entrada/ajuste) + consumo teórico por produção.
- Fase 4: BOBINA física — entrada com pesagem, etiqueta, em-máquina, troca
  (fluxo Toledo), finalização. Consumo teórico vs real → **relatório de
  desperdício** ("saber o desperdício de chapa", call 16:08).
- Custo médio por kg + custo de referência p/ material zerado (print 088, "Preta").

## 3.7 Dashboard KPI (clonar v4.0 + melhorar)

- Cards HOJE / 7 DIAS / MÊS / ANO (m² + pedidos + % vs anterior); barras por
  dia/semana/mês; donut por tipo; tabela detalhada com **exportação Excel e PDF**;
  consumo de MP + custo total do período; auditoria por tipo.
- Novos: produção por máquina, desperdício, lead time venda→entrega, OTIF,
  relatório de perda do CRM, **"no galpão: produzido && não entregue && pago/não
  pago"** (dor 0.2#7 — impossível no ERP deles, trivial aqui).

## 3.8 Importador de PDF (PONTE — parte da Fase 1, não opcional)

O plano final elimina o parser, mas a Toledo só larga o ERP atual quando o CRM
estiver rodando (Fase 2). Na Fase 1, replicar o fluxo do original como ponte:

- Upload do PDF do pedido de venda do ERP atual → parse (cliente, endereço,
  produto, medidas — com palavras-chave FILME/PINTURA como no original) →
  preview editável → confirma → PEDIDO com `origem: IMPORTADO_PDF`.
- Mesma bateria de testes da explosão de receita. Morre naturalmente quando o
  CRM assumir; o código fica para importar pedidos avulsos.

---

# PARTE 4 — MÓDULO LOGÍSTICA — *clonar entregas + inteligência de carga*

Referência: prints `07_Entregas_e_Rotas` (v3.7 original).

## 4.1 Kanban de entregas (paridade com o original)

- Colunas: `RECEBIDO DA PRODUÇÃO | CLIENTE RETIRA | NOTIFICADO | VIAGEM | ENTREGUE`
  (CLIENTE RETIRA é caminho paralelo; ver modelo REMESSA).
- KPIs por coluna (pedidos, telhas, m²); cards com pedido, cliente, vendedor,
  produto, qtd/m², prevista, endereço + tag de bairro/cidade, telefone, janela de
  descarga; bloco NOTIFICADO (data, confirmado com, tel, obs — cópia fiel);
  agrupamento por dia com totalizador; busca por pedido/cliente/bairro/motorista.
- Entradas diretas (paridade com original): **Upload PDF (já produzido)** e
  **+ Novo Manual** — pedido que entra direto na logística sem passar pelo PCP.
- `NAO_ENTREGUE` com motivo → volta pra agendamento (contador de reentregas).
- `CLIENTE_RETIRA` → `RETIRADO` com data + quem retirou; **alerta de pedido parado
  no galpão > N dias** (dor 0.2#7).

## 4.2 Agendamento

- Calendário mensal → dia com MANHÃ/TARDE, drag pra reordenar, atribuição de
  motorista (igual original).
- **Mapinha do dia** (igual original, prints 102–113): clicou no dia → mapa com
  pins das entregas → "fazer uma volta melhor" + link Google Maps com waypoints.
- Ao agendar: barra de ocupação do veículo do turno (peso/m²) em tempo real.

## 4.3 Inteligência de carga (NOVO — o coração da melhoria)

### Corredores (heurística certa para hub-and-spoke — não clustering)
Tabela manual `CORREDOR_FRETE`: `Uberlândia-local`, `BR-050 (Uberaba, Sacramento…)`,
`Araxá`, `Ituiutaba`… O logístico sabe as rotas de cabeça; o sistema só acumula.

### Acumulador por corredor (a melhoria de ouro)
Painel: m² e kg pendentes somados por corredor + gatilho
**"ocupação ≥ 70% do caminhão OU pedido ≥ N dias esperando → sugerir viagem"**.
Uma tabela e uma query — é a inteligência de carga inteira.

### Cálculo de peso
`peso_kg = Σ (área_m2 × Σ(qtd_por_m2 × peso_kg_por_unidade dos materiais da
receita))` — sai do BOM, zero digitação. Teste de ouro contra pesagem real de
um pedido conhecido na implantação.

### Validador de romaneio
1. `Σ peso ≤ capacidade_kg` → barra de ocupação (%)
2. `maior peça ≤ comprimento_carroceria` → bloqueio com override registrado
3. `m² ≤ capacidade_m2_pratica`
4. corredores mistos no mesmo romaneio → alerta

### Montagem de romaneio
Lista por corredor (+ mapa com pins), seleção por clique, validador ao lado em
tempo real. Veículo AGREGADO: digita capacidades na hora.

### Romaneio PDF
Motorista, veículo, ordem de paradas; por parada: cliente, endereço, telefone,
janela/condição de descarga, produto, qtd, m², peso; totais; espaço para
assinatura. **Fechamento da viagem: foto do canhoto + quem recebeu** (anexada
pelo escritório na fase 3; pelo motorista na fase 4).

## 4.4 Visão do motorista (fase 4)

Página mobile por token (expira no fim do dia): paradas na ordem, "Entregue"
com foto/assinatura, "Não entregue" com motivo, navegação. Alimenta o portal (2.5).

---

# PARTE 5 — RELATÓRIOS & NÚCLEO

- Exportação Excel/PDF em toda tabela (padrão do original).
- Auditoria consultável; EVENTO_STATUS como linha do tempo de cada pedido.
- LGPD mínima: dados de cliente minimizados nos endpoints públicos; retenção
  definida p/ leads perdidos; logs estruturados com rotação; alerta de uptime.
- Fora de escopo: RH/EPI (original tem; Toledo decide depois), NFe (só hook),
  financeiro completo (só status_pagamento + valores do pedido).

---

# PARTE 6 — FASES DE ENTREGA

> Cada fase termina com software EM USO, migração real e aceites verificados.

## FASE 1 — Núcleo + PCP
Catálogo (com `comprimento_max_m` e pesos por material JÁ nesta fase — a Fase 3
depende), receitas completas (BOM + variantes + substituições), clientes,
pedidos, **importador de PDF ponte (3.8)**, Kanban com agrupamento duplo, PDF de
produção, validação básica, estoque simples (3.6), dashboard essencial, auth/RBAC,
auditoria, HTTPS, backup + runbook.
**Aceite:** PDF do ERP atual importado vira pedido; percorre PENDENTE→FINALIZADO;
PDF de produção idêntico em conteúdo ao original (testado contra os 4 pedidos-
exemplo do material-fonte); área 06×4,85 = 29,10 m²; consumo teórico calculado;
0 telas sem login.

## FASE 2 — Comercial (CRM)
Funil fixo, leads com dedupe por carteira, tarefas + fila "para hoje", motivo de
perda, calculadora (com farol de prazo e bloqueio de comprimento), frete por
corredor, orçamento versionado PDF, conversão automática, alçada de desconto
(alerta + registro), gate de pagamento, **geocoding + fila manual (movido da
Fase 3 — o aceite depende dele)**, importador CSV do Pipedrive.
**Aceite:** lead → orçamento → pedido sem redigitação; item inválido é impossível;
pedido sem pagamento não entra na fila do PCP sem override registrado; 100% dos
pedidos novos com lat/lng ou na fila manual.

## FASE 3 — Logística + Carga
Kanban de entregas (com entradas diretas, não-entrega, retirado), agendamento com
mapinha do dia, frota (todos os modais + agregado), corredores + acumulador com
gatilho, validador de romaneio, romaneio PDF com canhoto, link Google Maps,
backfill de geocode dos pedidos das fases 1–2.
**Aceite:** romaneio com excesso de peso ou peça > carroceria é bloqueado; venda
de telha maior que a frota é bloqueada no CRM; acumulador dispara sugestão a 70%;
pedido não entregue volta pra fila com motivo; canhoto anexado fecha a entrega.

## FASE 4 — Estoque físico + refinamentos
BOBINA com pesagem (fluxo de troca Toledo — decidir obrigatoriedade), desperdício,
previsão automática refinada, panorama do cliente, visão do motorista, realtime
SSE, QR no PDF de produção, otimizador de rota (se a operação pedir).
**Aceite:** produzir X m² desconta a bobina certa; desperdício = diferença de
pesagens; portal do cliente nunca mostra data não confirmada.

---

# PARTE 7 — INSTRUÇÕES DE EXECUÇÃO PARA O SQUAD

1. **Leiam o material-fonte primeiro**: `DOCUMENTACAO_DO_SISTEMA.md`,
   `TRANSCRICAO_CRUZADA_com_prints.md` (e `TRANSCRICAO_CALL_TELHAS_PRIME_com_tempo.md`
   para a fala pura). Os prints são o protótipo visual aprovado — em dúvida de UI,
   abrir o print da pasta correspondente.
2. **Perguntas abertas ao cliente ANTES de codar** (lista viva em `DECISOES.md`):
   coluna EXPEDIÇÃO existe? pesagem na troca obrigatória? catálogo completo de
   produtos e larguras úteis? capacidades reais da frota? corredores de entrega?
   alçadas de desconto? telas do RH ficam pra quando?
3. **Monorepo**: `apps/web`, `apps/api`, `packages/domain` — tipos e regras puras
   (cálculo de m², explosão de receita, peso, validadores) 100% testáveis sem banco.
4. **Testes obrigatórios**: área (golden test 06×4,85=29,10), explosão de receita
   (incluindo pintura/filme/eletrostática), peso de carga, validador de romaneio,
   transições de status + gate de pagamento, parser do importador PDF.
5. **Seeds realistas**: catálogo Toledo, 3+ veículos (incl. 1 van, 1 agregado),
   corredores do Triângulo, 50 pedidos cobrindo todos os caminhos (retira, viagem,
   parcial, não-entregue, pintura, filme, prioridade, atrasado, não-pago).
6. **ADRs curtos** por decisão. **Nada fora do plano** sem registrar em
   `IDEIAS_FUTURAS.md`.
7. UI em **português**, terminologia do chão de fábrica (Apêndice A).
8. Staging antes de produção; deploy documentado; restore testado.

# APÊNDICE A — Vocabulário do domínio

| Termo | Significado |
|---|---|
| Bobina | Rolo de aço (galvalume, pintado, cerâmica…) — MP principal |
| Desbobinador | Equipamento que desenrola a bobina para a máquina |
| Trapézio 25/40/100 | Perfis de telha (altura da onda) |
| Telha sanduíche | Duas faces de aço + isolante (EPS/PIR) colado |
| Forro | Telha/painel de fechamento inferior |
| Pingadeira | Dobra na ponta que evita retorno d'água |
| EPS / PIR | Isolantes (isopor / poliisocianurato), por espessura mm |
| Pintura superior/inferior | Face pintada — troca a bobina da face na receita |
| Pintura eletrostática | Cor no próprio aço — não troca bobina |
| Filme | Filme plástico protetor — item de receita |
| Romaneio | Documento da carga: paradas, itens, pesos |
| Corredor | Eixo rodoviário de entrega (BR-050, Araxá…) |
| Agregado | Veículo terceirizado avulso |
| PCP | Planejamento e Controle da Produção |
| OTIF | On Time In Full — % entregas completas na data |

# APÊNDICE B — Métricas de sucesso (6 meses pós Fase 3)

- 0 pedidos produzidos com medida errada de origem comercial
- 0 telhas produzidas que não cabem na frota
- 100% dos romaneios validados por peso/comprimento antes de sair
- 100% das perdas de venda com motivo registrado
- Lead time venda→entrega e OTIF medidos por pedido
- Estoque de bobina em kg E m² equivalente em tempo real (fase 4)
- Pedidos parados no galpão > 7 dias: visíveis e alertados
- Custo de infraestrutura ≤ R$ 200/mês (meta da call)

# APÊNDICE C — Registro da revisão (3 agentes)

**Agente 1 — Regras de negócio:** nenhuma contradição com o material-fonte;
apontou gate de pagamento, importador-ponte, entradas diretas na logística,
modais de veículo, golden test de área, ambiguidades EXPEDIÇÃO/AGENDADO/retira.
Tudo incorporado.
**Agente 2 — Arquitetura:** modelo v1 não sustentava o plano (financeiro ausente,
status triplicado, pingadeira no nível errado, MAQUINA/NEGOCIO não modelados,
peso incalculável sem peso_kg_por_unidade); geocoding movido para Fase 2; stack
fixada; Nominatim/OSRM self-host vetados no VPS. Tudo incorporado.
**Agente 3 — Operação:** furos de caminho-feliz (entrega parcial, não-entrega,
canhoto, agregado, frete, janela de descarga, dedupe de lead, motivo de perda);
clustering trocado por corredores manuais; simplificações anti-Pipedrive;
3 melhorias de ouro (acumulador, mapinha do dia, farol de prazo). Tudo incorporado.
